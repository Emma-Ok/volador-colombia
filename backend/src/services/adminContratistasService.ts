import {
  API_ADMIN,
  REGLAS_ADMIN,
  REGLAS_CONTRATISTAS,
  reglasDeActividad,
  requisitosDeActividad,
  type ReglaRequisito,
  tieneDatosSensibles,
  type Actividad,
  type AlertaVencimiento,
  type CertificadoIngreso,
  type ColumnaContratista,
  type ContratistaDetalle,
  type ContratistaFila,
  type ContratistasAdmin,
  type EnlaceFormato,
  type EnvioCertificado,
  type EstadoContratista,
  type FiltrosContratistas,
  type RequisitoAdmin,
  type RequisitoContratista,
  type Semaforo,
  type TipoArchivoDocumento,
} from '@volador/shared';
import { hmacSha256Hex } from '../lib/crypto.ts';
import { escribirCsv } from '../lib/csv.ts';
import { errores } from '../lib/errors.ts';
import type {
  AdminSesionActiva,
  ContratistaBase,
  ContratistasRepository,
  EmpresasContratistasRepository,
  EntradaAuditoria,
  RequisitoRegistro,
  AuditoriaRepository,
} from '../puertos/index.ts';
import type { FormatosRepository } from '../puertos/formatos.ts';
import type { ProgramaEmpresa, ProgramasRepository } from '../puertos/programa.ts';
import type { Certificado, CertificadosRepository } from '../puertos/certificados.ts';
import type { EvaluacionRepository, Intento } from '../puertos/evaluacion.ts';
import type { TrabajadoresRepository } from '../puertos/acceso.ts';
import { igualesHex } from './adminService.ts';
import type { CertificadoService, PdfCertificado } from '../aplicacion/certificados.ts';
import { diasEntre, fechaBogota } from '../dominio/certificados.ts';
import { aRequisitoEstado, reglaPorDefecto } from './contratistasService.ts';
import { escaparHtml, type CorreoService } from './correoService.ts';
import type { Persona, ProgramaService } from '../aplicacion/programa.ts';
import { actividadDeEvaluacion, actividadesEnOrden } from '../dominio/programa.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Nombres para el CSV y para "qué falta" (el panel usa los mismos). */
export const NOMBRES_REQUISITO: Readonly<Record<RequisitoContratista, string>> = {
  cedula: 'Cédula',
  seguridad_social: 'Seguridad social / ARL',
  entrega_epp: 'Entrega de EPP',
  induccion_empresa: 'Inducción de la empresa contratista',
  vacuna_tetano: 'Vacuna tétano',
  vacuna_hepatitis_b: 'Vacuna hepatitis B',
  vacuna_fiebre_amarilla: 'Vacuna fiebre amarilla',
};

const COLUMNA_DE: Readonly<Record<RequisitoContratista, ColumnaContratista>> = {
  cedula: 'cedula',
  seguridad_social: 'seguridad_social',
  entrega_epp: 'entrega_epp',
  induccion_empresa: 'induccion_empresa',
  vacuna_tetano: 'vacunas',
  vacuna_hepatitis_b: 'vacunas',
  vacuna_fiebre_amarilla: 'vacunas',
};

/** Un requisito cuenta para el certificado si está aprobado (y vigente) o su novedad fue aceptada. */
export function requisitoCumple(r: RequisitoRegistro | undefined, hoy: string): boolean {
  if (!r) return false;
  if (r.estado === 'no_posee') return r.novedadAceptadaAt !== null;
  return r.estado === 'aprobado' && !(r.fechaVigencia !== null && r.fechaVigencia < hoy);
}

export function semaforoRequisito(r: RequisitoRegistro | undefined, hoy: string): Semaforo {
  if (!r) return 'pendiente';
  if (r.fechaVigencia !== null && r.fechaVigencia < hoy && r.estado !== 'no_posee') return 'alerta';
  switch (r.estado) {
    case 'aprobado':
      return 'ok';
    case 'enviado':
      return 'revision';
    case 'no_posee':
      return r.novedadAceptadaAt ? 'ok' : 'alerta';
    case 'rechazado':
      return 'alerta';
    case 'pendiente':
      return 'pendiente';
  }
}

