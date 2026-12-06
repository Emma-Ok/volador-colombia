import { z } from 'zod';
import {
  API_PUBLICO,
  API_SST,
  CertificadoPublicoSchema,
  CursoDetalleSchema,
  CursoResumenSchema,
  EstadoCursoSchema,
  PeligroCatalogoSchema,
  SesionTrabajadorSchema,
} from '@volador/shared';
import { getFromApi, getPublicFromApi } from '@core/api/apiBinding';

/**
 * Carga de datos de la capacitación en el servidor (páginas con `prerender = false`), siempre a través del
 * backend por el Service Binding. Las respuestas se validan con los esquemas compartidos.
 */
export type ApiLoad<T> =
  | { readonly kind: 'ok'; readonly data: T }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'unavailable' };

async function load<S extends z.ZodType>(
  path: string,
  request: Request,
  schema: S,
  fetcher: (path: string, from: Request) => Promise<Response> = getFromApi,
): Promise<ApiLoad<z.output<S>>> {
  let response: Response;
  try {
    response = await fetcher(path, request);
  } catch (error) {
    console.error('[capacitacion] el backend no respondió', error);
    return { kind: 'unavailable' };
  }
  if (response.status === 401) return { kind: 'unauthenticated' };
  if (response.status === 404) return { kind: 'not-found' };
  if (!response.ok) return { kind: 'unavailable' };
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    console.error('[capacitacion] respuesta inesperada del backend', path, parsed.error.issues[0]);
    return { kind: 'unavailable' };
  }
  return { kind: 'ok', data: parsed.data };
}

export const loadSesion = (request: Request) => load(API_SST.me, request, SesionTrabajadorSchema);

export const loadCursos = (request: Request) => load(API_SST.cursos, request, z.array(CursoResumenSchema));

export const loadCurso = (request: Request, cursoId: string) =>
  load(API_SST.curso(cursoId), request, CursoDetalleSchema);

export const loadEstado = (request: Request, cursoId: string) =>
  load(API_SST.estado(cursoId), request, EstadoCursoSchema);

/** Catálogo GTC 45 activo (paso 3), cargado con la página: la isla no espera otra petición. */
export const loadCatalogoPeligros = (request: Request) =>
  load(API_SST.peligrosCatalogo, request, z.array(PeligroCatalogoSchema));

/** Verificación pública: no reenvía la cookie del visitante. */
export const loadCertificadoPublico = (request: Request, codigo: string) =>
  load(API_PUBLICO.certificado(codigo), request, CertificadoPublicoSchema, getPublicFromApi);

/** Las pantallas con sesión muestran datos personales: nunca en caché compartida. */
export const PRIVATE_NO_STORE = 'private, no-store';
