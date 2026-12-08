import type {
  AdminSesion,
  ContratistaDetalle,
  ConfigEvaluacion,
  EnlaceFormato,
  EnvioCertificado,
  EvaluacionContenido,
  PreguntaPayload,
  ResumenCambios,
  ActividadCambios,
  AgregarActividadPayload,
  Audiencia,
  FormatoAyudas,
  ProgramaContenido,
  SubidaVideo,
  VideoCambios,
  VideoManualPayload,
  VideosContenido,
  VistaPreviaEvaluacion,
  ImportacionResultado,
  RevocarPayload,
  TrabajadorBasico,
  TrabajadorCambios,
  TrabajadorPayload,
} from '@volador/shared';
import { API_ADMIN, type AccionRequisito, type Direccion } from '@volador/shared/reglas';
import {
  isAdminSesion,
  isApiError,
  isContratistaDetalle,
  isEnlaceFormato,
  isEnvioCertificado,
  isEvaluacionContenido,
  isImportacionResultado,
  isResumenCambios,
  isFormatoAyudas,
  isProgramaContenido,
  isSubidaVideo,
  isVideosContenido,
  isVistaPrevia,
  isObjetoConTrabajador,
  isSolicitudCodigo,
  isTrabajadorBasico,
} from '@modules/admin/lib/admin';

/**
 * Cliente de `/api/admin/*` para las islas del panel (mismo origen; la cookie httpOnly `sst_admin` viaja sola).
 * Todo POST/PATCH lleva JSON (defensa CSRF del backend), también las acciones sin datos (`{}`).
 */
export type AdminResult<T> =
  | { readonly ok: true; readonly data: T }
  /** `status: 0` = sin red. `message` viene del backend en español. */
  | { readonly ok: false; readonly status: number; readonly code: string; readonly message: string };

async function send<T>(url: string, init: RequestInit, isT: ((value: unknown) => value is T) | null): Promise<AdminResult<T>> {
  let response: Response;
  try {
    response = await fetch(url, { credentials: 'same-origin', ...init });
  } catch {
    return { ok: false, status: 0, code: 'sin_red', message: '' };
  }
  const body: unknown = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    return isApiError(body)
      ? { ok: false, status: response.status, code: body.error.code, message: body.error.message }
      : { ok: false, status: response.status, code: 'respuesta_invalida', message: '' };
  }
  if (isT === null) return { ok: true, data: undefined as T };
  return isT(body) ? { ok: true, data: body } : { ok: false, status: response.status, code: 'respuesta_invalida', message: '' };
}

