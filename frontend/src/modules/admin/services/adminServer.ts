import { z } from 'zod';
import {
  API_ADMIN,
  AdminSesionSchema,
  ConsolidadoPeligrosSchema,
  ContratistaDetalleSchema,
  ContratistasAdminSchema,
  EvaluacionContenidoSchema,
  EvaluacionesContenidoSchema,
  ProgramaContenidoSchema,
  ProgramasContenidoSchema,
  VideosContenidoSchema,
  ListaTrabajadoresSchema,
  ResumenAdminSchema,
  TrabajadorDetalleSchema,
  ListaNotificacionesSchema,
  ReglasNotificacionSchema,
  ConfiguracionEmpresaSchema,
  EmpresasOrigen,
  PlazosEmpresaSchema,
  PlazoCapacitacionEmpresa,
  PlazoPersona,
  ResumenPlazos,
  ConfiguracionReportesSchema,
  ConfigVacunas,
  ListaReportesSchema,
  ReporteDetalleSchema,
  type FiltrosContratistasQuery,
  type FiltrosNotificacionesQuery,
  type FiltrosReportesQuery,
} from '@volador/shared';
import { API_ASISTENCIA } from '@volador/shared/asistencia/reglas';
import { getFromApi, postJsonToApi } from '@core/api/apiBinding';
import type { FiltrosLista } from '@modules/admin/lib/admin';

/**
 * Carga de datos del panel en el servidor (páginas `/admin/**`, SSR) por el Service Binding, reenviando la
 * cookie `sst_admin`. Las respuestas se validan con los esquemas compartidos.
 */
export type AdminLoad<T> =
  | { readonly kind: 'ok'; readonly data: T }
  | { readonly kind: 'unauthenticated' }
  /** 403: autenticado sin permiso (p. ej. `solo_admin`: un trabajador con sesión del portal). */
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'unavailable' };

async function load<S extends z.ZodType>(path: string, request: Request, schema: S): Promise<AdminLoad<z.output<S>>> {
  let response: Response;
  try {
    response = await getFromApi(path, request);
  } catch (error) {
    console.error('[admin] el backend no respondió', error);
    return { kind: 'unavailable' };
  }
  if (response.status === 401) return { kind: 'unauthenticated' };
  if (response.status === 403) return { kind: 'forbidden' };
  if (response.status === 404) return { kind: 'not-found' };
  if (!response.ok) return { kind: 'unavailable' };
  const parsed = schema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) {
    console.error('[admin] respuesta inesperada del backend', path, parsed.error.issues[0]);
    return { kind: 'unavailable' };
  }
  return { kind: 'ok', data: parsed.data };
}

export const loadAdminSesion = (request: Request) => load(API_ADMIN.me, request, AdminSesionSchema);

export const loadResumen = (request: Request) => load(API_ADMIN.resumen, request, ResumenAdminSchema);

export const loadTrabajadores = (request: Request, filtros: FiltrosLista) =>
  load(
    API_ADMIN.trabajadores({
      buscar: filtros.buscar || undefined,
      estado: filtros.estado,
      tipo: filtros.tipo,
      formatosPendientes: filtros.formatosPendientes,
      situacion: filtros.situacion,
      induccion: filtros.induccion,
      incluirPrueba: filtros.incluirPrueba,
      pagina: filtros.pagina,
    }),
    request,
    ListaTrabajadoresSchema,
  );

export const loadTrabajador = (request: Request, id: string) => load(API_ADMIN.trabajador(id), request, TrabajadorDetalleSchema);

export const loadConsolidadoPeligros = (request: Request) => load(API_ADMIN.peligros, request, ConsolidadoPeligrosSchema);

export const loadContratistas = (request: Request, filtros: FiltrosContratistasQuery) =>
  load(API_ADMIN.contratistas(filtros), request, ContratistasAdminSchema);

export const loadContratista = (request: Request, id: string) => load(API_ADMIN.contratista(id), request, ContratistaDetalleSchema);

export const loadEvaluaciones = (request: Request) => load(API_ADMIN.evaluaciones, request, EvaluacionesContenidoSchema);

export const loadEvaluacion = (request: Request, cursoId: string) =>
  load(API_ADMIN.evaluacion(cursoId), request, EvaluacionContenidoSchema);

