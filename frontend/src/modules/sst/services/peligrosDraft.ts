import { NIVELES_PELIGRO, type NivelPeligro } from '@volador/shared/reglas';

/**
 * Borrador de la identificación de peligros en `sessionStorage` (sobrevive a una recarga, no al cierre de la
 * pestaña). Clave por curso. Tolerante a SSR, modo privado y JSON corrupto: lo inválido se descarta.
 */
export interface PeligroDraftItem {
  readonly nivel: NivelPeligro | null;
  readonly descripcion: string;
  readonly control: string;
}

export interface PeligrosDraft {
  readonly area: string;
  readonly actividad: string;
  readonly observaciones: string;
  /** Peligros marcados, en el orden en que se marcaron. */
  readonly seleccion: readonly string[];
  readonly items: Readonly<Record<string, PeligroDraftItem>>;
  /** Parte en pantalla (0 = lugar … 3 = resumen). */
  readonly parte: number;
}

export const DRAFT_VACIO: PeligrosDraft = { area: '', actividad: '', observaciones: '', seleccion: [], items: {}, parte: 0 };

const PREFIJO = 'volador:sst:peligros:v1:';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const texto = (value: unknown): string => (typeof value === 'string' ? value : '');

function leerItem(value: unknown): PeligroDraftItem | null {
  if (typeof value !== 'object' || value === null) return null;
  const nivel: unknown = 'nivel' in value ? value.nivel : null;
  return {
    nivel: typeof nivel === 'string' && (NIVELES_PELIGRO as readonly string[]).includes(nivel) ? (nivel as NivelPeligro) : null,
    descripcion: texto('descripcion' in value ? value.descripcion : ''),
    control: texto('control' in value ? value.control : ''),
  };
}

/** Lee el borrador; `validos` = ids del catálogo actual (descarta peligros que ya no existen). */
export function loadPeligrosDraft(cursoId: string, validos: ReadonlySet<string>): PeligrosDraft | null {
  const raw = storage()?.getItem(PREFIJO + cursoId);
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const get = (key: string): unknown => (key in parsed ? (parsed as Record<string, unknown>)[key] : undefined);
    const seleccionRaw = get('seleccion');
    const itemsRaw = get('items');
    const seleccion = Array.isArray(seleccionRaw)
      ? [...new Set(seleccionRaw.filter((id): id is string => typeof id === 'string' && validos.has(id)))]
      : [];
    const items: Record<string, PeligroDraftItem> = {};
    for (const id of seleccion) {
      const item =
        typeof itemsRaw === 'object' && itemsRaw !== null ? leerItem((itemsRaw as Record<string, unknown>)[id]) : null;
      items[id] = item ?? { nivel: null, descripcion: '', control: '' };
    }
    const parte = get('parte');
    return {
      area: texto(get('area')),
      actividad: texto(get('actividad')),
      observaciones: texto(get('observaciones')),
      seleccion,
      items,
      parte: typeof parte === 'number' && Number.isInteger(parte) && parte >= 0 && parte <= 3 ? parte : 0,
    };
  } catch {
    return null;
  }
}

export function savePeligrosDraft(cursoId: string, draft: PeligrosDraft): void {
  try {
    storage()?.setItem(PREFIJO + cursoId, JSON.stringify(draft));
  } catch {
    // Cuota llena o modo privado: el borrador es una ayuda, no un requisito.
  }
}

export function clearPeligrosDraft(cursoId: string): void {
  try {
    storage()?.removeItem(PREFIJO + cursoId);
  } catch {
    // Sin storage disponible.
  }
}

/** Hay algo escrito o marcado (para avisar "Recuperamos lo que llevabas"). */
export function draftConDatos(draft: PeligrosDraft): boolean {
  return draft.area.trim() !== '' || draft.actividad.trim() !== '' || draft.seleccion.length > 0;
}
