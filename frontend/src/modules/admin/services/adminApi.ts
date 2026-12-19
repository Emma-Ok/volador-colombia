import type {
  AdminSesion,
  ConceptoMedico,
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
  AsignacionMasiva,
  ProgramaContenido,
  SubidaVideo,
  VideoCambios,
  VideoManualPayload,
  VideosContenido,
  VistaPreviaEvaluacion,
  ImportacionResultado,
  ListaTrabajadores,
  RespuestasPersona,
  RevocarPayload,
  SituacionPersona,
  TrabajadorBasico,
  TrabajadorCambios,
  TrabajadorPayload,
  RevisarDosis,
} from '@volador/shared';
import { API_ADMIN, type AccionRequisito, type Direccion } from '@volador/shared/reglas';
import { json, obtener, pedir, type ApiResult } from '@core/api/cliente';
import {
  isAdminSesion,
  isConceptoMedico,
  isContratistaDetalle,
  isEnlaceFormato,
  isEnvioCertificado,
  isEvaluacionContenido,
  isImportacionResultado,
  isListaTrabajadores,
  isResumenCambios,
  isFormatoAyudas,
  isAsignacionMasiva,
  isProgramaContenido,
  isSubidaVideo,
  isVideosContenido,
  isVistaPrevia,
  isObjetoConTrabajador,
  isSituacionPersona,
  isSolicitudCodigo,
  isTrabajadorBasico,
  type FiltrosLista,
} from '@modules/admin/lib/admin';
import { isRespuestasPersona } from '@modules/admin/lib/respuestas';
import { API_RESPUESTAS_EVALUACION } from '@volador/shared/evaluaciones/rutas';

/**
 * Cliente de `/api/admin/*` para las islas del panel, sobre el cliente común (`@core/api/cliente`; la cookie httpOnly
 * `sst_admin` viaja sola). Todo POST/PATCH lleva JSON (defensa CSRF del backend), también las acciones sin datos (`{}`).
 */
export type AdminResult<T> = ApiResult<T>;

export function solicitarCodigo(email: string): Promise<AdminResult<{ readonly enviado: true }>> {
  return pedir(API_ADMIN.solicitarCodigo, json('POST', { email }), isSolicitudCodigo);
}

export function verificarCodigo(email: string, codigo: string): Promise<AdminResult<AdminSesion>> {
  return pedir(API_ADMIN.verificarCodigo, json('POST', { email, codigo }), isAdminSesion);
}

export function logoutAdmin(): Promise<AdminResult<void>> {
  return pedir<void>(API_ADMIN.logout, { method: 'POST' }, null);
}

/** Lista de personas con los filtros de la barra (`signal`: un filtro nuevo cancela el pedido anterior). */
export function listarPersonas(filtros: FiltrosLista, signal: AbortSignal): Promise<AdminResult<ListaTrabajadores>> {
  return obtener(API_ADMIN.trabajadores(filtros), isListaTrabajadores, { signal });
}

export function crearTrabajador(payload: TrabajadorPayload): Promise<AdminResult<TrabajadorBasico>> {
  return pedir(API_ADMIN.trabajadores(), json('POST', payload), isTrabajadorBasico);
}

export function editarTrabajador(id: string, cambios: TrabajadorCambios): Promise<AdminResult<TrabajadorBasico>> {
  return pedir(API_ADMIN.trabajador(id), json('PATCH', cambios), isTrabajadorBasico);
}

export function importarCsv(csv: string): Promise<AdminResult<ImportacionResultado>> {
  return pedir(API_ADMIN.importar, json('POST', { csv }), isImportacionResultado);
}

export function reiniciarTrabajador(id: string): Promise<AdminResult<{ readonly trabajador: unknown }>> {
  return pedir(API_ADMIN.reiniciar(id), json('POST', {}), isObjetoConTrabajador);
}

// Situación de la persona (trabajador o contratista; solo rol sst).
export function retirarPersona(id: string, motivo: string): Promise<AdminResult<SituacionPersona>> {
  return pedir(API_ADMIN.retirar(id), json('POST', { motivo }), isSituacionPersona);
}

export function reactivarPersona(id: string): Promise<AdminResult<SituacionPersona>> {
  return pedir(API_ADMIN.reactivar(id), json('POST', {}), isSituacionPersona);
}