export const loadProgramas = (request: Request) => load(API_ADMIN.programas, request, ProgramasContenidoSchema);

export const loadPrograma = (request: Request, audiencia: string) => load(API_ADMIN.programa(audiencia), request, ProgramaContenidoSchema);

export const loadVideos = (request: Request) => load(API_ADMIN.videos, request, VideosContenidoSchema);

export type ConfirmacionEnlace =
  | { readonly kind: 'ok'; readonly setCookie: string }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'unavailable' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const AUTH_CODE = /^[A-Za-z0-9-]{8,128}$/;

/**
 * Canjea el enlace del correo (`?solicitud=<id>&code=<auth_code>`) en el backend. Sin `code` (Supabase redirige con
 * `?error=…` cuando el enlace venció o ya se usó) o con una forma inválida → `invalid` sin llamar a la API. El
 * código nunca se escribe en el log.
 */
export async function confirmarEnlace(request: Request, solicitud: string | null, code: string | null): Promise<ConfirmacionEnlace> {
  if (!solicitud || !code || !UUID.test(solicitud) || !AUTH_CODE.test(code)) return { kind: 'invalid' };
  let response: Response;
  try {
    response = await postJsonToApi(API_ADMIN.confirmarEnlace, { solicitud, code }, request);
  } catch {
    console.error('[admin] el backend no respondió al canjear el enlace');
    return { kind: 'unavailable' };
  }
  const setCookie = response.headers.get('set-cookie');
  if (response.ok && setCookie) return { kind: 'ok', setCookie };
  if (response.status === 429) return { kind: 'blocked' };
  if (response.status === 400 || response.status === 401) return { kind: 'invalid' };
  return { kind: 'unavailable' };
}

/** El panel muestra datos personales: nunca en caché compartida. */
export const ADMIN_NO_STORE = 'private, no-store';

// ── Notificaciones ───────────────────────────────────────────────────────────────────────────────────────────

export const loadNotificaciones = (request: Request, filtros: FiltrosNotificacionesQuery) =>
  load(API_ADMIN.notificaciones(filtros), request, ListaNotificacionesSchema);

/** Reglas por evento: solo rol sst (`forbidden` para consulta). */
export const loadReglasNotificacion = (request: Request) => load(API_ADMIN.notificacionesReglas, request, ReglasNotificacionSchema);

// ── Reportes de actos y condiciones inseguras ────────────────────────────────────────────────────────────────

export const loadReportes = (request: Request, filtros: FiltrosReportesQuery) =>
  load(API_ADMIN.reportes(filtros), request, ListaReportesSchema);

export const loadReporte = (request: Request, id: string) => load(API_ADMIN.reporte(id), request, ReporteDetalleSchema);

/** Categorías y canal (el rol consulta solo los ve). */
export const loadConfiguracionReportes = (request: Request) => load(API_ADMIN.reportesConfiguracion, request, ConfiguracionReportesSchema);

// ── Logo, firmas y cargos de los certificados ────────────────────────────────────────────────────────────────

/** Solo rol sst (`forbidden` para consulta). */
export const loadConfiguracionEmpresa = (request: Request) => load(API_ADMIN.empresa, request, ConfiguracionEmpresaSchema);
/** Catálogo de empresas de la gente: solo rol sst. */
export const loadEmpresasOrigen = (request: Request) => load(API_ASISTENCIA.empresas, request, EmpresasOrigen);

/** Recordatorios, vigencia y reinducción: solo rol sst (`forbidden` para consulta). */
export const loadPlazos = (request: Request) => load(API_ADMIN.plazos, request, PlazosEmpresaSchema);
export const loadConfigVacunas = (request: Request) => load(API_ADMIN.configVacunas, request, ConfigVacunas);
export const loadPlazoCapacitacion = (request: Request) => load(API_ADMIN.plazoCapacitacion, request, PlazoCapacitacionEmpresa);
export const loadResumenPlazos = (request: Request) => load(API_ADMIN.plazoCapacitacionResumen, request, ResumenPlazos);
export const loadPlazoPersona = (request: Request, id: string) => load(API_ADMIN.plazoPersona(id), request, PlazoPersona);
