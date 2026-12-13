import type { PlazoPersona } from '@volador/shared';
import { ESTADOS_PLAZO } from '@volador/shared/reglas';
import type { PlazoTexts } from '@modules/sst/data/plazo.data';
import { formatTemplate } from '@modules/sst/services/progress';

/** Plazo de la capacitación en el navegador (sin zod): guarda, texto del banner y recordatorio diario. */

export function esPlazoPersona(v: unknown): v is PlazoPersona {
  if (typeof v !== 'object' || v === null) return false;
  const p = v as Record<string, unknown>;
  return ESTADOS_PLAZO.some((e) => e === p['estado']) && (p['fechaLimite'] === null || typeof p['fechaLimite'] === 'string');
}

/** Plazo que se avisa: por vencer o vencido, con fecha. */
export type PlazoAvisable = PlazoPersona & { readonly estado: 'por_vencer' | 'vencido'; readonly fechaLimite: string };

export function plazoAvisable(p: PlazoPersona | null): PlazoAvisable | null {
  if (!p || !p.fechaLimite || (p.estado !== 'por_vencer' && p.estado !== 'vencido')) return null;
  return p as PlazoAvisable;
}

/** `aaaa-mm-dd` → `DD/MM/AAAA`. */
export const fechaCorta = (iso: string) => iso.split('-').reverse().join('/');

export function textoBanner(p: PlazoAvisable, t: PlazoTexts): string {
  const fecha = fechaCorta(p.fechaLimite);
  if (p.estado === 'vencido') return formatTemplate(t.vencido, { fecha });
  const n = p.diasRestantes ?? 0;
  if (n <= 0) return formatTemplate(t.porVencer.hoy, { fecha });
  return formatTemplate(n === 1 ? t.porVencer.uno : t.porVencer.varios, { n, fecha });
}

/**
 * Recordatorio diario: `localStorage` guarda solo el día (Bogotá) en que se mostró, sin datos de la persona. Si el
 * almacenamiento no está disponible (modo privado), se muestra igual.
 */
export const CLAVE_RECORDATORIO = 'volador:plazo-recordado';
const DIA_BOGOTA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });
export const hoyBogota = (ahora = new Date()) => DIA_BOGOTA.format(ahora);

export function yaRecordadoHoy(almacen: Pick<Storage, 'getItem'> | null, hoy: string): boolean {
  try {
    return almacen?.getItem(CLAVE_RECORDATORIO) === hoy;
  } catch {
    return false;
  }
}

export function recordarHoy(almacen: Pick<Storage, 'setItem'> | null, hoy: string): void {
  try {
    almacen?.setItem(CLAVE_RECORDATORIO, hoy);
  } catch {
    // Sin almacenamiento: mañana se vuelve a mostrar; no es un error.
  }
}
