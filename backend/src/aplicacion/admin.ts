import {
  type AdminSesion,
  type ConsolidadoPeligros,
  type EnlaceFormato,
  type FiltrosTrabajadores,
  type ImportacionResultado,
  type ListaTrabajadores,
  REGLAS_ADMIN,
  type ResumenAdmin,
  RUTA_INGRESO_TRABAJADOR,
  type TrabajadorBasico,
  type TrabajadorDetalle,
  type TrabajadorPayloadValidado,
} from '@volador/shared';
import { hmacSha256Hex } from '../lib/crypto.ts';
import { errores, type ErrorConflicto, type ErrorValidacion } from '../dominio/errores.ts';
import { err, ok, type Result } from '../dominio/resultado.ts';
import { qrSvg } from '../lib/qr.ts';
import type {
  AdminSesionActiva,
  AuditoriaRepository,
  ConsultasAdminRepository,
  DatosTrabajador,
  EntradaAuditoria,
  FilaImportacion,
} from '../puertos/admin.ts';
import type { EmpresasContratistasRepository } from '../puertos/contratistas.ts';
import type { FormatosRepository } from '../puertos/formatos.ts';
import type { ProgramaEmpresa, ProgramasRepository } from '../puertos/programa.ts';
import type { PeligrosRepository } from '../puertos/peligros.ts';
import type { TrabajadorCertificado } from '../puertos/certificados.ts';
import type { EvaluacionRepository, EvaluacionVersion } from '../puertos/evaluacion.ts';
import type { Curso, CursosRepository, ProgresoRepository } from '../puertos/cursos.ts';
import type { TrabajadoresRepository } from '../puertos/acceso.ts';
import type { CertificadoService, PdfCertificado } from './certificados.ts';
import { enmascararCedula, fechaBogota } from '../dominio/certificados.ts';
import type { PdfFormato } from './formatos.ts';
import type { ProgramaService } from './programa.ts';
import { actividadDeEvaluacion, actividadesEnOrden } from '../dominio/programa.ts';
import { porcentajeCumplimiento, prepararImportacion } from '../dominio/admin.ts';
import { aBasico, aCursoAdmin, aProgramaAdmin, personaDe } from './adminMapeos.ts';
import { detalleTrabajador } from './adminDetalle.ts';
import { consolidadoPeligros, exportarCumplimiento, exportarPeligros, matrizSociodemografica } from './adminExportes.ts';
import { archivoFormato, enlaceFormato } from './adminFormatos.ts';

export { CODIGO_MATRIZ_SOCIODEMOGRAFICA } from './adminExportes.ts';

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface AdminServiceDeps {
  readonly cursos: CursosRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly progreso: ProgresoRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly peligros: PeligrosRepository;
  readonly consultas: ConsultasAdminRepository;
  readonly auditoria: AuditoriaRepository;
  readonly certificado: CertificadoService;
  readonly programas: ProgramasRepository;
  readonly programa: ProgramaService;
  readonly formatos: FormatosRepository;
  readonly empresasContratistas: EmpresasContratistasRepository;
  readonly ahora: () => Date;
  readonly publicSiteUrl: string;
  /** Clave de los enlaces firmados a los formatos (secreto del backend). */
  readonly claveEnlaces: string;
}

/** Código del formato de la encuesta cuya matriz descarga el panel. */

export interface ArchivoXlsx {
  readonly contenido: Uint8Array;
  readonly nombreArchivo: string;
}

export interface ArchivoCsv {
  readonly contenido: string;
  readonly nombreArchivo: string;
}

