import {
  API_ADMIN,
  type ColumnaContratista,
  type ConceptoMedico,
  type ContratistaDetalle,
  type ContratistasAdmin,
  type EnlaceFormato,
  type EnvioCertificado,
  type FiltrosContratistas,
  REGLAS_ADMIN,
  claseRiesgoRomana,
  esRequisitoSensible,
  type RequisitoContratista,
  type RevisarDosis,
  type TipoArchivoDocumento,
} from '@volador/shared';
import { hmacSha256Hex, igualesHex } from '../lib/crypto.ts';
import { escribirCsv } from '../lib/csv.ts';
import { errores } from '../dominio/errores.ts';
import type { AdminSesionActiva, AuditoriaRepository, EntradaAuditoria } from '../puertos/admin.ts';
import type { ContratistasRepository, EmpresasContratistasRepository, RequisitoRegistro } from '../puertos/contratistas.ts';
import type { AvisosRepository } from '../puertos/avisos.ts';
import type { VacunasRepository } from '../puertos/vacunas.ts';
import type { FormatosRepository } from '../puertos/formatos.ts';
import type { ProgramasRepository } from '../puertos/programa.ts';
import type { CertificadosRepository } from '../puertos/certificados.ts';
import type { EvaluacionRepository, Intento } from '../puertos/evaluacion.ts';
import type { TrabajadoresRepository } from '../puertos/acceso.ts';
import type { CertificadoService } from './certificados.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import { esRequisito, esVacuna } from '../dominio/contratistas.ts';
import type { SituacionService } from './situacion.ts';
import type { CorreoService } from '../puertos/correo.ts';
import type { Persona, ProgramaService } from './programa.ts';
import { detalleContratista } from './adminContratistasDetalle.ts';
import { filasContratistas } from './adminContratistasFilas.ts';
import { type Contexto, contextoDePrograma, ETIQUETA_ESTADO, ETIQUETA_SEMAFORO } from './adminContratistasComun.ts';
import { conceptoMedico, exigirAprobable, registrarVista } from './adminContratistasSensibles.ts';
import { json } from './contenidoComun.ts';
import { enviarCertificado, generarCertificado } from './adminContratistasCertificado.ts';
import { revisarDosis } from './adminContratistasVacunas.ts';

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface AdminContratistasDeps {
  readonly trabajadores: Pick<TrabajadoresRepository, 'findDeEmpresa'>;
  readonly situacion: Pick<SituacionService, 'de' | 'exigirActiva'>;
  readonly contratistas: ContratistasRepository;
  readonly vacunas: VacunasRepository;
  readonly avisos: Pick<AvisosRepository, 'crear'>;
  readonly empresasContratistas: Pick<EmpresasContratistasRepository, 'findDeTrabajador'>;
  readonly programas: ProgramasRepository;
  readonly programa: Pick<ProgramaService, 'sincronizar'>;
  readonly evaluacion: Pick<EvaluacionRepository, 'listIntentos'>;
  readonly formatos: Pick<FormatosRepository, 'findFormato' | 'listEnviados'>;
  readonly certificados: Pick<CertificadosRepository, 'findByTrabajadorPrograma' | 'archivar'>;
  readonly certificado: Pick<CertificadoService, 'emitir' | 'pdfDeEmpresa'>;
  readonly auditoria: AuditoriaRepository;
  readonly correo: CorreoService;
  readonly ahora: () => Date;
  /** Clave de los enlaces firmados (la misma de los formatos). */
  readonly claveEnlaces: string;
}

export interface ArchivoAdjunto {
  readonly contenido: Uint8Array;
  readonly tipo: TipoArchivoDocumento;
  readonly nombreArchivo: string;
}