/** Varias celdas en una (vacunas): lo que exige acción primero. */
export function combinarSemaforos(valores: readonly Semaforo[]): Semaforo {
  for (const s of ['alerta', 'pendiente', 'revision'] as const) if (valores.includes(s)) return s;
  return valores.length > 0 ? 'ok' : 'pendiente';
}

/** Espera al responsable SST: documento enviado o novedad sin aceptar. */
const esperaRevision = (r: RequisitoRegistro) => r.estado === 'enviado' || (r.estado === 'no_posee' && r.novedadAceptadaAt === null);

export function aCertificadoIngreso(c: Certificado | null, hoy: string): CertificadoIngreso | null {
  if (!c) return null;
  return {
    codigo: c.codigo,
    fecha: c.datos.fecha,
    venceEl: c.venceEl,
    revocado: c.revocado,
    vigente: !c.revocado && !(c.venceEl !== null && c.venceEl < hoy),
  };
}

export function estadoContratista(input: {
  readonly certificado: CertificadoIngreso | null;
  readonly induccion: boolean;
  /** Los formatos digitales del programa (TH-FOR-011, SST-FOR-057, SST-FOR-065, SST-FOR-106) enviados. */
  readonly formatosCompletos: boolean;
  readonly requisitos: readonly RequisitoContratista[];
  readonly registros: ReadonlyMap<RequisitoContratista, RequisitoRegistro>;
  readonly hoy: string;
}): EstadoContratista {
  const { certificado, induccion, formatosCompletos, requisitos, registros, hoy } = input;
  if (certificado) return certificado.vigente ? 'certificado' : 'vencido';
  if (induccion && formatosCompletos && requisitos.every((r) => requisitoCumple(registros.get(r), hoy))) return 'listo';
  return [...registros.values()].some(esperaRevision) ? 'en_revision' : 'pendiente';
}

/** Qué falta para el certificado de ingreso (vacío: se puede generar). */
export function faltantesCertificado(
  induccion: boolean,
  /** Códigos de los formatos digitales del programa que aún no ha enviado. */
  formatosPendientes: readonly string[],
  requisitos: readonly RequisitoContratista[],
  registros: ReadonlyMap<RequisitoContratista, RequisitoRegistro>,
  hoy: string,
): string[] {
  return [
    ...(induccion ? [] : ['Inducción de seguridad: evaluación sin aprobar']),
    ...formatosPendientes.map((codigo) => `Formato ${codigo} sin enviar`),
    ...requisitos.filter((r) => !requisitoCumple(registros.get(r), hoy)).map((r) => NOMBRES_REQUISITO[r]),
  ];
}

const ETIQUETA_SEMAFORO: Readonly<Record<Semaforo, string>> = {
  ok: 'Aprobado',
  revision: 'En revisión',
  alerta: 'Rechazado / novedad',
  pendiente: 'Pendiente',
};
const ETIQUETA_ESTADO: Readonly<Record<EstadoContratista, string>> = {
  pendiente: 'Pendiente',
  en_revision: 'En revisión',
  listo: 'Listo para certificar',
  certificado: 'Certificado vigente',
  vencido: 'Certificado no vigente',
};

const ahoraHoy = (ahora: () => Date) => fechaBogota(ahora());

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface AdminContratistasDeps {
  readonly trabajadores: Pick<TrabajadoresRepository, 'findDeEmpresa'>;
  readonly contratistas: ContratistasRepository;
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
  enlaceArchivo(admin: AdminSesionActiva, archivoId: string): Promise<EnlaceFormato>;
  archivo(admin: AdminSesionActiva, token: string): Promise<ArchivoAdjunto>;
  generarCertificado(admin: AdminSesionActiva, trabajadorId: string, vigenciaMeses: number | undefined): Promise<ContratistaDetalle>;
  enviarCertificado(admin: AdminSesionActiva, trabajadorId: string, correos: readonly string[]): Promise<EnvioCertificado>;
  exportarCsv(admin: AdminSesionActiva): Promise<{ readonly contenido: string; readonly nombreArchivo: string }>;
}