function json(method: 'POST' | 'PATCH' | 'PUT', body: unknown): RequestInit {
  return { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
}

export function solicitarCodigo(email: string): Promise<AdminResult<{ readonly enviado: true }>> {
  return send(API_ADMIN.solicitarCodigo, json('POST', { email }), isSolicitudCodigo);
}

export function verificarCodigo(email: string, codigo: string): Promise<AdminResult<AdminSesion>> {
  return send(API_ADMIN.verificarCodigo, json('POST', { email, codigo }), isAdminSesion);
}

export function logoutAdmin(): Promise<AdminResult<void>> {
  return send<void>(API_ADMIN.logout, { method: 'POST' }, null);
}

export function crearTrabajador(payload: TrabajadorPayload): Promise<AdminResult<TrabajadorBasico>> {
  return send(API_ADMIN.trabajadores(), json('POST', payload), isTrabajadorBasico);
}

export function editarTrabajador(id: string, cambios: TrabajadorCambios): Promise<AdminResult<TrabajadorBasico>> {
  return send(API_ADMIN.trabajador(id), json('PATCH', cambios), isTrabajadorBasico);
}

export function importarCsv(csv: string): Promise<AdminResult<ImportacionResultado>> {
  return send(API_ADMIN.importar, json('POST', { csv }), isImportacionResultado);
}

export function reiniciarTrabajador(id: string): Promise<AdminResult<{ readonly trabajador: unknown }>> {
  return send(API_ADMIN.reiniciar(id), json('POST', {}), isObjetoConTrabajador);
}

export function revocarCertificado(codigo: string, payload: RevocarPayload): Promise<AdminResult<void>> {
  return send<void>(API_ADMIN.revocar(codigo), json('POST', payload), null);
}

/** Enlace firmado (60 s) al PDF de un formato enviado. La consulta queda en la auditoría. */
export function enlaceFormato(trabajadorId: string, formatoId: string): Promise<AdminResult<EnlaceFormato>> {
  return send(API_ADMIN.formatoEnlace(trabajadorId, formatoId), json('POST', {}), isEnlaceFormato);
}

// ── Contratistas (0014) ─────────────────────────────────────────────────────────────────────────────────────

/** Aprobar, rechazar (con motivo) o aceptar la novedad de un requisito. Devuelve el detalle actualizado. */
export function revisarRequisito(
  contratistaId: string,
  requisito: string,
  accion: AccionRequisito,
  motivo?: string,
): Promise<AdminResult<ContratistaDetalle>> {
  const body = accion === 'rechazar' ? { motivo: motivo ?? '' } : {};
  return send(API_ADMIN.contratistaRequisito(contratistaId, requisito, accion), json('POST', body), isContratistaDetalle);
}

/** Enlace firmado (60 s) a un archivo adjunto del contratista (queda en la auditoría). */
export function enlaceArchivoContratista(archivoId: string): Promise<AdminResult<EnlaceFormato>> {
  return send(API_ADMIN.contratistaArchivoEnlace(archivoId), json('POST', {}), isEnlaceFormato);
}

export function generarCertificadoIngreso(contratistaId: string, vigenciaMeses: number): Promise<AdminResult<ContratistaDetalle>> {
  return send(API_ADMIN.contratistaCertificado(contratistaId), json('POST', { vigenciaMeses }), isContratistaDetalle);
}

export function enviarCertificadoIngreso(contratistaId: string, correos: readonly string[]): Promise<AdminResult<EnvioCertificado>> {
  return send(API_ADMIN.contratistaCertificadoEnviar(contratistaId), json('POST', { correos }), isEnvioCertificado);
}

// ── Gestor de contenido: evaluaciones ───────────────────────────────────────────────────────────────────────

const borrar: RequestInit = { method: 'DELETE' };

export const contenidoApi = {
  crearBorrador: (cursoId: string): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionBorrador(cursoId), json('POST', {}), isEvaluacionContenido),
  configurar: (cursoId: string, config: ConfigEvaluacion): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionBorrador(cursoId), json('PATCH', config), isEvaluacionContenido),
  descartar: (cursoId: string): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionBorrador(cursoId), borrar, isEvaluacionContenido),
  agregarPregunta: (cursoId: string, pregunta: PreguntaPayload): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionPreguntas(cursoId), json('POST', pregunta), isEvaluacionContenido),
  editarPregunta: (cursoId: string, preguntaId: string, pregunta: PreguntaPayload): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionPregunta(cursoId, preguntaId), json('PATCH', pregunta), isEvaluacionContenido),
  quitarPregunta: (cursoId: string, preguntaId: string): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionPregunta(cursoId, preguntaId), borrar, isEvaluacionContenido),
  moverPregunta: (cursoId: string, preguntaId: string, direccion: Direccion): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionPreguntaMover(cursoId, preguntaId), json('POST', { direccion }), isEvaluacionContenido),
  vistaPrevia: (cursoId: string): Promise<AdminResult<VistaPreviaEvaluacion>> =>
    send(API_ADMIN.evaluacionVistaPrevia(cursoId), { method: 'GET' }, isVistaPrevia),
  resumen: (cursoId: string): Promise<AdminResult<ResumenCambios>> =>
    send(API_ADMIN.evaluacionResumen(cursoId), { method: 'GET' }, isResumenCambios),
  publicar: (cursoId: string): Promise<AdminResult<EvaluacionContenido>> =>
    send(API_ADMIN.evaluacionPublicar(cursoId), json('POST', {}), isEvaluacionContenido),
};