export function marcarPrueba(id: string, esPrueba: boolean): Promise<AdminResult<SituacionPersona>> {
  return pedir(API_ADMIN.marcarPrueba(id), json('PATCH', { esPrueba }), isSituacionPersona);
}

export function revocarCertificado(codigo: string, payload: RevocarPayload): Promise<AdminResult<void>> {
  return pedir<void>(API_ADMIN.revocar(codigo), json('POST', payload), null);
}

/** Enlace firmado (60 s) al PDF de un formato enviado. La consulta queda en la auditoría. */
export function enlaceFormato(trabajadorId: string, formatoId: string): Promise<AdminResult<EnlaceFormato>> {
  return pedir(API_ADMIN.formatoEnlace(trabajadorId, formatoId), json('POST', {}), isEnlaceFormato);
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
  return pedir(API_ADMIN.contratistaRequisito(contratistaId, requisito, accion), json('POST', body), isContratistaDetalle);
}

/** Aprueba o rechaza (con motivo) una dosis de vacuna; devuelve el detalle recalculado. */
export function revisarDosis(contratistaId: string, archivoId: string, revision: RevisarDosis): Promise<AdminResult<ContratistaDetalle>> {
  return pedir(API_ADMIN.contratistaDosisRevision(contratistaId, archivoId), json('POST', revision), isContratistaDetalle);
}

/** Enlace firmado (60 s) a un archivo adjunto del contratista (queda en la auditoría). */
export function enlaceArchivoContratista(archivoId: string): Promise<AdminResult<EnlaceFormato>> {
  return pedir(API_ADMIN.contratistaArchivoEnlace(archivoId), json('POST', {}), isEnlaceFormato);
}

/** Concepto de aptitud médica de un soporte: solo el responsable SST; cada consulta queda en la auditoría. */
export function conceptoMedico(archivoId: string): Promise<AdminResult<ConceptoMedico>> {
  return pedir(API_ADMIN.contratistaArchivoConcepto(archivoId), json('POST', {}), isConceptoMedico);
}

export function generarCertificadoIngreso(contratistaId: string, vigenciaMeses: number): Promise<AdminResult<ContratistaDetalle>> {
  return pedir(API_ADMIN.contratistaCertificado(contratistaId), json('POST', { vigenciaMeses }), isContratistaDetalle);
}

export function enviarCertificadoIngreso(contratistaId: string, correos: readonly string[]): Promise<AdminResult<EnvioCertificado>> {
  return pedir(API_ADMIN.contratistaCertificadoEnviar(contratistaId), json('POST', { correos }), isEnvioCertificado);
}

// ── Gestor de contenido: evaluaciones ───────────────────────────────────────────────────────────────────────

const borrar: RequestInit = { method: 'DELETE' };

export const contenidoApi = {
  crearBorrador: (cursoId: string): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionBorrador(cursoId), json('POST', {}), isEvaluacionContenido),
  configurar: (cursoId: string, config: ConfigEvaluacion): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionBorrador(cursoId), json('PATCH', config), isEvaluacionContenido),
  descartar: (cursoId: string): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionBorrador(cursoId), borrar, isEvaluacionContenido),
  agregarPregunta: (cursoId: string, pregunta: PreguntaPayload): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionPreguntas(cursoId), json('POST', pregunta), isEvaluacionContenido),
  editarPregunta: (cursoId: string, preguntaId: string, pregunta: PreguntaPayload): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionPregunta(cursoId, preguntaId), json('PATCH', pregunta), isEvaluacionContenido),
  quitarPregunta: (cursoId: string, preguntaId: string): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionPregunta(cursoId, preguntaId), borrar, isEvaluacionContenido),
  moverPregunta: (cursoId: string, preguntaId: string, direccion: Direccion): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionPreguntaMover(cursoId, preguntaId), json('POST', { direccion }), isEvaluacionContenido),
  vistaPrevia: (cursoId: string): Promise<AdminResult<VistaPreviaEvaluacion>> =>
    pedir(API_ADMIN.evaluacionVistaPrevia(cursoId), { method: 'GET' }, isVistaPrevia),
  resumen: (cursoId: string): Promise<AdminResult<ResumenCambios>> =>
    pedir(API_ADMIN.evaluacionResumen(cursoId), { method: 'GET' }, isResumenCambios),
  publicar: (cursoId: string): Promise<AdminResult<EvaluacionContenido>> =>
    pedir(API_ADMIN.evaluacionPublicar(cursoId), json('POST', {}), isEvaluacionContenido),
};

