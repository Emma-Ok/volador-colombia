import { CODIGO_CERTIFICADO_REGEX } from '@volador/shared';
import { ACCIONES_REQUISITO, REQUISITOS_CONTRATISTA } from '@volador/shared/reglas';
import type { Context } from 'hono';
import { z } from 'zod';
import { ErrorTipoNoSoportado, ErrorValidacion, errores, type AppError } from '../dominio/errores.ts';

/**
 * Validación con zod de todo lo que llega por la URL (parámetros de ruta y query) y del cuerpo JSON. Un parámetro
 * mal formado se trata como un recurso inexistente (404 sin consultar la base): no distingue "no existe" de "no
 * tiene la forma".
 */
export const IdSchema = z.uuid();
/** `VC-<año>-<8 caracteres>` o `IND-<consecutivo>` (ver certificadoService). Admite minúsculas (QR tecleados). */
export const CodigoCertificadoSchema = z.string().trim().toUpperCase().regex(CODIGO_CERTIFICADO_REGEX);
export const RequisitoSchema = z.enum(REQUISITOS_CONTRATISTA);
export const AccionRequisitoSchema = z.enum(ACCIONES_REQUISITO);
/** Enlace firmado de 60 s (`?t=`): más largo que esto no es uno nuestro. */
export const TokenEnlaceSchema = z.string().max(300);
/** Banderas de la query (`?vista=1`, `?descargar=1`): solo `1` las activa. */
const BanderaSchema = z.literal('1');

/** Parámetro de ruta validado con `schema`; si no cumple, el error del recurso (`noEncontrado`, 404). */
export function parametro<S extends z.ZodType>(schema: S, raw: string | undefined, noEncontrado: () => AppError): z.output<S> {
  const r = schema.safeParse(raw);
  if (!r.success) throw noEncontrado();
  return r.data;
}

/** Id (UUID) de la URL; si no lo es, el 404 del recurso. */
export function idDe(raw: string | undefined, noEncontrado: () => AppError): string {
  return parametro(IdSchema, raw, noEncontrado);
}

/** Código de certificado de la URL, normalizado; 404 sin consultar la base si no tiene la forma esperada. */
export function codigoCertificado(raw: string | undefined): string {
  return parametro(CodigoCertificadoSchema, raw, errores.certificadoNoEncontrado);
}

/** `true` si la query trae `nombre=1`. */
export function bandera(c: Context, nombre: string): boolean {
  return BanderaSchema.safeParse(c.req.query(nombre)).success;
}

/** Query completa validada con `schema` (400 `datos_invalidos` con el primer mensaje). */
export function leerQuery<S extends z.ZodType>(c: Context, schema: S): z.output<S> {
  const r = schema.safeParse(c.req.query());
  if (!r.success) throw new ErrorValidacion('datos_invalidos', r.error.issues[0]?.message ?? 'Filtros inválidos.');
  return r.data;
}

/** Token del enlace firmado (`?t=`); vacío si falta. Uno que no puede ser nuestro → 410 `enlace_vencido`. */
export function tokenEnlace(c: Context): string {
  return parametro(TokenEnlaceSchema, c.req.query('t') ?? '', errores.enlaceVencido);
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