// ── Gestor de contenido: videos (Cloudflare Stream) ─────────────────────────────────────────────────────────

export const videosApi = {
  listar: (): Promise<AdminResult<VideosContenido>> => send(API_ADMIN.videos, { method: 'GET' }, isVideosContenido),
  crearSubida: (titulo: string): Promise<AdminResult<SubidaVideo>> => send(API_ADMIN.videoSubida, json('POST', { titulo }), isSubidaVideo),
  registrarManual: (payload: VideoManualPayload): Promise<AdminResult<VideosContenido>> =>
    send(API_ADMIN.videoManual, json('POST', payload), isVideosContenido),
  editar: (videoId: string, cambios: VideoCambios): Promise<AdminResult<VideosContenido>> =>
    send(API_ADMIN.video(videoId), json('PATCH', cambios), isVideosContenido),
  actualizar: (videoId: string): Promise<AdminResult<VideosContenido>> =>
    send(API_ADMIN.videoActualizar(videoId), json('POST', {}), isVideosContenido),
  asignar: (cursoId: string, videoId: string | null): Promise<AdminResult<VideosContenido>> =>
    send(API_ADMIN.moduloVideo(cursoId), json('PUT', { videoId }), isVideosContenido),
};

/**
 * Sube el archivo directo a Cloudflare Stream (URL de un solo uso; POST multipart con el campo `file`). Usa XHR
 * para informar el progreso. Sin credenciales: la URL ya autoriza la subida.
 */
export function subirAStream(uploadUrl: string, archivo: File, onProgreso: (porcentaje: number) => void): Promise<boolean> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgreso(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
    xhr.onerror = () => resolve(false);
    const datos = new FormData();
    datos.append('file', archivo);
    xhr.send(datos);
  });
}

// ── Gestor de contenido: programas ──────────────────────────────────────────────────────────────────────────

export const programasApi = {
  crearBorrador: (a: Audiencia): Promise<AdminResult<ProgramaContenido>> =>
    send(API_ADMIN.programaBorrador(a), json('POST', {}), isProgramaContenido),
  descartar: (a: Audiencia): Promise<AdminResult<ProgramaContenido>> => send(API_ADMIN.programaBorrador(a), borrar, isProgramaContenido),
  agregar: (a: Audiencia, payload: AgregarActividadPayload): Promise<AdminResult<ProgramaContenido>> =>
    send(API_ADMIN.programaActividades(a), json('POST', payload), isProgramaContenido),
  editar: (a: Audiencia, actividadId: string, cambios: ActividadCambios): Promise<AdminResult<ProgramaContenido>> =>
    send(API_ADMIN.programaActividad(a, actividadId), json('PATCH', cambios), isProgramaContenido),
  quitar: (a: Audiencia, actividadId: string): Promise<AdminResult<ProgramaContenido>> =>
    send(API_ADMIN.programaActividad(a, actividadId), borrar, isProgramaContenido),
  mover: (a: Audiencia, actividadId: string, direccion: 'subir' | 'bajar'): Promise<AdminResult<ProgramaContenido>> =>
    send(API_ADMIN.programaActividadMover(a, actividadId), json('POST', { direccion }), isProgramaContenido),
  resumen: (a: Audiencia): Promise<AdminResult<ResumenCambios>> => send(API_ADMIN.programaResumen(a), { method: 'GET' }, isResumenCambios),
  publicar: (a: Audiencia): Promise<AdminResult<ProgramaContenido>> =>
    send(API_ADMIN.programaPublicar(a), json('POST', {}), isProgramaContenido),
  ayudas: (
    formatoId: string,
    ayudas: readonly { readonly campoId: string; readonly ayuda: string }[],
  ): Promise<AdminResult<FormatoAyudas>> => send(API_ADMIN.formatoAyudas(formatoId), json('PATCH', { ayudas }), isFormatoAyudas),
};
