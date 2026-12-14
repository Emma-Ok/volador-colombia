import { bytesSeguros } from '../lib/crypto.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** 32 símbolos sin ambiguos (sin 0/O/1/I). 256 es múltiplo de 32: cada byte da un símbolo sin sesgo. */
const ALFABETO_CODIGO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** `aaaa-mm-dd` del instante en Colombia (America/Bogota). */
/**
 * Intensidad horaria de la inducción SG-SST del trabajador. Queda en el snapshot al emitir (`intensidad_horas`):
 * los certificados anteriores no la llevan y su PDF no cambia.
 */
export const INTENSIDAD_HORAS_INDUCCION = 2;

export function fechaBogota(momento: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    momento,
  );
}

/** 'VC-' + año (Bogotá) + '-' + 8 caracteres aleatorios (Web Crypto). */
export function generarCodigoCertificado(momento: Date, bytesAleatorios: (n: number) => Uint8Array = bytesSeguros): string {
  const sufijo = Array.from(bytesAleatorios(8), (b) => ALFABETO_CODIGO[b % ALFABETO_CODIGO.length]).join('');
  return `VC-${fechaBogota(momento).slice(0, 4)}-${sufijo}`;
}

/** Solo los últimos 4 dígitos: "1020300777" → "****0777". */
export function enmascararCedula(cedula: string): string {
  return `****${cedula.slice(-4)}`;
}

/**
 * Último día de vigencia: la misma fecha `meses` después, menos un día (2026-12-06 + 12 → 2027-12-05). Si el mes
 * de destino es más corto, se toma su último día (2026-01-31 + 1 → 2026-02-27).
 */
export function venceTras(fechaIso: string, meses: number): string {
  const [anio, mes, dia] = fechaIso.split('-').map(Number) as [number, number, number];
  const ultimoDelMes = new Date(Date.UTC(anio, mes - 1 + meses + 1, 0)).getUTCDate();
  const destino = new Date(Date.UTC(anio, mes - 1 + meses, Math.min(dia, ultimoDelMes)));
  destino.setUTCDate(destino.getUTCDate() - 1);
  return destino.toISOString().slice(0, 10);
}

/** Días de `desde` a `hasta` (ambos `aaaa-mm-dd`); negativo si `hasta` ya pasó. */
export function diasEntre(desde: string, hasta: string): number {
  return Math.round((Date.parse(`${hasta}T00:00:00Z`) - Date.parse(`${desde}T00:00:00Z`)) / 86_400_000);
}

export function rutaPdf(empresaId: string, codigo: string): string {
  return `${empresaId}/${codigo}.pdf`;
}

export function urlVerificacion(publicSiteUrl: string, codigo: string): string {
  let base = publicSiteUrl;
  while (base.endsWith('/')) base = base.slice(0, -1);
  return `${base}/verificar/${encodeURIComponent(codigo)}`;
}
