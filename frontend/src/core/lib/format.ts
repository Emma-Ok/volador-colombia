/**
 * Peso legible de un archivo en unidades decimales (1 KB = 1000 B, como lo muestran el celular y macOS):
 * `44104` → `"44 KB"`, `1_250_000` → `"1,3 MB"` (coma decimal en es-CO).
 */
export function formatFileSize(bytes: number, locale = 'es-CO'): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '';
  if (bytes < 1000) return `${Math.round(bytes)} B`;
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`;
  const mb = bytes / 1_000_000;
  return `${mb.toLocaleString(locale, { maximumFractionDigits: mb < 10 ? 1 : 0 })} MB`;
}

/** Reloj de reproducción `mm:ss` (o `h:mm:ss` desde una hora): `83.6` → `"01:23"`. Valores no válidos → `"00:00"`. */
export function formatClock(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mmss = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return hours > 0 ? `${hours}:${mmss}` : mmss;
}
