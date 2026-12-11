import { z } from 'zod';
import {
  BandejaAvisosSchema,
  API_PUBLICO,
  API_REPORTES,
  API_SST,
  CanalPublicoSchema,
  CertificadoPublicoSchema,
  CursoDetalleSchema,
  DocumentosContratistaSchema,
  API_CONTRATISTAS,
  FormatoTrabajadorSchema,
  FormularioReporteSchema,
  MisReportesSchema,
  PeligroCatalogoSchema,
  ProgramaTrabajadorSchema,
  SesionTrabajadorSchema,
} from '@volador/shared';
import type { ApiRecorrido } from '@volador/shared/reglas';
import { getFromApi, getPublicFromApi } from '@core/api/apiBinding';

/**
 * Carga de datos del recorrido `/sst` en el servidor (páginas con `prerender = false`), siempre a través del
 * backend por el Service Binding. Las respuestas se validan con los esquemas compartidos.
 */
export type ApiLoad<T> =
  | { readonly kind: 'ok'; readonly data: T }
  | { readonly kind: 'unauthenticated' }
  | { readonly kind: 'not-found' }
  /** 403 `audiencia_no_permitida`: la sesión es de la otra audiencia (contratista en `/sst` o al revés). */
  | { readonly kind: 'otra-audiencia' }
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
  if (response.status === 403) {
    const cuerpo: unknown = await response.json().catch(() => null);
    const codigo = typeof cuerpo === 'object' && cuerpo !== null && 'codigo' in cuerpo ? cuerpo.codigo : null;
    if (codigo === 'audiencia_no_permitida') return { kind: 'otra-audiencia' };
    return { kind: 'unavailable' };
  }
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
export const loadPrograma = (request: Request, api: ApiRecorrido = API_SST) => load(api.programa, request, ProgramaTrabajadorSchema);

/** Detalle del curso de una actividad de video (crea su registro de progreso en cero: ancla del heartbeat). */
export const loadCurso = (request: Request, cursoId: string, api: ApiRecorrido = API_SST) =>
  load(api.curso(cursoId), request, CursoDetalleSchema);

/** Catálogo GTC 45 activo (identificación de peligros), cargado con la página: la isla no espera otra petición. */
export const loadCatalogoPeligros = (request: Request, api: ApiRecorrido = API_SST) =>
  load(api.peligrosCatalogo, request, z.array(PeligroCatalogoSchema));

/** Formato digital de la actividad (esquema, prellenado y respuesta enviada). */
export const loadFormato = (request: Request, actividadId: string, api: ApiRecorrido = API_SST) =>
  load(api.formato(actividadId), request, FormatoTrabajadorSchema);

/** Documentos y vacunas del contratista (actividades `documento`). */
export const loadDocumentos = (request: Request) => load(API_CONTRATISTAS.documentos, request, DocumentosContratistaSchema);

/** Avisos de la persona: recordatorios y vencimiento del certificado. */
export const loadAvisos = (request: Request, api: ApiRecorrido = API_SST) => load(api.avisos, request, BandejaAvisosSchema);

/** Verificación pública: no reenvía la cookie del visitante. */
export const loadCertificadoPublico = (request: Request, codigo: string) =>
  load(API_PUBLICO.certificado(codigo), request, CertificadoPublicoSchema, getPublicFromApi);

// ── Reportes de actos y condiciones inseguras (cualquier audiencia) ─────────────────────────────────────────

/** Canal vigente: el formulario del portal o la dirección externa que configuró el responsable SST. */
export const loadCanalReportes = (request: Request, empresa: string) => {
  const query = empresa ? `?empresa=${encodeURIComponent(empresa)}` : '';
  return load(`${API_REPORTES.canal}${query}`, request, CanalPublicoSchema);
};

/** Categorías activas y sede de la persona, para el formulario. */
export const loadFormularioReporte = (request: Request) => load(API_REPORTES.formulario, request, FormularioReporteSchema);

/** Los reportes que ha hecho la persona, con su estado. */
export const loadMisReportes = (request: Request) => load(API_REPORTES.mios, request, MisReportesSchema);

/** Las pantallas con sesión muestran datos personales: nunca en caché compartida. */
export const PRIVATE_NO_STORE = 'private, no-store';