export interface AdminService {
  me(admin: AdminSesionActiva): AdminSesion;
  resumen(admin: AdminSesionActiva): Promise<ResumenAdmin>;
  listar(admin: AdminSesionActiva, filtros: FiltrosTrabajadores): Promise<ListaTrabajadores>;
  detalle(admin: AdminSesionActiva, trabajadorId: string): Promise<TrabajadorDetalle>;
  /** Cédula ya registrada en la empresa → `ErrorConflicto` `cedula_duplicada` (esperado: no se lanza). */
  crear(admin: AdminSesionActiva, payload: TrabajadorPayloadValidado): Promise<Result<TrabajadorBasico, ErrorConflicto>>;
  editar(
    admin: AdminSesionActiva,
    trabajadorId: string,
    cambios: Partial<DatosTrabajador>,
  ): Promise<Result<TrabajadorBasico, ErrorConflicto>>;
  /** CSV sin encabezado válido, vacío o demasiado grande → `ErrorValidacion` (los errores por fila van en el resultado). */
  importar(admin: AdminSesionActiva, csv: string): Promise<Result<ImportacionResultado, ErrorValidacion>>;
  /**
   * Reinducción: video de la evaluación en cero e intentos archivados (esas actividades y su asistencia vuelven a
   * pendiente). NO borra el certificado, los formatos firmados ni la identificación de peligros.
   */
  reiniciar(admin: AdminSesionActiva, trabajadorId: string): Promise<TrabajadorDetalle>;
  revocar(admin: AdminSesionActiva, codigo: string, motivo: string): Promise<void>;
  pdf(admin: AdminSesionActiva, codigo: string): Promise<PdfCertificado>;
  exportarCumplimiento(admin: AdminSesionActiva): Promise<ArchivoCsv>;
  exportarPeligros(admin: AdminSesionActiva): Promise<ArchivoCsv>;
  /**
   * Matriz SST-FOR-011 (.xlsx sobre la plantilla oficial), una fila por trabajador de la empresa. Lleva datos
   * sensibles: solo el rol `sst` (la negación también queda en audit_log).
   */
  matrizSociodemografica(admin: AdminSesionActiva): Promise<ArchivoXlsx>;
  consolidadoPeligros(admin: AdminSesionActiva): Promise<ConsolidadoPeligros>;
  qrAcceso(admin: AdminSesionActiva): string;
  /**
   * Enlace firmado de vida corta al PDF de un formato enviado. Si el formato tiene datos de salud, solo el rol
   * `sst` (los demás → 403). Toda consulta, permitida o negada, queda en `audit_log`.
   */
  enlaceFormato(admin: AdminSesionActiva, trabajadorId: string, formatoId: string): Promise<EnlaceFormato>;
  /** El PDF de un enlace firmado: vigente, del mismo admin y de su empresa (si no, 404). */
  archivoFormato(admin: AdminSesionActiva, token: string): Promise<PdfFormato>;
}

/** Dependencias y ayudantes compartidos por los casos de uso de AdminService. */
function contextoAdmin(deps: AdminServiceDeps) {
  const { cursos, trabajadores, progreso, evaluacion, peligros, consultas, auditoria, certificado, programas, programa, formatos, ahora } =
    deps;
  const { empresasContratistas } = deps;

  /**
   * El panel mide el programa activo de la empresa. Su "curso principal" es el de la evaluación del programa: de
   * él salen el % del video, los intentos, la identificación de peligros y el reinicio.
   */
  async function contexto(
    empresaId: string,
  ): Promise<{ programa: ProgramaEmpresa | null; curso: Curso | null; version: EvaluacionVersion | null }> {
    const activo = await programas.findActivoDeEmpresa(empresaId, 'trabajador');
    const evaluacionDelPrograma = activo && actividadDeEvaluacion(actividadesEnOrden(activo));
    const curso = evaluacionDelPrograma ? await cursos.findActivoDeEmpresa(evaluacionDelPrograma.cursoId, empresaId) : null;
    const version = curso ? await evaluacion.findVersionPublicada(curso.id) : null;
    return { programa: activo, curso, version };
  }

  /** Versión de la evaluación del trabajador (la asignada; si no empezó, la publicada). */
  async function versionDe(trabajadorId: string, curso: Curso | null, publicada: EvaluacionVersion | null) {
    if (!curso) return null;
    const asignada = await evaluacion.findAsignacion(trabajadorId, curso.id);
    return asignada && asignada !== publicada?.id ? evaluacion.findVersion(asignada) : publicada;
  }

  async function cursoPrincipal(empresaId: string): Promise<Curso | null> {
    return (await contexto(empresaId)).curso;
  }

  function auditar(admin: AdminSesionActiva, entrada: Omit<EntradaAuditoria, 'adminId' | 'empresaId'>): Promise<void> {
    return auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });
  }

  /** Marcar a alguien como Contratista exige el programa de contratistas publicado (si no, queda sin recorrido). */
  async function exigirProgramaContratistas(admin: AdminSesionActiva): Promise<void> {
    if (!(await programas.findActivoDeEmpresa(admin.empresaId, 'contratista'))) throw errores.sinProgramaContratistas();
  }

  async function trabajadorDe(admin: AdminSesionActiva, id: string): Promise<TrabajadorCertificado> {
    const trabajador = await trabajadores.findDeEmpresa(id, admin.empresaId);
    if (!trabajador) throw errores.trabajadorNoEncontrado();
    return trabajador;
  }

  function urlAcceso(admin: AdminSesionActiva): string {
    return `${deps.publicSiteUrl.replace(/\/+$/, '')}${RUTA_INGRESO_TRABAJADOR}?empresa=${encodeURIComponent(admin.codigoEmpresa)}`;
  }

  /** Enlace firmado: `<trabajador>.<formato>.<vence (s)>.<HMAC>`; el HMAC incluye al admin (no sirve a otro). */
  async function firmaEnlace(adminId: string, trabajadorId: string, formatoId: string, vence: number): Promise<string> {
    return hmacSha256Hex(deps.claveEnlaces, `formato:${adminId}:${trabajadorId}:${formatoId}:${vence}`);
  }

  /** Respuesta enviada de un trabajador y formato de la empresa del admin (404 si algo no es de su empresa). */
  async function respuestaDe(admin: AdminSesionActiva, trabajadorId: string, formatoId: string) {
    const trabajador = await trabajadorDe(admin, trabajadorId);
    const formato = await formatos.findFormato(formatoId, admin.empresaId);
    if (!formato) throw errores.formatoNoEnviado();
    const respuesta = await formatos.findRespuesta(trabajador.id, formato.id);
    if (!respuesta) throw errores.formatoNoEnviado();
    return { trabajador, formato, respuesta };
  }

  const sufijoArchivo = (admin: AdminSesionActiva) => `${admin.codigoEmpresa.toLowerCase()}-${fechaBogota(ahora())}`;

  return {
    deps,
    cursos,
    trabajadores,
    progreso,
    evaluacion,
    peligros,
    consultas,
    auditoria,
    certificado,
    programas,
    programa,
    formatos,
    ahora,
    empresasContratistas,
    contexto,
    versionDe,
    cursoPrincipal,
    auditar,
    exigirProgramaContratistas,
    trabajadorDe,
    urlAcceso,
    firmaEnlace,
    respuestaDe,
    sufijoArchivo,
  };
}

