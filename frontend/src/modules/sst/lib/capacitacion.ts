import type {
  ApiError,
  EstadoCurso,
  IntentoActivo,
  PeligroCatalogo,
  PreguntaPublica,
  RegistroPeligrosResultado,
  ProgresoVideo,
  ResultadoIntento,
  SesionTrabajador,
} from '@volador/shared';
import { CATEGORIAS_PELIGRO } from '@volador/shared/reglas';
import { capacitacionContent } from '@modules/sst/data/capacitacion.data';
import type { CapacitacionStepId, CapacitacionStepState } from '@modules/sst/domain/types';

const { routes } = capacitacionContent;

// ── Rutas ────────────────────────────────────────────────────────────────────────────────────────────────────

export function cursoHref(cursoId: string): string {
  return `${routes.cursoBase}/${encodeURIComponent(cursoId)}`;
}

export function evaluacionHref(cursoId: string): string {
  return `${cursoHref(cursoId)}/evaluacion`;
}

export function peligrosHref(cursoId: string): string {
  return `${cursoHref(cursoId)}/peligros`;
}

export function certificadoHref(cursoId: string): string {
  return `${cursoHref(cursoId)}/certificado`;
}

/**
 * Destino después de aprobar la evaluación: el paso 3 si el curso lo exige y falta, si no el certificado (o el
 * video, si todavía no hay certificado).
 */
export function despuesDeAprobarHref(estado: EstadoCurso, cursoId: string): string {
  if (estado.peligros === 'disponible') return peligrosHref(cursoId);
  return estado.certificadoCodigo ? certificadoHref(cursoId) : cursoHref(cursoId);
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

/**
 * `next` solo puede apuntar a una ruta interna de la capacitación (evita redirecciones abiertas a otro sitio:
 * `//evil.com`, `https://…`, `/\evil.com`).
 */
export function safeNextPath(raw: string | null | undefined): string | undefined {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return undefined;
  try {
    const base = 'https://interno.invalid';
    const url = new URL(raw, base);
    if (url.origin !== base) return undefined;
    const path = url.pathname;
    if (path !== routes.inicio && !path.startsWith(`${routes.cursoBase}/`)) return undefined;
    if (path === routes.ingresar) return undefined;
    return `${path}${url.search}`;
  } catch {
    return undefined;
  }
}

/** Código de empresa del QR (`?empresa=`), normalizado como lo guarda la base. */
export function normalizeCodigoEmpresa(raw: string | null | undefined): string {
  return (raw ?? '').trim().toUpperCase().slice(0, 40);
}

// ── Pasos ────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Estado visual de los 4 pasos a partir del estado que calcula el servidor (`GET /api/sst/cursos/:id/estado`).
 * `actual` marca el paso de la pantalla abierta. Identificación de peligros: si el curso no la exige
 * (`requiere_peligros = false`) se muestra "No aplica"; si la exige, es un paso más (bloqueado hasta aprobar).
 */
export function stepStates(
  estado: EstadoCurso,
  actual: CapacitacionStepId,
): Readonly<Record<CapacitacionStepId, CapacitacionStepState>> {
  const marcar = (id: CapacitacionStepId, base: CapacitacionStepState): CapacitacionStepState =>
    id === actual && base !== 'done' && base !== 'skipped' ? 'current' : base;
  const evaluacion: CapacitacionStepState =
    estado.evaluacion === 'aprobada' ? 'done' : estado.evaluacion === 'disponible' ? 'available' : 'locked';
  const peligros: CapacitacionStepState =
    estado.peligros === 'no_aplica'
      ? 'skipped'
      : estado.peligros === 'completada'
        ? 'done'
        : estado.peligros === 'disponible'
          ? 'available'
          : 'locked';
  return {
    video: marcar('video', estado.video === 'completado' ? 'done' : 'available'),
    evaluacion: marcar('evaluacion', evaluacion),
    peligros: marcar('peligros', peligros),
    certificado: marcar('certificado', estado.certificado === 'disponible' ? 'available' : 'locked'),
  };
}

/** Enlaces del stepper: solo se usan en los pasos `available` (o `done` que se puedan revisar). */
export function stepHrefs(cursoId: string): Readonly<Partial<Record<CapacitacionStepId, string>>> {
  return {
    video: cursoHref(cursoId),
    evaluacion: evaluacionHref(cursoId),
    peligros: peligrosHref(cursoId),
    certificado: certificadoHref(cursoId),
  };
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
    typeof value['nombre'] === 'string'
  );
}

const ESTADOS = {
  video: ['pendiente', 'completado'],
  evaluacion: ['bloqueada', 'disponible', 'aprobada', 'agotada'],
  peligros: ['no_aplica', 'bloqueada', 'disponible', 'completada'],
  certificado: ['bloqueado', 'disponible'],
} as const satisfies { readonly [K in keyof Omit<EstadoCurso, 'certificadoCodigo'>]: readonly EstadoCurso[K][] };

function isOneOf<T extends string>(value: unknown, options: readonly T[]): value is T {
  return typeof value === 'string' && (options as readonly string[]).includes(value);
}

export function isEstadoCurso(value: unknown): value is EstadoCurso {
  return (
    isRecord(value) &&
    isOneOf(value['video'], ESTADOS.video) &&
    isOneOf(value['evaluacion'], ESTADOS.evaluacion) &&
    isOneOf(value['peligros'], ESTADOS.peligros) &&
    isOneOf(value['certificado'], ESTADOS.certificado) &&
    (value['certificadoCodigo'] === null || typeof value['certificadoCodigo'] === 'string')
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
    typeof value['peligrosPendiente'] === 'boolean' &&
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

export function isApiError(value: unknown): value is ApiError {
  return (
    isRecord(value) &&
    isRecord(value['error']) &&
    typeof value['error']['code'] === 'string' &&
    typeof value['error']['message'] === 'string'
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
