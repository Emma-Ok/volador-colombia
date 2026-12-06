import type { ApiError, ProgresoVideo, SesionTrabajador } from '@volador/shared';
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

/** Fase 1: solo existe el video. Al completarlo se habilita la evaluación; peligros y certificado siguen bloqueados. */
export function stepStates(videoCompletado: boolean): Readonly<Record<CapacitacionStepId, CapacitacionStepState>> {
  return {
    video: videoCompletado ? 'done' : 'current',
    evaluacion: videoCompletado ? 'available' : 'locked',
    peligros: 'locked',
    certificado: 'locked',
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