export type ContextoAdmin = ReturnType<typeof contextoAdmin>;

function me(ctx: ContextoAdmin, ...[admin]: Parameters<AdminService['me']>): ReturnType<AdminService['me']> {
  const { urlAcceso } = ctx;
  return {
    adminId: admin.adminId,
    email: admin.email,
    nombre: admin.nombre,
    empresaId: admin.empresaId,
    empresaNombre: admin.empresaNombre,
    codigoEmpresa: admin.codigoEmpresa,
    rol: admin.rol,
    urlAcceso: urlAcceso(admin),
  };
}

async function resumen(ctx: ContextoAdmin, ...[admin]: Parameters<AdminService['resumen']>): ReturnType<AdminService['resumen']> {
  const { trabajadores, consultas, contexto } = ctx;
  const { programa: activo, curso, version } = await contexto(admin.empresaId);
  const [conteos, sinFechaExpedicion] = await Promise.all([
    consultas.resumen(admin.empresaId, activo?.id ?? null),
    trabajadores.contarSinFechaExpedicion(admin.empresaId),
  ]);
  return {
    programa: aProgramaAdmin(activo),
    curso: aCursoAdmin(curso, version),
    ...conteos,
    porcentajeCumplimiento: porcentajeCumplimiento(conteos.completados, conteos.trabajadores),
    sinFechaExpedicion,
  };
}

