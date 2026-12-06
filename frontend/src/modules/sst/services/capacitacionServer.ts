import { z } from 'zod';
import {
  API_PUBLICO,
  API_SST,
  CertificadoPublicoSchema,
  CursoDetalleSchema,
  FormatoTrabajadorSchema,
  PeligroCatalogoSchema,
  ProgramaTrabajadorSchema,
  SesionTrabajadorSchema,
} from '@volador/shared';
import { getFromApi, getPublicFromApi } from '@core/api/apiBinding';

/**
 * Carga de datos del recorrido `/sst` en el servidor (páginas con `prerender = false`), siempre a través del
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

/** Programa del trabajador (secciones, actividades, estado de cada una y progreso). */
export const loadPrograma = (request: Request) => load(API_SST.programa, request, ProgramaTrabajadorSchema);

/** Detalle del curso de una actividad de video (crea su registro de progreso en cero: ancla del heartbeat). */
export const loadCurso = (request: Request, cursoId: string) =>
  load(API_SST.curso(cursoId), request, CursoDetalleSchema);

/** Catálogo GTC 45 activo (identificación de peligros), cargado con la página: la isla no espera otra petición. */
export const loadCatalogoPeligros = (request: Request) =>
  load(API_SST.peligrosCatalogo, request, z.array(PeligroCatalogoSchema));

/** Formato digital de la actividad (esquema, prellenado y respuesta enviada). */
export const loadFormato = (request: Request, actividadId: string) =>
  load(API_SST.formato(actividadId), request, FormatoTrabajadorSchema);

/** Verificación pública: no reenvía la cookie del visitante. */
export const loadCertificadoPublico = (request: Request, codigo: string) =>
  load(API_PUBLICO.certificado(codigo), request, CertificadoPublicoSchema, getPublicFromApi);

/** Las pantallas con sesión muestran datos personales: nunca en caché compartida. */
export const PRIVATE_NO_STORE = 'private, no-store';