// ── Gestor de contenido: videos (Cloudflare Stream) ─────────────────────────────────────────────────────────

export const videosApi = {
  listar: (): Promise<AdminResult<VideosContenido>> => pedir(API_ADMIN.videos, { method: 'GET' }, isVideosContenido),
  crearSubida: (titulo: string): Promise<AdminResult<SubidaVideo>> => pedir(API_ADMIN.videoSubida, json('POST', { titulo }), isSubidaVideo),
  registrarManual: (payload: VideoManualPayload): Promise<AdminResult<VideosContenido>> =>
    pedir(API_ADMIN.videoManual, json('POST', payload), isVideosContenido),
  editar: (videoId: string, cambios: VideoCambios): Promise<AdminResult<VideosContenido>> =>
    pedir(API_ADMIN.video(videoId), json('PATCH', cambios), isVideosContenido),
  actualizar: (videoId: string): Promise<AdminResult<VideosContenido>> =>
    pedir(API_ADMIN.videoActualizar(videoId), json('POST', {}), isVideosContenido),
  asignar: (cursoId: string, videoId: string | null): Promise<AdminResult<VideosContenido>> =>
    pedir(API_ADMIN.moduloVideo(cursoId), json('PUT', { videoId }), isVideosContenido),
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
    pedir(API_ADMIN.programaBorrador(a), json('POST', {}), isProgramaContenido),
  descartar: (a: Audiencia): Promise<AdminResult<ProgramaContenido>> => pedir(API_ADMIN.programaBorrador(a), borrar, isProgramaContenido),
  agregar: (a: Audiencia, payload: AgregarActividadPayload): Promise<AdminResult<ProgramaContenido>> =>
    pedir(API_ADMIN.programaActividades(a), json('POST', payload), isProgramaContenido),
  editar: (a: Audiencia, actividadId: string, cambios: ActividadCambios): Promise<AdminResult<ProgramaContenido>> =>
    pedir(API_ADMIN.programaActividad(a, actividadId), json('PATCH', cambios), isProgramaContenido),
  quitar: (a: Audiencia, actividadId: string): Promise<AdminResult<ProgramaContenido>> =>
    pedir(API_ADMIN.programaActividad(a, actividadId), borrar, isProgramaContenido),
  mover: (a: Audiencia, actividadId: string, direccion: 'subir' | 'bajar'): Promise<AdminResult<ProgramaContenido>> =>
    pedir(API_ADMIN.programaActividadMover(a, actividadId), json('POST', { direccion }), isProgramaContenido),
  resumen: (a: Audiencia): Promise<AdminResult<ResumenCambios>> => pedir(API_ADMIN.programaResumen(a), { method: 'GET' }, isResumenCambios),
  publicar: (a: Audiencia): Promise<AdminResult<ProgramaContenido>> =>
    pedir(API_ADMIN.programaPublicar(a), json('POST', {}), isProgramaContenido),
  asignar: (a: Audiencia): Promise<AdminResult<AsignacionMasiva>> =>
    pedir(`${API_ADMIN.programaBorrador(a).replace(/\/borrador$/, '')}/asignar`, json('POST', {}), isAsignacionMasiva),
  ayudas: (
    formatoId: string,
    ayudas: readonly { readonly campoId: string; readonly ayuda: string }[],
  ): Promise<AdminResult<FormatoAyudas>> => pedir(API_ADMIN.formatoAyudas(formatoId), json('PATCH', { ayudas }), isFormatoAyudas),
};

/** Respuestas de las evaluaciones de una persona (solo rol sst; cada consulta queda en la auditoría). */
export function respuestasEvaluacion(personaId: string): Promise<AdminResult<RespuestasPersona>> {
  return obtener(API_RESPUESTAS_EVALUACION.dePersona(personaId), isRespuestasPersona);
}
