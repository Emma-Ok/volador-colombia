import type {
  AdminSesion,
  ImportacionResultado,
  ListaTrabajadores,
  TrabajadorBasico,
  EnlaceFormato,
  ConceptoMedico,
  ContratistaDetalle,
  EnvioCertificado,
  EvaluacionContenido,
  ResumenCambios,
  FormatoAyudas,
  SituacionPersona,
  AsignacionMasiva,
  ProgramaContenido,
  SubidaVideo,
  VideosContenido,
  VistaPreviaEvaluacion,
} from '@volador/shared';
import { FILTROS_INDUCCION, type FiltroInduccion } from '@volador/shared/administrados/filtros';
import {
  ESTADOS_CONTRATISTA,
  FILTROS_ESTADO_TRABAJADOR,
  FILTROS_SITUACION,
  SITUACIONES_PERSONA,
  TIPOS_TRABAJADOR,
  type FiltroEstadoTrabajador,
  type FiltroSituacion,
  type FiltrosContratistasQuery,
  type TipoTrabajador,
} from '@volador/shared/reglas';
import { adminContent } from '@modules/admin/data/admin.data';

const { routes } = adminContent;

// ── Rutas ────────────────────────────────────────────────────────────────────────────────────────────────────

export function evaluacionHref(cursoId: string): string {
  return `${routes.evaluaciones}/${encodeURIComponent(cursoId)}`;
}

export function programaHref(audiencia: string): string {
  return `${routes.programas}/${encodeURIComponent(audiencia)}`;
}

export function contratistaHref(id: string): string {
  return `${routes.contratistas}/${encodeURIComponent(id)}`;
}

/** Filtros de `/admin/contratistas` desde la URL (valores inválidos se ignoran). */
export function filtrosContratistasDesdeUrl(url: URL): FiltrosContratistasQuery {
  const estado = url.searchParams.get('estado');
  const empresa = url.searchParams.get('empresa') ?? '';
  const q = (url.searchParams.get('q') ?? '').trim().slice(0, 80);
  return {
    empresa: /^[0-9a-f-]{36}$/i.test(empresa) ? empresa : undefined,
    estado: isOneOf(estado, ESTADOS_CONTRATISTA) ? estado : undefined,
    novedades: url.searchParams.get('novedades') === '1' ? '1' : undefined,
    q: q || undefined,
  };
}

/** Respuesta de las acciones del detalle (revisión y certificado): basta comprobar la forma básica. */
export function isContratistaDetalle(value: unknown): value is ContratistaDetalle {
  return isRecord(value) && typeof value['id'] === 'string' && Array.isArray(value['requisitos']) && Array.isArray(value['faltantes']);
}

export function isConceptoMedico(value: unknown): value is ConceptoMedico {
  return (
    isRecord(value) && typeof value['concepto'] === 'string' && typeof value['fechaExamen'] === 'string' && isRecord(value['autorizacion'])
  );
}

export function isEnvioCertificado(value: unknown): value is EnvioCertificado {
  return isRecord(value) && typeof value['enviados'] === 'number';
}

export function trabajadorHref(id: string): string {
  return `${routes.trabajadorBase}/${encodeURIComponent(id)}`;
}

export function ingresarAdminHref(next?: string): string {
  return next ? `${routes.ingresar}?next=${encodeURIComponent(next)}` : routes.ingresar;
}

/** `next` del login solo puede volver a una ruta del panel (evita redirecciones abiertas). */
export function safeAdminNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return routes.inicio;
  try {
    const base = 'https://interno.invalid';
    const url = new URL(raw, base);
    if (url.origin !== base) return routes.inicio;
    const path = url.pathname;
    if (path === routes.ingresar || path.startsWith(routes.confirmar) || (path !== routes.inicio && !path.startsWith(`${routes.inicio}/`)))
      return routes.inicio;
    return `${path}${url.search}`;
  } catch {
    return routes.inicio;
  }
}

export interface FiltrosLista {
  readonly buscar: string;
  readonly estado: FiltroEstadoTrabajador | undefined;
  readonly tipo: TipoTrabajador | undefined;
  readonly pagina: number;
  /** Solo quienes tienen algún formato digital sin enviar. */
  readonly formatosPendientes: boolean;
  /** Sin valor: personas activas que no son de prueba. */
  readonly situacion: FiltroSituacion | undefined;
  /** Estado de la inducción de trabajadores y contratistas. */
  readonly induccion: FiltroInduccion | undefined;
  /** «Incluir personas de prueba» (solo rol sst): suma a las demo a la lista, los filtros y el indicador de inducción. */
  readonly incluirPrueba: boolean;
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value);
}