async function listar(ctx: ContextoAdmin, ...[admin, filtros]: Parameters<AdminService['listar']>): ReturnType<AdminService['listar']> {
  const { trabajadores, consultas, programas } = ctx;
  const activo = await programas.findActivoDeEmpresa(admin.empresaId, 'trabajador');
  const porPagina = REGLAS_ADMIN.porPagina;
  const { filas, total } = await consultas.listar({
    empresaId: admin.empresaId,
    programaId: activo?.id ?? null,
    buscar: filtros.buscar,
    estado: filtros.estado,
    tipo: filtros.tipo,
    formatosPendientes: filtros.formatosPendientes,
    limite: porPagina,
    offset: (filtros.pagina - 1) * porPagina,
  });
  const sinFecha = await trabajadores.idsSinFechaExpedicion(
    admin.empresaId,
    filas.map((f) => f.trabajadorId),
  );
  return {
    filas: filas.map((f) => ({
      id: f.trabajadorId,
      cedula: f.cedula,
      nombre: f.nombre,
      cargo: f.cargo,
      tipo: f.tipo,
      estado: f.estado,
      actividadesCompletadas: f.actividadesCompletadas,
      actividadesTotal: f.actividadesTotal,
      porcentajeVideo: f.porcentajeVideo,
      videoCompletado: f.videoCompletado,
      intentosUsados: f.intentosUsados,
      mejorPuntaje: f.mejorPuntaje,
      totalPreguntas: f.totalPreguntas,
      peligros: f.peligros,
      certificadoCodigo: f.certificadoCodigo,
      certificadoFecha: f.certificadoFecha,
      certificadoRevocado: f.certificadoRevocado,
      sinFechaExpedicion: sinFecha.has(f.trabajadorId),
    })),
    total,
    pagina: filtros.pagina,
    porPagina,
  };
}

async function crear(ctx: ContextoAdmin, ...[admin, payload]: Parameters<AdminService['crear']>): ReturnType<AdminService['crear']> {
  const { trabajadores, auditar, exigirProgramaContratistas } = ctx;
  if (payload.tipo === 'Contratista') await exigirProgramaContratistas(admin);
  const creado = await trabajadores.crear(admin.empresaId, payload);
  if (creado === 'cedula_duplicada') return err(errores.cedulaDuplicada());
  await auditar(admin, {
    accion: 'crear_trabajador',
    entidad: 'trabajador',
    entidadId: creado.id,
    detalle: { cedula: enmascararCedula(creado.cedula) },
  });
  return ok(aBasico(creado));
}

async function editar(
  ctx: ContextoAdmin,
  ...[admin, trabajadorId, cambios]: Parameters<AdminService['editar']>
): ReturnType<AdminService['editar']> {
  const { trabajadores, auditar, exigirProgramaContratistas, trabajadorDe } = ctx;
  const anterior = await trabajadorDe(admin, trabajadorId);
  if (cambios.tipo === 'Contratista' && anterior.tipo !== 'Contratista') await exigirProgramaContratistas(admin);
  const actualizado = await trabajadores.actualizar(anterior.id, admin.empresaId, cambios);
  if (actualizado === 'cedula_duplicada') return err(errores.cedulaDuplicada());
  if (!actualizado) throw errores.trabajadorNoEncontrado();
  await auditar(admin, {
    accion: 'editar_trabajador',
    entidad: 'trabajador',
    entidadId: actualizado.id,
    detalle: {
      campos: Object.keys(cambios).join(','),
      cedulaAnterior: enmascararCedula(anterior.cedula),
      cedula: enmascararCedula(actualizado.cedula),
    },
  });
  return ok(aBasico(actualizado));
}

async function importar(ctx: ContextoAdmin, ...[admin, csv]: Parameters<AdminService['importar']>): ReturnType<AdminService['importar']> {
  const { trabajadores, programas, empresasContratistas, auditar } = ctx;
  const preparada = prepararImportacion(csv);
  if (!preparada.ok) return preparada;
  const preparacion = preparada.valor;
  // Sin programa de contratistas publicado, las filas Contratista no se importan (cada una con su error).
  const sinPrograma =
    preparacion.validas.some((f) => f.tipo === 'Contratista') && !(await programas.findActivoDeEmpresa(admin.empresaId, 'contratista'));
  const preparadas = sinPrograma ? preparacion.validas.filter((f) => f.tipo !== 'Contratista') : preparacion.validas;
  const erroresFila = sinPrograma
    ? [
        ...preparacion.errores,
        ...preparacion.validas
          .filter((f) => f.tipo === 'Contratista')
          .map((f) => ({ fila: f.linea, cedula: f.cedula, mensaje: errores.sinProgramaContratistas().message })),
      ].sort((a, b) => a.fila - b.fila)
    : preparacion.errores;
  // Empresas contratistas nuevas (por NIT; manda el nombre de la primera fila) y el id de cada una.
  const porNit = new Map<string, { readonly nombre: string; readonly nit: string }>();
  for (const f of preparadas)
    if (f.empresaContratista && !porNit.has(f.empresaContratista.nit)) porNit.set(f.empresaContratista.nit, f.empresaContratista);
  const ids = porNit.size > 0 ? await empresasContratistas.asegurar(admin.empresaId, [...porNit.values()]) : new Map<string, string>();
  const validas: FilaImportacion[] = preparadas.map(({ empresaContratista, linea: _linea, ...fila }) => {
    const id = empresaContratista && ids.get(empresaContratista.nit);
    return id ? { ...fila, empresaContratistaId: id } : fila;
  });
  const existentes = await trabajadores.listCedulas(admin.empresaId);
  if (validas.length > 0) await trabajadores.upsertMuchos(admin.empresaId, validas);
  const actualizados = validas.filter((v) => existentes.has(v.cedula)).length;
  const resultado = { creados: validas.length - actualizados, actualizados, errores: erroresFila };
  await auditar(admin, {
    accion: 'importar_trabajadores',
    entidad: 'trabajador',
    entidadId: null,
    detalle: { creados: resultado.creados, actualizados, errores: erroresFila.length },
  });
  return ok(resultado);
}