export interface AdminContratistasService {
  listar(admin: AdminSesionActiva, filtros: FiltrosContratistas): Promise<ContratistasAdmin>;
  detalle(admin: AdminSesionActiva, trabajadorId: string): Promise<ContratistaDetalle>;
  aprobar(admin: AdminSesionActiva, trabajadorId: string, requisito: string): Promise<ContratistaDetalle>;
  rechazar(admin: AdminSesionActiva, trabajadorId: string, requisito: string, motivo: string): Promise<ContratistaDetalle>;
  aceptarNovedad(admin: AdminSesionActiva, trabajadorId: string, requisito: string): Promise<ContratistaDetalle>;
  /** Aprobar o rechazar una dosis de vacuna; la vacuna completa no se revisa (410). */
  revisarDosis(admin: AdminSesionActiva, trabajadorId: string, archivoId: string, revision: RevisarDosis): Promise<ContratistaDetalle>;
  enlaceArchivo(admin: AdminSesionActiva, archivoId: string): Promise<EnlaceFormato>;
  archivo(admin: AdminSesionActiva, token: string): Promise<ArchivoAdjunto>;
  /** Concepto de aptitud médica de un soporte: solo `sst`; cada consulta queda en la auditoría. */
  conceptoMedico(admin: AdminSesionActiva, archivoId: string): Promise<ConceptoMedico>;
  generarCertificado(admin: AdminSesionActiva, trabajadorId: string, vigenciaMeses: number | undefined): Promise<ContratistaDetalle>;
  enviarCertificado(admin: AdminSesionActiva, trabajadorId: string, correos: readonly string[]): Promise<EnvioCertificado>;
  exportarCsv(admin: AdminSesionActiva): Promise<{ readonly contenido: string; readonly nombreArchivo: string }>;
}

/** Mejor intento aprobado del curso de la evaluación (de él salen el puntaje y el `intento_id`). */
const aprobadoDe = (intentos: readonly Intento[]) =>
  intentos.filter((i) => i.aprobado === true).sort((a, b) => (b.puntaje ?? 0) - (a.puntaje ?? 0))[0];

/** Dependencias y ayudantes compartidos por los casos de uso de AdminContratistasService. */
function contextoAdminContratistas(deps: AdminContratistasDeps) {
  const { trabajadores, contratistas, programas, evaluacion, formatos, certificados, certificado, auditoria, correo, ahora } = deps;

  function auditar(admin: AdminSesionActiva, entrada: Omit<EntradaAuditoria, 'adminId' | 'empresaId'>): Promise<void> {
    return auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });
  }

  /**
   * Soportes (datos de salud e identidad) y revisión: solo el rol `sst`, como los formatos sensibles. El rol
   * `consulta` recibe 403 y el intento queda en `audit_log` (`contratista_denegado`).
   */
  async function exigirSst(admin: AdminSesionActiva, accion: string, entidad: string, entidadId: string | null): Promise<void> {
    if (admin.rol === 'sst') return;
    await auditar(admin, { accion: 'contratista_denegado', entidad, entidadId, detalle: { accion, rol: admin.rol } });
    throw errores.soloResponsableSst();
  }

  /**
   * Programa que se mide: el publicado o, para un contratista, la versión en la que está inscrito (quien ya empezó
   * se revisa y se certifica con su versión).
   */
  async function contexto(empresaId: string, trabajadorId?: string): Promise<Contexto | null> {
    const inscrito = trabajadorId ? await programas.findInscripcion(trabajadorId, 'contratista') : null;
    const suyo = inscrito ? await programas.findPorId(inscrito) : null;
    const programa = suyo?.empresaId === empresaId ? suyo : await programas.findActivoDeEmpresa(empresaId, 'contratista');
    if (!programa) return null;
    return contextoDePrograma(programa);
  }

  async function contratistaDe(admin: AdminSesionActiva, id: string) {
    const t = await trabajadores.findDeEmpresa(id, admin.empresaId);
    if (!t || t.tipo !== 'Contratista') throw errores.contratistaNoEncontrado();
    return t;
  }

  /** Para revisar o certificar: la ficha de un contratista retirado es de solo lectura (409). */
  async function contratistaActivo(admin: AdminSesionActiva, id: string) {
    const t = await contratistaDe(admin, id);
    await deps.situacion.exigirActiva(admin, t.id);
    return t;
  }

  async function requisitoDe(admin: AdminSesionActiva, trabajadorId: string, valor: string) {
    const [t, info] = await Promise.all([contratistaActivo(admin, trabajadorId), contexto(admin.empresaId, trabajadorId)]);
    const requisito = info?.requisitos.find((r) => r === valor);
    if (!info || !requisito) throw errores.requisitoNoEncontrado();
    const registro = (await contratistas.listRequisitos(t.id)).find((r) => r.requisito === requisito);
    return { t, requisito, registro };
  }

  /** Enlace firmado `<archivo>.<vence (s)>.<HMAC>`; el HMAC incluye al admin (no sirve a otro). */
  const firmaArchivo = (adminId: string, archivoId: string, vence: number) =>
    hmacSha256Hex(deps.claveEnlaces, `contratista-archivo:${adminId}:${archivoId}:${vence}`);

  async function archivoDeEmpresa(admin: AdminSesionActiva, archivoId: string) {
    const archivo = await contratistas.findArchivo(archivoId);
    // Mismo 404 si no existe o es de otra empresa.
    if (!archivo || !(await trabajadores.findDeEmpresa(archivo.trabajadorId, admin.empresaId))) throw errores.archivoNoEncontrado();
    return archivo;
  }

  return {
    deps,
    trabajadores,
    contratistas,
    programas,
    evaluacion,
    formatos,
    certificados,
    certificado,
    auditoria,
    correo,
    ahora,
    auditar,
    exigirSst,
    contexto,
    contratistaDe,
    contratistaActivo,
    requisitoDe,
    aprobadoDe,
    firmaArchivo,
    archivoDeEmpresa,
  };
}