/** Filtros de la lista desde la URL de `/admin` (valores inválidos se ignoran, como en el backend). */
export function filtrosDesdeUrl(url: URL): FiltrosLista {
  const pagina = Number.parseInt(url.searchParams.get('pagina') ?? '1', 10);
  const estado = url.searchParams.get('estado');
  const tipo = url.searchParams.get('tipo');
  const situacion = url.searchParams.get('situacion');
  const induccion = url.searchParams.get('induccion');
  return {
    buscar: (url.searchParams.get('buscar') ?? '').trim().slice(0, 100),
    estado: isOneOf(estado, FILTROS_ESTADO_TRABAJADOR) ? estado : undefined,
    tipo: isOneOf(tipo, TIPOS_TRABAJADOR) ? tipo : undefined,
    formatosPendientes: url.searchParams.get('formatosPendientes') === '1',
    situacion: isOneOf(situacion, FILTROS_SITUACION) ? situacion : undefined,
    induccion: isOneOf(induccion, FILTROS_INDUCCION) ? induccion : undefined,
    incluirPrueba: url.searchParams.get('incluirPrueba') === '1',
    pagina: Number.isInteger(pagina) && pagina >= 1 && pagina <= 10_000 ? pagina : 1,
  };
}

/** `true` si algo filtra la lista (la página no cuenta). */
export function hayFiltros({ buscar, estado, tipo, formatosPendientes, situacion, induccion, incluirPrueba }: FiltrosLista): boolean {
  return Boolean(buscar || estado || tipo || formatosPendientes || situacion || induccion || incluirPrueba);
}

/** URL de `/admin` con filtros (barra de filtros y paginación). */
export function listaHref(filtros: FiltrosLista, pagina: number): string {
  const query = new URLSearchParams();
  if (filtros.buscar) query.set('buscar', filtros.buscar);
  if (filtros.estado) query.set('estado', filtros.estado);
  if (filtros.tipo) query.set('tipo', filtros.tipo);
  if (filtros.formatosPendientes) query.set('formatosPendientes', '1');
  if (filtros.situacion) query.set('situacion', filtros.situacion);
  if (filtros.induccion) query.set('induccion', filtros.induccion);
  if (filtros.incluirPrueba) query.set('incluirPrueba', '1');
  if (pagina > 1) query.set('pagina', String(pagina));
  const qs = query.toString();
  return qs ? `${routes.inicio}?${qs}` : routes.inicio;
}

// ── Formato ──────────────────────────────────────────────────────────────────────────────────────────────────