async function reiniciar(
  ctx: ContextoAdmin,
  ...[admin, trabajadorId]: Parameters<AdminService['reiniciar']>
): ReturnType<AdminService['reiniciar']> {
  const { progreso, evaluacion, programa, ahora, cursoPrincipal, auditar, trabajadorDe } = ctx;
  const trabajador = await trabajadorDe(admin, trabajadorId);
  const curso = await cursoPrincipal(admin.empresaId);
  if (!curso) throw errores.sinCurso();
  await progreso.reiniciar(trabajador.id, curso.id, ahora().toISOString());
  await evaluacion.archivarIntentos(trabajador.id, curso.id);
  // El video y la evaluación (y la asistencia que depende del video) vuelven a pendiente en el programa.
  await programa.sincronizar(personaDe(trabajador));
  await auditar(admin, { accion: 'reiniciar_trabajador', entidad: 'trabajador', entidadId: trabajador.id, detalle: { cursoId: curso.id } });
  return detalleTrabajador(ctx, admin, trabajador.id);
}

async function revocar(
  ctx: ContextoAdmin,
  ...[admin, codigo, motivo]: Parameters<AdminService['revocar']>
): ReturnType<AdminService['revocar']> {
  const { certificado, auditar } = ctx;
  const revocado = await certificado.revocar(admin.empresaId, codigo, motivo);
  await auditar(admin, {
    accion: 'revocar_certificado',
    entidad: 'certificado',
    // El id, no el código: la auditoría no guarda códigos de certificado.
    entidadId: revocado.id,
    detalle: { motivo, trabajadorId: revocado.trabajadorId },
  });
}

function pdf(ctx: ContextoAdmin, ...[admin, codigo]: Parameters<AdminService['pdf']>): ReturnType<AdminService['pdf']> {
  const { certificado } = ctx;
  return certificado.pdfDeEmpresa(admin.empresaId, codigo);
}

function qrAcceso(ctx: ContextoAdmin, ...[admin]: Parameters<AdminService['qrAcceso']>): ReturnType<AdminService['qrAcceso']> {
  const { urlAcceso } = ctx;
  return qrSvg(urlAcceso(admin), `Acceso a la capacitación de ${admin.empresaNombre}`);
}

export function createAdminService(deps: AdminServiceDeps): AdminService {
  const ctx = contextoAdmin(deps);
  return {
    me: (...args) => me(ctx, ...args),
    resumen: (...args) => resumen(ctx, ...args),
    listar: (...args) => listar(ctx, ...args),
    detalle: (...args) => detalleTrabajador(ctx, ...args),
    crear: (...args) => crear(ctx, ...args),
    editar: (...args) => editar(ctx, ...args),
    importar: (...args) => importar(ctx, ...args),
    reiniciar: (...args) => reiniciar(ctx, ...args),
    revocar: (...args) => revocar(ctx, ...args),
    pdf: (...args) => pdf(ctx, ...args),
    exportarCumplimiento: (...args) => exportarCumplimiento(ctx, ...args),
    exportarPeligros: (...args) => exportarPeligros(ctx, ...args),
    matrizSociodemografica: (...args) => matrizSociodemografica(ctx, ...args),
    consolidadoPeligros: (...args) => consolidadoPeligros(ctx, ...args),
    qrAcceso: (...args) => qrAcceso(ctx, ...args),
    enlaceFormato: (...args) => enlaceFormato(ctx, ...args),
    archivoFormato: (...args) => archivoFormato(ctx, ...args),
  };
}