export type ContextoAdminContratistas = ReturnType<typeof contextoAdminContratistas>;

/** Revisión del responsable SST: guarda, recalcula el programa del contratista y audita. */
async function revisar(
  { deps, contratistas, ahora, auditar }: ContextoAdminContratistas,
  admin: AdminSesionActiva,
  t: { readonly id: string; readonly empresaId: string },
  { requisito, registro }: { readonly requisito: RequisitoContratista; readonly registro: RequisitoRegistro },
  cambios: Parameters<ContratistasRepository['guardarRequisito']>[2],
  accion: string,
  detalleAuditoria: EntradaAuditoria['detalle'],
): Promise<void> {
  const momento = ahora().toISOString();
  await contratistas.guardarRequisito(t.id, requisito, { ...cambios, revisadoAt: momento, revisadoPor: admin.adminId }, momento);
  const persona: Persona = { trabajadorId: t.id, empresaId: t.empresaId, audiencia: 'contratista' };
  await deps.programa.sincronizar(persona);
  await auditar(admin, {
    accion,
    entidad: 'contratista_requisitos',
    entidadId: t.id,
    detalle: {
      requisito,
      ...detalleAuditoria,
      antes: json({ estado: registro.estado }),
      despues: json({ estado: cambios.estado ?? registro.estado }),
    },
  });
}

