import type { Context } from 'hono';
import type { z } from 'zod';
import { ErrorTipoNoSoportado, ErrorValidacion, errores } from '../dominio/errores.ts';

/** `VC-<año>-<8 de ABCDEFGHJKLMNPQRSTUVWXYZ23456789>` (ver certificadoService). Admite minúsculas (QR tecleados). */
const CODIGO_CERTIFICADO = /^VC-\d{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;

/** Código de certificado de la URL, normalizado; 404 sin consultar la base si no tiene la forma esperada. */
export function codigoCertificado(raw: string): string {
  const codigo = raw.trim().toUpperCase();
  if (!CODIGO_CERTIFICADO.test(codigo)) throw errores.certificadoNoEncontrado();
  return codigo;
}

/**
 * Lee y valida un cuerpo JSON. Exige `Content-Type: application/json` (un formulario de otro sitio no puede
 * enviarlo sin preflight CORS: defensa adicional contra CSRF además de SameSite=Lax).
 */
export async function leerJson<S extends z.ZodType>(c: Context, schema: S): Promise<z.output<S>> {
  const contentType = c.req.header('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('application/json')) {
    throw new ErrorTipoNoSoportado('tipo_no_soportado', 'La solicitud debe enviarse como JSON.');
  }
  let body: unknown;
  try {
    body = await c.req.json();
  } catch {
    throw new ErrorValidacion('json_invalido', 'La solicitud no es un JSON válido.');
  }
  const result = schema.safeParse(body);
  if (!result.success) {
    const mensaje = result.error.issues[0]?.message ?? 'Datos inválidos.';
    throw new ErrorValidacion('datos_invalidos', mensaje);
  }
  return result.data;
}
