/** Escapa texto para insertarlo en el HTML del correo. */
export function escaparHtml(valor: string): string {
  return valor.replaceAll(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}