/** Claves estables (iguales en todas las versiones) de esas actividades. */
function clavesDe(ctx: Contexto, actividadIds: readonly string[]): string[] {
  return actividadIds.flatMap((id) => {
    const clave = ctx.programa.claves[id];
    return clave ? [clave] : [];
  });
}

interface Contexto {
  readonly programa: ProgramaEmpresa;
  readonly actividades: readonly Actividad[];
  readonly cursoId: string | null;
  readonly evaluacionActividadId: string | null;
  readonly requisitos: readonly RequisitoContratista[];
  /** Reglas de cada requisito según la versión (dosis, vigencia, "No poseo"). */
  readonly reglas: ReadonlyMap<RequisitoContratista, ReglaRequisito>;
  readonly formatoActividades: readonly Extract<Actividad, { tipo: 'formato' }>[];
  /** Formatos digitales que exige el certificado de ingreso (todos los del programa). */
  readonly formatosRequeridos: readonly { readonly formatoId: string; readonly codigo: string }[];
}

export function createAdminContratistasService(deps: AdminContratistasDeps): AdminContratistasService {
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
    const actividades = actividadesEnOrden(programa);
    const evaluacionDelPrograma = actividadDeEvaluacion(actividades);
    return {
      programa,
      actividades,
      cursoId: evaluacionDelPrograma?.cursoId ?? null,
      evaluacionActividadId: evaluacionDelPrograma?.id ?? null,
      requisitos: actividades.flatMap((a) => (a.tipo === 'documento' ? requisitosDeActividad(a.config) : [])),
      reglas: new Map(
        actividades.flatMap((a) => (a.tipo === 'documento' ? reglasDeActividad(a.config) : [])).map((r) => [r.requisito, r] as const),
      ),
      formatoActividades: actividades.filter((a): a is Extract<Actividad, { tipo: 'formato' }> => a.tipo === 'formato'),
      formatosRequeridos: actividades.flatMap((a) =>
        a.tipo === 'formato' && a.formatoId ? [{ formatoId: a.formatoId, codigo: a.codigo ?? a.titulo }] : [],
      ),
    };
  }

  async function contratistaDe(admin: AdminSesionActiva, id: string) {
    const t = await trabajadores.findDeEmpresa(id, admin.empresaId);
    if (!t || t.tipo !== 'Contratista') throw errores.contratistaNoEncontrado();
    return t;
  }

  async function requisitoDe(admin: AdminSesionActiva, trabajadorId: string, valor: string) {
    const [t, ctx] = await Promise.all([contratistaDe(admin, trabajadorId), contexto(admin.empresaId, trabajadorId)]);
    const requisito = ctx?.requisitos.find((r) => r === valor);
    if (!ctx || !requisito) throw errores.requisitoNoEncontrado();
    const registro = (await contratistas.listRequisitos(t.id)).find((r) => r.requisito === requisito);
    return { t, requisito, registro };
  }

  /** Mejor intento aprobado del curso de la evaluación (de él salen el puntaje y el `intento_id`). */
  const aprobadoDe = (intentos: readonly Intento[]) =>
    intentos.filter((i) => i.aprobado === true).sort((a, b) => (b.puntaje ?? 0) - (a.puntaje ?? 0))[0];

  async function detalle(admin: AdminSesionActiva, trabajadorId: string): Promise<ContratistaDetalle> {
    const t = await contratistaDe(admin, trabajadorId);
    const ctx = await contexto(admin.empresaId, t.id);
    const hoy = ahoraHoy(ahora);
    const [registros, archivos, intentos, enviados, cert, empresaContratista] = await Promise.all([
      contratistas.listRequisitos(t.id),
      contratistas.listArchivos(t.id),
      ctx?.cursoId ? evaluacion.listIntentos(t.id, ctx.cursoId) : Promise.resolve([]),
      formatos.listEnviados(t.id),
      ctx ? certificados.findByTrabajadorPrograma(t.id, ctx.programa.id) : Promise.resolve(null),
      deps.empresasContratistas.findDeTrabajador(t.id),
    ]);
    const porRequisito = new Map(registros.map((r) => [r.requisito, r]));
    const aprobado = aprobadoDe(intentos);
    const cerrados = intentos.filter((i) => i.finalizadoAt !== null && !i.archivado);
    const ultimo = aprobado ?? cerrados.at(-1);
    const enviadoDe = new Map(enviados.map((e) => [e.formatoId, e.enviadoAt]));
    const formatosFilas = (
      await Promise.all(
        (ctx?.formatoActividades ?? []).map(async (a) => {
          const def = a.formatoId ? await formatos.findFormato(a.formatoId, admin.empresaId) : null;
          return def
            ? { formatoId: def.id, codigo: def.codigo, titulo: def.titulo, sensible: tieneDatosSensibles(def.esquema), enviadoAt: enviadoDe.get(def.id) ?? null }
            : null;
        }),
      )
    ).filter((f) => f !== null);
    const requisitos = ctx?.requisitos ?? [];
    const certificadoIngreso = aCertificadoIngreso(cert, hoy);
    const induccion = aprobado !== undefined;
    const formatosPendientes = (ctx?.formatosRequeridos ?? []).filter((f) => !enviadoDe.has(f.formatoId)).map((f) => f.codigo);
    return {
      id: t.id,
      nombre: t.nombre,
      cedula: t.cedula,
      cargo: t.cargo,
      empresaContratista,
      estado: estadoContratista({
        certificado: certificadoIngreso,
        induccion,
        formatosCompletos: formatosPendientes.length === 0,
        requisitos,
        registros: porRequisito,
        hoy,
      }),
      evaluacion: { aprobado: induccion, puntaje: ultimo?.puntaje ?? null, total: ultimo?.total ?? null, intentos: cerrados.length },
      formatos: formatosFilas,
      requisitos: requisitos.map((r): RequisitoAdmin => {
        const registro = porRequisito.get(r);
        return {
          ...aRequisitoEstado(ctx?.reglas.get(r) ?? reglaPorDefecto(r), registro, archivos),
          // El panel ve el motivo aunque el contratista ya haya vuelto a subir (historial).
          rechazoMotivo: registro?.rechazoMotivo ?? null,
          novedadAt: registro?.novedadAt ?? null,
          revisadoAt: registro?.revisadoAt ?? null,
          enviadoAt: registro?.enviadoAt ?? null,
        };
      }),
      certificado: certificadoIngreso,
      // Vigente: nada falta. Sin certificado, o vencido / revocado (para renovarlo): lo que falta para emitir uno.
      faltantes: certificadoIngreso?.vigente ? [] : faltantesCertificado(induccion, formatosPendientes, requisitos, porRequisito, hoy),
      correoHabilitado: correo.habilitado,
    };
  }

  /** Revisión del responsable SST: guarda, recalcula el programa del contratista y audita. */
  async function revisar(
    admin: AdminSesionActiva,
    t: { readonly id: string; readonly empresaId: string },
    requisito: RequisitoContratista,
    cambios: Parameters<ContratistasRepository['guardarRequisito']>[2],
    accion: string,
    detalleAuditoria: EntradaAuditoria['detalle'],
  ): Promise<ContratistaDetalle> {
    const momento = ahora().toISOString();
    await contratistas.guardarRequisito(t.id, requisito, { ...cambios, revisadoAt: momento, revisadoPor: admin.adminId }, momento);
    const persona: Persona = { trabajadorId: t.id, empresaId: t.empresaId, audiencia: 'contratista' };
    await deps.programa.sincronizar(persona);
    await auditar(admin, { accion, entidad: 'contratista_requisitos', entidadId: t.id, detalle: { requisito, ...detalleAuditoria } });
    return detalle(admin, t.id);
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

  async function filas(admin: AdminSesionActiva, ctx: Contexto | null): Promise<{ filas: ContratistaFila[]; alertas: AlertaVencimiento[] }> {
    const hoy = ahoraHoy(ahora);
    const formatoIds = [...new Set(ctx?.formatosRequeridos.map((f) => f.formatoId))];
    const [personas, registros, progreso, certs, respuestas] = await Promise.all([
      contratistas.listContratistasEmpresa(admin.empresaId),
      contratistas.listRequisitosEmpresa(admin.empresaId),
      // La evaluación en cualquier versión (misma clave) y los certificados de todas las versiones.
      ctx?.evaluacionActividadId ? programas.listProgresoDeClaves(clavesDe(ctx, [ctx.evaluacionActividadId])) : Promise.resolve([]),
      contratistas.listCertificadosContratistas(admin.empresaId),
      contratistas.listFormatosEnviados(formatoIds),
    ]);
    const completadas = progreso.filter((p) => p.estado === 'completada');
    const requisitos = ctx?.requisitos ?? [];
    const alertas: AlertaVencimiento[] = [];

    const filasCalculadas = personas.map((p: ContratistaBase): ContratistaFila => {
      const propios = new Map(registros.filter((r) => r.trabajadorId === p.id).map((r) => [r.requisito, r]));
      const induccion = completadas.some((c) => c.trabajadorId === p.id && c.actividadId === ctx?.evaluacionActividadId);
      // Formatos enviados: las respuestas (inmutables), no la materialización del programa.
      const enviados = new Set(respuestas.filter((r) => r.trabajadorId === p.id).map((r) => r.formatoId)).size;
      const formatosCompletos = enviados >= formatoIds.length;
      const cert = aCertificadoIngreso(certs.find((c) => c.trabajadorId === p.id) ?? null, hoy);
      const semaforo: Record<ColumnaContratista, Semaforo> = {
        induccion: induccion ? 'ok' : 'pendiente',
        formatos: formatosCompletos ? 'ok' : 'pendiente',
        cedula: 'pendiente',
        seguridad_social: 'pendiente',
        entrega_epp: 'pendiente',
        induccion_empresa: 'pendiente',
        vacunas: 'pendiente',
      };
      const porColumna = new Map<ColumnaContratista, Semaforo[]>();
      for (const r of requisitos) {
        const col = COLUMNA_DE[r];
        porColumna.set(col, [...(porColumna.get(col) ?? []), semaforoRequisito(propios.get(r), hoy)]);
      }
      for (const [col, valores] of porColumna) semaforo[col] = combinarSemaforos(valores);

      const seguridad = propios.get('seguridad_social');
      const seguridadVence = seguridad && seguridad.estado !== 'no_posee' ? seguridad.fechaVigencia : null;
      if (cert && !cert.revocado && cert.venceEl && diasEntre(hoy, cert.venceEl) <= REGLAS_CONTRATISTAS.diasAlerta) {
        alertas.push({ trabajadorId: p.id, nombre: p.nombre, tipo: 'certificado', venceEl: cert.venceEl, dias: diasEntre(hoy, cert.venceEl) });
      }
      if (seguridadVence && diasEntre(hoy, seguridadVence) <= REGLAS_CONTRATISTAS.diasAlerta) {
        alertas.push({ trabajadorId: p.id, nombre: p.nombre, tipo: 'seguridad_social', venceEl: seguridadVence, dias: diasEntre(hoy, seguridadVence) });
      }
      return {
        id: p.id,
        nombre: p.nombre,
        cedula: p.cedula,
        cargo: p.cargo,
        empresaContratista: p.empresaContratista,
        estado: estadoContratista({ certificado: cert, induccion, formatosCompletos, requisitos, registros: propios, hoy }),
        semaforo,
        novedades: [...propios.values()].filter((r) => r.estado === 'no_posee' && r.novedadAceptadaAt === null).length,
        formatos: { enviados, total: formatoIds.length },
        certificado: cert,
        seguridadSocialVence: seguridadVence,
      };
    });
    alertas.sort((a, b) => a.dias - b.dias);
    return { filas: filasCalculadas, alertas };
  }

  return {
    async listar(admin, filtros) {
      const ctx = await contexto(admin.empresaId);
      const { filas: todas, alertas } = await filas(admin, ctx);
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
        conPrograma: ctx !== null,
      };
    },

    detalle,

    async aprobar(admin, trabajadorId, valor) {
      await exigirSst(admin, 'aprobar', 'trabajadores', trabajadorId);
      const { t, requisito, registro } = await requisitoDe(admin, trabajadorId, valor);
      if (registro?.estado !== 'enviado' && registro?.estado !== 'rechazado') throw errores.requisitoSinEnvio();
      return revisar(admin, t, requisito, { estado: 'aprobado', rechazoMotivo: null }, 'requisito_aprobado', {});
    },

    async rechazar(admin, trabajadorId, valor, motivo) {
      await exigirSst(admin, 'rechazar', 'trabajadores', trabajadorId);
      const { t, requisito, registro } = await requisitoDe(admin, trabajadorId, valor);
      if (!registro || registro.estado === 'pendiente') throw errores.requisitoSinEnvio();
      return revisar(
        admin,
        t,
        requisito,
        { estado: 'rechazado', rechazoMotivo: motivo, novedadAceptadaAt: null, novedadAceptadaPor: null },
        'requisito_rechazado',
        { motivo },
      );
    },

    async aceptarNovedad(admin, trabajadorId, valor) {
      await exigirSst(admin, 'aceptar_novedad', 'trabajadores', trabajadorId);
      const { t, requisito, registro } = await requisitoDe(admin, trabajadorId, valor);
      if (registro?.estado !== 'no_posee') throw errores.requisitoSinNovedad();
      const momento = ahora().toISOString();
      return revisar(admin, t, requisito, { novedadAceptadaAt: momento, novedadAceptadaPor: admin.adminId }, 'novedad_aceptada', {});
    },

    async enlaceArchivo(admin, archivoId) {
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
    },

    async archivo(admin, token) {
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
      return { contenido, tipo: archivo.mime, nombreArchivo: archivo.nombreOriginal };
    },

    async generarCertificado(admin, trabajadorId, vigenciaMeses) {
      await exigirSst(admin, 'generar_certificado', 'trabajadores', trabajadorId);
      const t = await contratistaDe(admin, trabajadorId);
      const ctx = await contexto(admin.empresaId, t.id);
      if (!ctx?.cursoId) throw errores.programaNoEncontrado();
      const actual = await detalle(admin, t.id);
      // Idempotente mientras el certificado esté vigente.
      if (actual.certificado?.vigente) return actual;
      // Sin certificado o renovación (vencido o revocado): mismas exigencias que la primera vez, al día de hoy.
      if (actual.faltantes.length > 0) throw errores.certificadoIngresoNoDisponible(actual.faltantes.length);
      const intento = aprobadoDe(await evaluacion.listIntentos(t.id, ctx.cursoId));
      if (!intento || intento.puntaje === null || intento.total === null) throw errores.certificadoIngresoNoDisponible(1);
      const anterior = actual.certificado ? await certificados.findByTrabajadorPrograma(t.id, ctx.programa.id) : null;
      if (anterior) {
        // El anterior queda en el histórico (código verificable, no válido) y deja libre el único por programa.
        await certificados.archivar(anterior.id, ahora().toISOString());
        await auditar(admin, {
          accion: 'certificado_ingreso_archivado',
          entidad: 'certificados',
          entidadId: anterior.id,
          detalle: { codigo: anterior.codigo, motivo: anterior.revocado ? 'revocado' : 'vencido', venceEl: anterior.venceEl },
        });
      }
      const meses = vigenciaMeses ?? REGLAS_CONTRATISTAS.vigenciaMesesDefecto;
      const emitido = await certificado.emitir({
        trabajadorId: t.id,
        programa: { id: ctx.programa.id, nombre: ctx.programa.nombre, proyecto: ctx.programa.proyecto },
        cursoId: ctx.cursoId,
        intento: { id: intento.id, puntaje: intento.puntaje, total: intento.total },
        requierePeligros: false,
        ingreso: { vigenciaMeses: meses, empresaContratista: actual.empresaContratista },
      });
      await auditar(admin, {
        accion: 'certificado_ingreso_generado',
        entidad: 'certificados',
        entidadId: emitido.id,
        detalle: { codigo: emitido.codigo, vigenciaMeses: meses, venceEl: emitido.venceEl, renovacionDe: anterior?.codigo ?? null },
      });
      return detalle(admin, t.id);
    },

    async enviarCertificado(admin, trabajadorId, correos) {
      await exigirSst(admin, 'enviar_certificado', 'trabajadores', trabajadorId);
      const t = await contratistaDe(admin, trabajadorId);
      if (!correo.habilitado) throw errores.correoNoConfigurado();
      const ctx = await contexto(admin.empresaId, t.id);
      const cert = ctx ? await certificados.findByTrabajadorPrograma(t.id, ctx.programa.id) : null;
      if (!cert || cert.revocado) throw errores.sinCertificadoIngreso();
      const pdf: PdfCertificado = await certificado.pdfDeEmpresa(admin.empresaId, cert.codigo);
      const vence = cert.venceEl ? ` Vigente hasta el ${cert.venceEl.split('-').reverse().join('/')}.` : '';
      const texto = `${admin.empresaNombre} adjunta el certificado de ingreso de ${t.nombre} (código ${cert.codigo}).${vence}`;
      try {
        await correo.enviar({
          para: correos,
          asunto: `Certificado de ingreso · ${t.nombre}`,
          texto,
          html: `<p>${escaparHtml(texto)}</p>`,
          adjuntos: [{ nombre: `certificado-ingreso-${cert.codigo}.pdf`, contenido: pdf.contenido }],
        });
      } catch (error) {
        console.error(`[correo] certificado de ingreso ${cert.id}: ${error instanceof Error ? error.message : 'error'}`);
        throw errores.correoFallido();
      }
      // Solo los dominios: la auditoría no guarda los correos completos.
      const dominios = [...new Set(correos.map((c) => c.split('@')[1] ?? ''))].join(', ');
      await auditar(admin, {
        accion: 'certificado_ingreso_enviado',
        entidad: 'certificados',
        entidadId: cert.id,
        detalle: { codigo: cert.codigo, destinatarios: correos.length, dominios },
      });
      return { enviados: correos.length };
    },

    async exportarCsv(admin) {
      const ctx = await contexto(admin.empresaId);
      const { filas: todas } = await filas(admin, ctx);
      const columnas: readonly ColumnaContratista[] = ['induccion', 'cedula', 'seguridad_social', 'entrega_epp', 'induccion_empresa', 'vacunas'];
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
          'Entrega de EPP',
          'Inducción empresa',
          'Vacunas',
          'Novedades',
          'Certificado',
          'Certificado vence',
        ],
        todas.map((f) => {
          const [induccion, cedula, seguridad, epp, induccionEmpresa, vacunas] = columnas.map((c) => ETIQUETA_SEMAFORO[f.semaforo[c]]);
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
            epp,
            induccionEmpresa,
            vacunas,
            f.novedades,
            f.certificado?.codigo ?? '',
            f.certificado?.venceEl ?? '',
          ];
        }),
      );
      await auditar(admin, { accion: 'exportar_contratistas', entidad: 'trabajadores', entidadId: null, detalle: { filas: todas.length } });
      return { contenido, nombreArchivo: `contratistas-${admin.codigoEmpresa.toLowerCase()}-${fechaBogota(ahora())}.csv` };
    },
  };
}
