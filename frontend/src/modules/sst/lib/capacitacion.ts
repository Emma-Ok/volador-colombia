import { sinBarraFinal } from '@volador/shared/utilidades';
import type {
  DocumentosContratista,
  IntentoActivo,
  PeligroCatalogo,
  PreguntaPublica,
  ProgramaTrabajador,
  RegistroPeligrosResultado,
  ProgresoVideo,
  ResultadoEnvioFormato,
  ResultadoIntento,
  SesionTrabajador,
} from '@volador/shared';
import {
  AUDIENCIAS,
  CATEGORIAS_PELIGRO,
  ESTADOS_ACTIVIDAD,
  ESTADOS_REQUISITO,
  REQUISITOS_CONTRATISTA,
  RUTA_INDUCCION,
  TIPOS_ACTIVIDAD,
  type Audiencia,
} from '@volador/shared/reglas';
import { RUTAS_REPORTE } from '@volador/shared/reportes-reglas';
import { capacitacionContent } from '@modules/sst/data/capacitacion.data';

const { routes } = capacitacionContent;

// ── Rutas ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Detalle de una actividad del programa. */
/** Rutas del recorrido de una audiencia (por defecto, el de los trabajadores en `/sst`). */
interface RutasBase {
  readonly actividadBase: string;
  readonly certificado: string;
}
const RUTAS_SST: RutasBase = routes;

export function actividadHref(actividadId: string, rutas: RutasBase = RUTAS_SST): string {
  return `${rutas.actividadBase}/${encodeURIComponent(actividadId)}`;
}

/** Entrada final del recorrido (vista y descarga del certificado). */
export function certificadoHref(rutas: RutasBase = RUTAS_SST): string {
  return rutas.certificado;
}

/** Entrada del recorrido de la otra audiencia (una sesión de contratista que abre `/sst`, o al revés). */
export function inicioDeOtraAudiencia(audiencia: Audiencia): string {
  return audiencia === 'trabajador' ? routes.contratistas.inicio : routes.inicio;
}

/** Aviso de `AvisoOtraAudiencia`: textos ya resueltos y a dónde lleva cada botón. */
export interface AvisoAudiencia {
  readonly metaTitle: string;
  readonly title: string;
  readonly message: string;
  readonly volver: string;
  readonly volverHref: string;
  readonly cambiarCuenta: string;
  readonly saliendo: string;
  readonly ingresarHref: string;
}

/**
 * Aviso para quien tiene sesión y abre una sección de la otra audiencia. `seccion` es la audiencia de la página y
 * `pagina` su ruta: si ingresa con otra cuenta, vuelve ahí.
 */
export function avisoOtraAudiencia(seccion: Audiencia, pagina: string): AvisoAudiencia {
  const { volver, cambiarCuenta, saliendo } = capacitacionContent.otraAudiencia;
  return {
    ...capacitacionContent.otraAudiencia[seccion],
    volver,
    cambiarCuenta,
    saliendo,
    volverHref: inicioDeOtraAudiencia(seccion),
    ingresarHref: ingresarHref({ next: sinBarraFinal(pagina) }),
  };
}

/** Verificación pública del certificado (misma ruta que codifica el QR del PDF). */
export function verificarHref(codigo: string): string {
  return `${routes.verificarBase}/${encodeURIComponent(codigo)}`;
}

/** Página de ingreso, conservando a dónde volver y el código de empresa (QR). */
export function ingresarHref(params: { readonly next?: string | undefined; readonly empresa?: string | undefined } = {}): string {
  const query = new URLSearchParams();
  if (params.empresa) query.set('empresa', params.empresa);
  if (params.next) query.set('next', params.next);
  const qs = query.toString();
  return qs ? `${routes.ingresar}?${qs}` : routes.ingresar;
}

/** Pantallas con sesión comunes a las dos audiencias (trabajadores y contratistas). */
/** Rutas que no son de un recorrido en particular: el formulario de reportes y la inducción general (`/induccion` redirige a la suya). */
const RUTAS_COMUNES: ReadonlySet<string> = new Set([RUTAS_REPORTE.nuevo, '/induccion', ...Object.values(RUTA_INDUCCION)]);

