import type { Context } from 'hono';

/**
 * IP del visitante para los límites de intentos: `CF-Connecting-IP` (Cloudflare la fija en el borde y el proxy
 * `/api` del frontend la reenvía). Sin ella (pruebas, `wrangler dev`), una clave común.
 */
export function origenDe(c: Context): string {
  return c.req.header('cf-connecting-ip')?.trim() || 'desconocida';
}

/** PDF como descarga o, con `vista`, `inline` para la vista previa (iframe). */
export function responderPdf(c: Context, pdf: { contenido: Uint8Array; nombreArchivo: string }, vista: boolean): Response {
  // Copia con `ArrayBuffer` propio (el tipo que acepta `c.body`).
  return c.body(new Uint8Array(pdf.contenido), 200, {
    'Content-Type': 'application/pdf',
    'Content-Disposition': `${vista ? 'inline' : 'attachment'}; filename="${pdf.nombreArchivo}"`,
    'Content-Length': String(pdf.contenido.byteLength),
    'X-Content-Type-Options': 'nosniff',
  });
}

/** Descarga de un archivo de texto (CSV con BOM, SVG). `nombreArchivo` es ASCII (lo arma el servidor). */
export function responderDescarga(c: Context, contenido: string, tipo: string, nombreArchivo: string, inline = false): Response {
  return c.body(contenido, 200, {
    'Content-Type': tipo,
    'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${nombreArchivo}"`,
    'X-Content-Type-Options': 'nosniff',
  });
}