export function formatTemplate(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replaceAll(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}

/** `aaaa-mm-dd` → `dd/mm/aaaa`. */
export function formatFecha(isoDate: string): string {
  const [anio, mes, dia] = isoDate.slice(0, 10).split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : isoDate;
}

const FECHA_HORA = new Intl.DateTimeFormat('es-CO', {
  timeZone: 'America/Bogota',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

/** Instante ISO → `dd/mm/aaaa, hh:mm` en hora de Bogotá. */
export function formatFechaHora(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : FECHA_HORA.format(date);
}

const FECHA_BOGOTA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Hoy en Bogotá, `aaaa-mm-dd`. */
export function hoyBogota(ahora: Date = new Date()): string {
  return FECHA_BOGOTA.format(ahora);
}

/** Instante ISO → `dd/mm/aaaa` (día de Bogotá). */
export function formatDiaBogota(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : formatFecha(FECHA_BOGOTA.format(date));
}

/** `true` si un día `aaaa-mm-dd` ya pasó en Bogotá (el último día de vigencia todavía vale). */
export function yaVencio(dia: string, ahora: Date = new Date()): boolean {
  return dia < FECHA_BOGOTA.format(ahora);
}

export function formatPercent(value: number): string {
  return value.toLocaleString('es-CO', { maximumFractionDigits: Number.isInteger(value) ? 0 : 1 });
}

/** Cédula: solo dígitos (quita puntos, espacios y guiones como hace el backend). */
export function normalizarCedula(raw: string): string {
  return raw.replaceAll(/[\s.\-]/g, '');
}

// ── Guards de respuestas (el navegador no carga zod) ─────────────────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isAdminSesion(value: unknown): value is AdminSesion {
  return (
    isRecord(value) &&
    typeof value['adminId'] === 'string' &&
    typeof value['email'] === 'string' &&
    typeof value['empresaId'] === 'string' &&
    typeof value['empresaNombre'] === 'string' &&
    typeof value['codigoEmpresa'] === 'string' &&
    (value['rol'] === 'sst' || value['rol'] === 'consulta') &&
    typeof value['urlAcceso'] === 'string'
  );
}

export function isEnlaceFormato(value: unknown): value is EnlaceFormato {
  return isRecord(value) && typeof value['url'] === 'string' && typeof value['expiraEnSegundos'] === 'number';
}

export function isSolicitudCodigo(value: unknown): value is { readonly enviado: true } {
  return isRecord(value) && value['enviado'] === true;
}

export function isTrabajadorBasico(value: unknown): value is TrabajadorBasico {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['cedula'] === 'string' &&
    typeof value['nombre'] === 'string' &&
    (value['cargo'] === null || typeof value['cargo'] === 'string') &&
    (value['tipo'] === null || isOneOf(value['tipo'], TIPOS_TRABAJADOR)) &&
    (value['fechaExpedicion'] === null || typeof value['fechaExpedicion'] === 'string')
  );
}

export function isSituacionPersona(value: unknown): value is SituacionPersona {
  return isRecord(value) && isOneOf(value['situacion'], SITUACIONES_PERSONA) && typeof value['esPrueba'] === 'boolean';
}

/** Lista de personas (forma mínima; el backend la arma con el esquema compartido). */
export function isListaTrabajadores(value: unknown): value is ListaTrabajadores {
  return (
    isRecord(value) &&
    ['total', 'pagina', 'porPagina'].every((k) => typeof value[k] === 'number') &&
    Array.isArray(value['filas']) &&
    value['filas'].every((f: unknown) => isRecord(f) && typeof f['id'] === 'string' && typeof f['nombre'] === 'string')
  );
}

export function isImportacionResultado(value: unknown): value is ImportacionResultado {
  return (
    isRecord(value) &&
    typeof value['creados'] === 'number' &&
    typeof value['actualizados'] === 'number' &&
    Array.isArray(value['errores']) &&
    value['errores'].every(
      (e: unknown) =>
        isRecord(e) &&
        typeof e['fila'] === 'number' &&
        typeof e['mensaje'] === 'string' &&
        (e['cedula'] === null || typeof e['cedula'] === 'string'),
    )
  );
}

/** Respuesta del reinicio: basta con que sea un objeto con `trabajador` (la página se recarga). */
export function isObjetoConTrabajador(value: unknown): value is { readonly trabajador: unknown } {
  return isRecord(value) && isRecord(value['trabajador']);
}

// ── Gestor de contenido ──────────────────────────────────────────────────────────────────────────────────────

const esArreglo = (v: unknown): v is readonly unknown[] => Array.isArray(v);

/** Detalle de la evaluación en el gestor (forma mínima; el backend lo valida con zod). */
export function isEvaluacionContenido(value: unknown): value is EvaluacionContenido {
  return (
    isRecord(value) &&
    isRecord(value['curso']) &&
    typeof value['curso']['id'] === 'string' &&
    esArreglo(value['versiones']) &&
    typeof value['editable'] === 'boolean' &&
    (value['publicada'] === null || isRecord(value['publicada'])) &&
    (value['borrador'] === null || isRecord(value['borrador']))
  );
}

export function isVistaPrevia(value: unknown): value is VistaPreviaEvaluacion {
  return isRecord(value) && esArreglo(value['preguntas']) && typeof value['preguntasPorIntento'] === 'number';
}

export function isResumenCambios(value: unknown): value is ResumenCambios {
  return (
    isRecord(value) &&
    typeof value['version'] === 'number' &&
    ['agregadas', 'quitadas', 'modificadas', 'configuracion', 'errores'].every((k) => esArreglo(value[k]))
  );
}

export function isVideosContenido(value: unknown): value is VideosContenido {
  return (
    isRecord(value) &&
    typeof value['streamConfigurado'] === 'boolean' &&
    esArreglo(value['videos']) &&
    esArreglo(value['modulos']) &&
    typeof value['editable'] === 'boolean'
  );
}

export function isSubidaVideo(value: unknown): value is SubidaVideo {
  return isRecord(value) && typeof value['uploadUrl'] === 'string' && isRecord(value['video']);
}

/** Duración en `m:ss` (o `h:mm:ss`). */
export function formatDuracion(segundos: number): string {
  const h = Math.floor(segundos / 3600);
  const m = Math.floor((segundos % 3600) / 60);
  const s = String(segundos % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

export function isProgramaContenido(value: unknown): value is ProgramaContenido {
  return (
    isRecord(value) &&
    typeof value['audiencia'] === 'string' &&
    esArreglo(value['versiones']) &&
    esArreglo(value['cursos']) &&
    esArreglo(value['formatos']) &&
    typeof value['editable'] === 'boolean'
  );
}

export function isFormatoAyudas(value: unknown): value is FormatoAyudas {
  return isRecord(value) && typeof value['formatoId'] === 'string' && esArreglo(value['campos']);
}

/**
 * A dónde lleva "Volver" desde una ficha: la lista de la que se vino, con sus filtros (`?estado=…`), si el referer es
 * del mismo origen y una de las listas permitidas; si no, `porDefecto`. Así el filtro no se pierde al volver.
 */
export function volverDesde(referer: string | null, origen: string, permitidas: readonly string[], porDefecto: string): string {
  if (!referer) return porDefecto;
  try {
    const url = new URL(referer);
    if (url.origin !== origen || !permitidas.includes(url.pathname)) return porDefecto;
    return `${url.pathname}${url.search}`;
  } catch {
    return porDefecto;
  }
}

/**
 * Evento del navegador tras registrar a alguien desde el modal "Nuevo trabajador" (isla `ListaAcciones`): la lista
 * (otra isla) lo escucha y se vuelve a pedir. El aviso es un toast de `ListaAcciones`.
 */
export const EVENTO_PERSONA_CREADA = 'volador:persona-creada';

export function isAsignacionMasiva(value: unknown): value is AsignacionMasiva {
  return isRecord(value) && typeof value['asignadas'] === 'number' && typeof value['programaId'] === 'string';
}