/**
 * `next` solo puede apuntar a una ruta interna del recorrido (`/sst`, `/sst/actividad/…`, `/sst/certificado`, `/sst/avisos`, y
 * las de contratistas) o al formulario de reportes: evita redirecciones abiertas a otro sitio (`//evil.com`, `https://…`, `/\evil.com`).
 */
export function safeNextPath(raw: string | null | undefined): string | undefined {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return undefined;
  try {
    const base = 'https://interno.invalid';
    const url = new URL(raw, base);
    if (url.origin !== base) return undefined;
    const path = url.pathname;
    const delRecorrido = [routes, routes.contratistas].some(
      (r) => path === r.inicio || path === r.certificado || path === r.avisos || path.startsWith(`${r.actividadBase}/`),
    );
    if (!delRecorrido && !RUTAS_COMUNES.has(path)) return undefined;
    return `${path}${url.search}`;
  } catch {
    return undefined;
  }
}

/** Código de empresa del QR (`?empresa=`), normalizado como lo guarda la base. */
export function normalizeCodigoEmpresa(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase().slice(0, 40);
}

/**
 * Destino 301 de una ruta de la capacitación por curso (F1–F3, `/sst/capacitacion/**`): ingresar → `/sst/ingresar`,
 * certificado → `/sst/certificado` y el resto → `/sst` (que lleva a la siguiente actividad). Conserva la query
 * (`?empresa=` de los QR impresos).
 */
export function legacyRedirect(url: URL): string {
  const rest = sinBarraFinal(url.pathname.slice(routes.legacyBase.length));
  return `${destinoLegacy(rest)}${url.search}`;
}

function destinoLegacy(rest: string): string {
  if (rest === '/ingresar') return routes.ingresar;
  return /^\/[^/]+\/certificado$/.test(rest) ? routes.certificado : routes.inicio;
}

// ── Guards de respuestas de la API (el navegador no carga zod) ───────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function isProgresoVideo(value: unknown): value is ProgresoVideo {
  return (
    isRecord(value) &&
    typeof value['cursoId'] === 'string' &&
    typeof value['segundosVistos'] === 'number' &&
    typeof value['maxPosicion'] === 'number' &&
    typeof value['porcentaje'] === 'number' &&
    typeof value['completado'] === 'boolean'
  );
}

export function isSesionTrabajador(value: unknown): value is SesionTrabajador {
  return (
    isRecord(value) &&
    typeof value['trabajadorId'] === 'string' &&
    typeof value['empresaId'] === 'string' &&
    typeof value['nombre'] === 'string' &&
    isOneOf(value['audiencia'], AUDIENCIAS)
  );
}

/**
 * A dónde ir después del login: el destino pedido si es del recorrido de su audiencia o común a las dos (el
 * formulario de reportes); si no (un contratista con `?next=/sst/...` o al revés), la entrada de su recorrido.
 */
export function destinoTrasLogin(destino: string, audiencia: Audiencia): string {
  // La inducción general: cada persona vuelve a la de su recorrido (la ajena le daría el aviso de otra audiencia).
  const ruta = destino.split('?')[0] ?? '';
  if (ruta === '/induccion' || Object.values(RUTA_INDUCCION).includes(ruta)) {
    return `${RUTA_INDUCCION[audiencia === 'contratista' ? 'contratista' : 'trabajador']}${destino.slice(ruta.length)}`;
  }
  if (RUTAS_COMUNES.has(destino.split('?')[0] ?? '')) return destino;
  const propio = audiencia === 'contratista' ? routes.contratistas.inicio : routes.inicio;
  const ajeno = audiencia === 'contratista' ? routes.inicio : routes.contratistas.inicio;
  const esAjeno = destino === ajeno || destino.startsWith(`${ajeno}/`) || destino.startsWith(`${ajeno}?`);
  return esAjeno ? propio : destino;
}

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value);
}

/** `DocumentosContratista` (0013): requisitos con estado y archivos. */
export function isDocumentosContratista(value: unknown): value is DocumentosContratista {
  return (
    isRecord(value) &&
    Array.isArray(value['requisitos']) &&
    value['requisitos'].every(
      (r) =>
        isRecord(r) &&
        isOneOf(r['requisito'], REQUISITOS_CONTRATISTA) &&
        isOneOf(r['estado'], ESTADOS_REQUISITO) &&
        Array.isArray(r['archivos']),
    )
  );
}

