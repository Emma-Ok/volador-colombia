import type { ApiError } from '@volador/shared';
import type { Context } from 'hono';
import type { AppError } from '../dominio/errores.ts';
import type { Result } from '../dominio/resultado.ts';

/** Cuerpo y estado de un error esperado: `{ codigo, mensaje }` (la misma forma que arma `app.onError`). */
export function responderError(c: Context, error: AppError): Response {
  return c.json<ApiError>({ codigo: error.codigo, mensaje: error.message }, error.status);
}

/** `Result` de un caso de uso → su valor en JSON (200 o 201) o el error esperado, sin pasar por `throw`. */
export function responderResultado<T>(c: Context, resultado: Result<T>, status: 200 | 201 = 200): Response {
  return resultado.ok ? c.json(resultado.valor, status) : responderError(c, resultado.error);
}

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

/** CSP estricta de un soporte subido que no es PDF (imágenes): no ejecuta nada aunque el archivo traiga HTML. */
export const CSP_ARCHIVO_ESTRICTA = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox";
/**
 * CSP de un PDF subido: sin `sandbox` ni `default-src 'none'` (Chrome y Edge no abren su visor de PDF en un documento
 * en sandbox ni con `object-src 'none'`). Se envía explícita para que el proxy del frontend no le ponga la CSP del
 * sitio (`object-src 'none'`); el tipo real ya se verificó por firma de bytes al subirlo y `nosniff` impide
 * reinterpretarlo.
 */
export const CSP_ARCHIVO_PDF = "frame-ancestors 'self'";

/** Cabeceras de un soporte subido por un contratista (PDF/JPG/PNG): `nosniff` siempre; CSP según el tipo. */
export function cabecerasArchivoSubido(tipo: string, nombre: string, longitud: number, adjunto = false): Record<string, string> {
  return {
    'Content-Type': tipo,
    'Content-Disposition': `${adjunto ? 'attachment' : 'inline'}; filename="${nombre.replaceAll(/[^\w.-]+/g, '_')}"`,
    'Content-Length': String(longitud),
    'Cache-Control': 'private, no-store',
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': tipo === 'application/pdf' ? CSP_ARCHIVO_PDF : CSP_ARCHIVO_ESTRICTA,
  };
}
