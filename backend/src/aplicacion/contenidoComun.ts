import { REGLAS_CONTENIDO } from '@volador/shared/reglas';
import { AppError } from '../lib/errors.ts';
import type { AdminSesionActiva } from '../puertos/admin.ts';

/** Máximo de caracteres del antes/después en `audit_log` (la auditoría no guarda evaluaciones enteras). */
const MAX_DETALLE = 4000;

/** Antes/después para `audit_log.detalle` (texto JSON acotado). */
export function json(valor: unknown): string {
  const texto = JSON.stringify(valor);
  return texto.length > MAX_DETALLE ? `${texto.slice(0, MAX_DETALLE)}…` : texto;
}

export const erroresContenido = {
  soloLectura: () => new AppError(403, 'solo_lectura', 'Tu rol es de consulta: solo el responsable SST puede editar el contenido.'),
  sinBorrador: () => new AppError(409, 'sin_borrador', 'No hay un borrador en edición. Crea uno para hacer cambios.'),
  noPublicable: (detalle: string) => new AppError(409, 'borrador_invalido', `El borrador no se puede publicar: ${detalle}`),
  preguntaNoEncontrada: () => new AppError(404, 'pregunta_no_encontrada', 'Esta pregunta no está en el borrador.'),
  demasiadasPreguntas: () =>
    new AppError(409, 'demasiadas_preguntas', `Una evaluación admite hasta ${REGLAS_CONTENIDO.maxPreguntas} preguntas.`),
  versionCambio: () =>
    new AppError(409, 'version_cambio', 'Otro responsable publicó o descartó este borrador. Recarga la página.'),
  streamNoConfigurado: () =>
    new AppError(409, 'stream_no_configurado', 'Stream pendiente de configurar: pega el Video ID y la duración a mano.'),
  videoNoEncontrado: () => new AppError(404, 'video_no_encontrado', 'Este video no existe en la empresa.'),
  videoNoEnStream: () => new AppError(404, 'video_no_en_stream', 'Ese Video ID no existe en la cuenta de Cloudflare Stream.'),
  videoDuplicado: () => new AppError(409, 'video_duplicado', 'Ese Video ID ya está registrado.'),
  videoNoListo: () => new AppError(409, 'video_no_listo', 'El video aún no está listo: espera a que Stream termine de procesarlo.'),
  videoEnProgramaPublicado: () =>
    new AppError(
      409,
      'video_en_programa_publicado',
      'Este módulo está en un programa publicado: asígnale otro video listo en lugar de quitarlo.',
    ),
  duracionRequerida: () =>
    new AppError(400, 'duracion_requerida', 'Sin Stream configurado, escribe la duración del video en segundos.'),
  actividadNoEncontrada: () => new AppError(404, 'actividad_no_encontrada', 'Esta actividad no está en el borrador.'),
  actividadDependida: () =>
    new AppError(409, 'actividad_dependida', 'Otra actividad depende de esta: quita o cambia primero esa actividad.'),
  actividadDuplicada: () => new AppError(409, 'actividad_duplicada', 'Esa actividad ya está en el programa.'),
  origenNoEncontrado: () => new AppError(404, 'origen_no_encontrado', 'Ese formato o requisito no existe en la empresa.'),
  requisitoNoAplica: () => new AppError(409, 'requisito_no_aplica', 'Los requisitos de documentos son solo del programa de contratistas.'),
  cambiosNoAplican: (detalle: string) => new AppError(400, 'cambios_no_aplican', detalle),
  formatoNoEncontrado: () => new AppError(404, 'formato_no_encontrado', 'Este formato no existe en la empresa.'),
};

/** Solo el rol `sst` edita el contenido (403 `solo_lectura`). */
export function exigirEditor(admin: AdminSesionActiva): void {
  if (admin.rol !== 'sst') throw erroresContenido.soloLectura();
}