function isActividad(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['titulo'] === 'string' &&
    isOneOf(value['tipo'], TIPOS_ACTIVIDAD) &&
    typeof value['obligatoria'] === 'boolean'
  );
}

/** Forma mínima de `GET /api/sst/programa` (el servidor ya la valida con zod al responder). */
export function isProgramaTrabajador(value: unknown): value is ProgramaTrabajador {
  if (!isRecord(value) || !isRecord(value['programa']) || !isRecord(value['progreso'])) return false;
  const secciones = value['programa']['secciones'];
  const estados = value['estados'];
  const progreso = value['progreso'];
  return (
    Array.isArray(secciones) &&
    secciones.every((s: unknown) => isRecord(s) && Array.isArray(s['actividades']) && s['actividades'].every(isActividad)) &&
    Array.isArray(estados) &&
    estados.every(
      (e: unknown) =>
        isRecord(e) &&
        typeof e['actividadId'] === 'string' &&
        isOneOf(e['estado'], ESTADOS_ACTIVIDAD) &&
        typeof e['bloqueada'] === 'boolean',
    ) &&
    typeof progreso['completadas'] === 'number' &&
    typeof progreso['total'] === 'number' &&
    typeof progreso['porcentaje'] === 'number' &&
    isRecord(progreso['certificado'])
  );
}

function isPreguntaPublica(value: unknown): value is PreguntaPublica {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['enunciado'] === 'string' &&
    Array.isArray(value['opciones']) &&
    value['opciones'].every((o: unknown) => isRecord(o) && typeof o['id'] === 'string' && typeof o['texto'] === 'string')
  );
}

export function isIntentoActivo(value: unknown): value is IntentoActivo {
  return (
    isRecord(value) &&
    typeof value['intentoId'] === 'string' &&
    typeof value['intentoNumero'] === 'number' &&
    typeof value['maxIntentos'] === 'number' &&
    Array.isArray(value['preguntas']) &&
    value['preguntas'].length > 0 &&
    value['preguntas'].every(isPreguntaPublica)
  );
}

export function isResultadoIntento(value: unknown): value is ResultadoIntento {
  return (
    isRecord(value) &&
    typeof value['aprobado'] === 'boolean' &&
    typeof value['puntaje'] === 'number' &&
    typeof value['total'] === 'number' &&
    typeof value['notaMinima'] === 'number' &&
    typeof value['intentosRestantes'] === 'number' &&
    (value['certificadoCodigo'] === null || typeof value['certificadoCodigo'] === 'string') &&
    typeof value['debeReverVideo'] === 'boolean'
  );
}

export function isPeligroCatalogo(value: unknown): value is PeligroCatalogo {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['nombre'] === 'string' &&
    isOneOf(value['categoria'], CATEGORIAS_PELIGRO)
  );
}

export function isCatalogoPeligros(value: unknown): value is readonly PeligroCatalogo[] {
  return Array.isArray(value) && value.every(isPeligroCatalogo);
}

export function isRegistroPeligrosResultado(value: unknown): value is RegistroPeligrosResultado {
  return (
    isRecord(value) &&
    isRecord(value['identificacion']) &&
    Array.isArray(value['identificacion']['items']) &&
    (value['certificadoCodigo'] === null || typeof value['certificadoCodigo'] === 'string')
  );
}

export function isResultadoEnvioFormato(value: unknown): value is ResultadoEnvioFormato {
  return (
    isRecord(value) &&
    typeof value['enviadoAt'] === 'string' &&
    typeof value['hash'] === 'string' &&
    (value['certificadoCodigo'] === null || typeof value['certificadoCodigo'] === 'string')
  );
}

/** Porcentaje para mostrar: entero si lo es, si no un decimal (es-CO). */
export function formatPercent(value: number): string {
  return value.toLocaleString('es-CO', { maximumFractionDigits: Number.isInteger(value) ? 0 : 1 });
}

/** `aaaa-mm-dd` → `dd/mm/aaaa` (formato del certificado). */
export function formatFecha(isoDate: string): string {
  const [anio, mes, dia] = isoDate.split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : isoDate;
}