async function listar(
  ctx: ContextoAdminContratistas,
  ...[admin, filtros]: Parameters<AdminContratistasService['listar']>
): ReturnType<AdminContratistasService['listar']> {
  const { contexto } = ctx;
  const info = await contexto(admin.empresaId);
  const { filas: todas, alertas } = await filasContratistas(ctx, admin, info);
  const q = filtros.q?.toLocaleLowerCase('es') ?? '';
  const visibles = todas.filter(
    (f) =>
      (!filtros.empresa || f.empresaContratista?.id === filtros.empresa) &&
      (!filtros.estado || f.estado === filtros.estado) &&
      (!filtros.novedades || f.novedades > 0) &&
      (!q || f.nombre.toLocaleLowerCase('es').includes(q) || f.cedula.includes(q)),
  );
  const empresas = new Map(todas.flatMap((f) => (f.empresaContratista ? [[f.empresaContratista.id, f.empresaContratista] as const] : [])));
  return {
    kpis: {
      total: todas.length,
      certificados: todas.filter((f) => f.estado === 'certificado').length,
      listos: todas.filter((f) => f.estado === 'listo').length,
      enRevision: todas.filter((f) => f.estado === 'en_revision').length,
      conNovedades: todas.filter((f) => f.novedades > 0).length,
      porVencer: new Set(alertas.map((a) => a.trabajadorId)).size,
    },
    empresas: [...empresas.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
    alertas,
    filas: visibles,
    conPrograma: info !== null,
  };
}

/** Una vacuna solo cambia de estado por sus dosis (`revisarDosis`). */
function exigirNoVacuna(requisito: string): void {
  if (esRequisito(requisito) && esVacuna(requisito)) throw errores.vacunaPorDosis();
}

async function aprobar(
  ctx: ContextoAdminContratistas,
  ...[admin, trabajadorId, valor]: Parameters<AdminContratistasService['aprobar']>
): ReturnType<AdminContratistasService['aprobar']> {
  const { exigirSst, requisitoDe } = ctx;
  await exigirSst(admin, 'aprobar', 'trabajadores', trabajadorId);
  exigirNoVacuna(valor);
  const { t, requisito, registro } = await requisitoDe(admin, trabajadorId, valor);
  if (registro?.estado !== 'enviado' && registro?.estado !== 'rechazado') throw errores.requisitoSinEnvio();
  await exigirAprobable(ctx, t.id, requisito);
  await revisar(ctx, admin, t, { requisito, registro }, { estado: 'aprobado', rechazoMotivo: null }, 'requisito_aprobado', {});
  return detalleContratista(ctx, admin, t.id);
}

async function rechazar(
  ctx: ContextoAdminContratistas,
  ...[admin, trabajadorId, valor, motivo]: Parameters<AdminContratistasService['rechazar']>
): ReturnType<AdminContratistasService['rechazar']> {
  const { exigirSst, requisitoDe } = ctx;
  await exigirSst(admin, 'rechazar', 'trabajadores', trabajadorId);
  exigirNoVacuna(valor);
  const { t, requisito, registro } = await requisitoDe(admin, trabajadorId, valor);
  if (!registro || registro.estado === 'pendiente') throw errores.requisitoSinEnvio();
  await revisar(
    ctx,
    admin,
    t,
    { requisito, registro },
    { estado: 'rechazado', rechazoMotivo: motivo, novedadAceptadaAt: null, novedadAceptadaPor: null },
    'requisito_rechazado',
    // El motivo puede contar el concepto médico: en un requisito sensible no se copia a la auditoría.
    esRequisitoSensible(requisito) ? {} : { motivo },
  );
  return detalleContratista(ctx, admin, t.id);
}

async function aceptarNovedad(
  ctx: ContextoAdminContratistas,
  ...[admin, trabajadorId, valor]: Parameters<AdminContratistasService['aceptarNovedad']>
): ReturnType<AdminContratistasService['aceptarNovedad']> {
  const { ahora, exigirSst, requisitoDe } = ctx;
  await exigirSst(admin, 'aceptar_novedad', 'trabajadores', trabajadorId);
  const { t, requisito, registro } = await requisitoDe(admin, trabajadorId, valor);
  if (registro?.estado !== 'no_posee') throw errores.requisitoSinNovedad();
  const momento = ahora().toISOString();
  await revisar(
    ctx,
    admin,
    t,
    { requisito, registro },
    { novedadAceptadaAt: momento, novedadAceptadaPor: admin.adminId },
    'novedad_aceptada',
    {},
  );
  return detalleContratista(ctx, admin, t.id);
}

async function enlaceArchivo(
  ctx: ContextoAdminContratistas,
  ...[admin, archivoId]: Parameters<AdminContratistasService['enlaceArchivo']>
): ReturnType<AdminContratistasService['enlaceArchivo']> {
  const { ahora, auditar, exigirSst, firmaArchivo, archivoDeEmpresa } = ctx;
  const archivo = await archivoDeEmpresa(admin, archivoId);
  await exigirSst(admin, 'enlace_archivo', 'contratista_archivos', archivo.id);
  const segundos = REGLAS_ADMIN.segundosEnlaceFormato;
  const vence = Math.floor(ahora().getTime() / 1000) + segundos;
  const token = `${archivo.id}.${vence}.${await firmaArchivo(admin.adminId, archivo.id, vence)}`;
  await auditar(admin, {
    accion: 'archivo_contratista_consultado',
    entidad: 'contratista_archivos',
    entidadId: archivo.id,
    detalle: { requisito: archivo.requisito, dosis: archivo.dosis },
  });
  return { url: API_ADMIN.contratistaArchivo(token), expiraEnSegundos: segundos };
}

async function archivo(
  ctx: ContextoAdminContratistas,
  ...[admin, token]: Parameters<AdminContratistasService['archivo']>
): ReturnType<AdminContratistasService['archivo']> {
  const { contratistas, ahora, exigirSst, firmaArchivo, archivoDeEmpresa } = ctx;
  const [archivoId, venceTexto, firma] = token.split('.');
  const vence = Number(venceTexto);
  const vigente =
    archivoId !== undefined &&
    firma !== undefined &&
    Number.isInteger(vence) &&
    vence >= Math.floor(ahora().getTime() / 1000) &&
    igualesHex(firma, await firmaArchivo(admin.adminId, archivoId, vence));
  if (!vigente) throw errores.enlaceVencido();
  const archivo = await archivoDeEmpresa(admin, archivoId);
  // El rol se vuelve a comprobar: un enlace no sobrevive a un cambio de rol.
  await exigirSst(admin, 'descargar_archivo', 'contratista_archivos', archivo.id);
  const contenido = await contratistas.descargarArchivo(archivo.path);
  if (!contenido) throw errores.archivoNoEncontrado();
  await registrarVista(ctx, admin, archivo);
  return { contenido, tipo: archivo.mime, nombreArchivo: archivo.nombreOriginal };
}

async function exportarCsv(
  ctx: ContextoAdminContratistas,
  ...[admin]: Parameters<AdminContratistasService['exportarCsv']>
): ReturnType<AdminContratistasService['exportarCsv']> {
  const { ahora, auditar, contexto } = ctx;
  const info = await contexto(admin.empresaId);
  const { filas: todas } = await filasContratistas(ctx, admin, info);
  const columnas: readonly ColumnaContratista[] = [
    'induccion',
    'cedula',
    'seguridad_social',
    'arl_afiliacion',
    'aptitud_medica',
    'entrega_epp',
    'induccion_empresa',
    'vacunas',
  ];
  const contenido = escribirCsv(
    [
      'Nombre',
      'Cédula',
      'Cargo',
      'Empresa contratista',
      'NIT',
      'Estado',
      'Inducción',
      'Formatos',
      'Cédula (documento)',
      'Seguridad social',
      'Seguridad social vence',
      'Afiliación ARL',
      'Clase de riesgo ARL',
      'Aptitud médica',
      'Entrega de EPP',
      'Inducción empresa',
      'Vacunas',
      'Novedades',
      'Documentos pendientes',
      'Certificado',
      'Certificado vence',
    ],
    todas.map((f) => {
      const [induccion, cedula, seguridad, arl, aptitud, epp, induccionEmpresa, vacunas] = columnas.map(
        (c) => ETIQUETA_SEMAFORO[f.semaforo[c]],
      );
      return [
        f.nombre,
        f.cedula,
        f.cargo,
        f.empresaContratista?.nombre ?? '',
        f.empresaContratista?.nit ?? '',
        ETIQUETA_ESTADO[f.estado],
        induccion,
        `${f.formatos.enviados}/${f.formatos.total}`,
        cedula,
        seguridad,
        f.seguridadSocialVence ?? '',
        arl,
        f.claseRiesgo === null ? '' : claseRiesgoRomana(f.claseRiesgo),
        aptitud,
        epp,
        induccionEmpresa,
        vacunas,
        f.novedades,
        f.documentosPendientes,
        f.certificado?.codigo ?? '',
        f.certificado?.venceEl ?? '',
      ];
    }),
  );
  await auditar(admin, { accion: 'exportar_contratistas', entidad: 'trabajadores', entidadId: null, detalle: { filas: todas.length } });
  return { contenido, nombreArchivo: `contratistas-${admin.codigoEmpresa.toLowerCase()}-${fechaBogota(ahora())}.csv` };
}

export function createAdminContratistasService(deps: AdminContratistasDeps): AdminContratistasService {
  const ctx = contextoAdminContratistas(deps);
  return {
    listar: (...args) => listar(ctx, ...args),
    detalle: (...args) => detalleContratista(ctx, ...args),
    aprobar: (...args) => aprobar(ctx, ...args),
    rechazar: (...args) => rechazar(ctx, ...args),
    aceptarNovedad: (...args) => aceptarNovedad(ctx, ...args),
    revisarDosis: (...args) => revisarDosis(ctx, ...args),
    enlaceArchivo: (...args) => enlaceArchivo(ctx, ...args),
    archivo: (...args) => archivo(ctx, ...args),
    conceptoMedico: (...args) => conceptoMedico(ctx, ...args),
    generarCertificado: (...args) => generarCertificado(ctx, ...args),
    enviarCertificado: (...args) => enviarCertificado(ctx, ...args),
    exportarCsv: (...args) => exportarCsv(ctx, ...args),
  };
}
