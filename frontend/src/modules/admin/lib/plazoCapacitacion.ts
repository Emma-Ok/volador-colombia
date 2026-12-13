import type { AplicarPlazoResultado, PlazoCapacitacionEmpresa, PlazoPersona } from '@volador/shared';
import { ESTADOS_PLAZO, LIMITES_PLAZO_CAPACITACION } from '@volador/shared/reglas';
import type { PlazoCapacitacionTexts } from '@modules/admin/data/admin.plazoCapacitacion.data';
import { formatTemplate } from '@modules/admin/lib/admin';

/** Guardas y reglas del formulario del plazo (sin zod en el navegador; las mismas que `ConfigPlazoCapacitacion`). */

const esRegistro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const numeroONulo = (v: unknown) => v === null || typeof v === 'number';

export function esPlazoCapacitacionEmpresa(v: unknown): v is PlazoCapacitacionEmpresa {
  return (
    esRegistro(v) &&
    numeroONulo(v['diasParaCompletar']) &&
    typeof v['avisoDiasAntes'] === 'number' &&
    typeof v['pendientesSinFecha'] === 'number'
  );
}

export function esPlazoPersona(v: unknown): v is PlazoPersona {
  return esRegistro(v) && ESTADOS_PLAZO.some((e) => e === v['estado']) && numeroONulo(v['diasRestantes']);
}

export function esAplicarPlazoResultado(v: unknown): v is AplicarPlazoResultado {
  return esRegistro(v) && typeof v['personas'] === 'number' && typeof v['fechaLimite'] === 'string';
}

/** `aaaa-mm-dd` → `dd/mm/aaaa`. */
export const fechaCorta = (iso: string) => iso.split('-').reverse().join('/');

export interface BorradorPlazoCapacitacion {
  readonly dias: string;
  readonly aviso: string;
}

export const borradorPlazoCapacitacion = (p: Pick<PlazoCapacitacionEmpresa, 'diasParaCompletar' | 'avisoDiasAntes'>) => ({
  dias: p.diasParaCompletar === null ? '' : String(p.diasParaCompletar),
  aviso: String(p.avisoDiasAntes),
});

const numero = (texto: string) => (/^\d{1,3}$/.test(texto.trim()) ? Number(texto) : Number.NaN);

/** `null` en los días = sin plazo (campo vacío). */
export function configDe(b: BorradorPlazoCapacitacion) {
  return { diasParaCompletar: b.dias.trim() === '' ? null : numero(b.dias), avisoDiasAntes: numero(b.aviso) };
}

export function erroresPlazoCapacitacion(
  b: BorradorPlazoCapacitacion,
  texts: Pick<PlazoCapacitacionTexts['config'], 'fueraDeRango' | 'avisoMayor'>,
): { dias?: string; aviso?: string } {
  const { diasParaCompletar: dias, avisoDiasAntes: aviso } = configDe(b);
  const { diasParaCompletar: limDias, avisoDiasAntes: limAviso } = LIMITES_PLAZO_CAPACITACION;
  const errores: { dias?: string; aviso?: string } = {};
  if (dias !== null && !(dias >= limDias.min && dias <= limDias.max)) errores.dias = formatTemplate(texts.fueraDeRango, limDias);
  if (!(aviso >= limAviso.min && aviso <= limAviso.max)) errores.aviso = formatTemplate(texts.fueraDeRango, limAviso);
  else if (dias !== null && !errores.dias && aviso >= dias) errores.aviso = texts.avisoMayor;
  return errores;
}

/** "Faltan 3 días", "Hoy es el último día", "Venció hace 2 días"… */
export function textoDias(diasRestantes: number, t: PlazoCapacitacionTexts['ficha']): string {
  if (diasRestantes === 0) return t.hoy;
  if (diasRestantes === 1) return t.faltaUno;
  if (diasRestantes > 1) return formatTemplate(t.faltan, { n: diasRestantes });
  return diasRestantes === -1 ? t.vencidoAyer : formatTemplate(t.vencidoHace, { n: -diasRestantes });
}
