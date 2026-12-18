import { REGLAS_CONTENIDO } from '@volador/shared/reglas';
import { ErrorConflicto, ErrorNoEncontrado, ErrorSinPermiso, ErrorValidacion } from '../dominio/errores.ts';
import type { AdminSesionActiva } from '../puertos/admin.ts';

/** Máximo de caracteres del antes/después en `audit_log` (la auditoría no guarda evaluaciones enteras). */
const MAX_DETALLE = 4000;

/** Antes/después para `audit_log.detalle` (texto JSON acotado). */
export function json(valor: unknown): string {
  const texto = JSON.stringify(valor);
  return texto.length > MAX_DETALLE ? `${texto.slice(0, MAX_DETALLE)}…` : texto;
}

export const erroresContenido = {
  soloLectura: () => new ErrorSinPermiso('solo_lectura', 'Tu rol es de consulta: solo el responsable SST puede editar el contenido.'),
  sinBorrador: () => new ErrorConflicto('sin_borrador', 'No hay un borrador en edición. Crea uno para hacer cambios.'),
  sinProgramaPublicado: () =>
    new ErrorConflicto('sin_programa_publicado', 'Primero publica el programa: solo se asigna la versión publicada.'),
  audienciaSinAsignacion: () =>
    new ErrorValidacion('audiencia_sin_asignacion', 'Solo el programa de inducción de trabajadores y contratistas se asigna a todos.'),
  noPublicable: (detalle: string) => new ErrorConflicto('borrador_invalido', `El borrador no se puede publicar: ${detalle}`),
  preguntaNoEncontrada: () => new ErrorNoEncontrado('pregunta_no_encontrada', 'Esta pregunta no está en el borrador.'),
  demasiadasPreguntas: () =>
    new ErrorConflicto('demasiadas_preguntas', `Una evaluación admite hasta ${REGLAS_CONTENIDO.maxPreguntas} preguntas.`),
  versionCambio: () => new ErrorConflicto('version_cambio', 'Otro responsable publicó o descartó este borrador. Recarga la página.'),
  streamNoConfigurado: () =>
    new ErrorConflicto('stream_no_configurado', 'Stream pendiente de configurar: pega el Video ID y la duración a mano.'),
  videoNoEncontrado: () => new ErrorNoEncontrado('video_no_encontrado', 'Este video no existe en la empresa.'),
  videoNoEnStream: () => new ErrorNoEncontrado('video_no_en_stream', 'Ese Video ID no existe en la cuenta de Cloudflare Stream.'),
  videoDuplicado: () => new ErrorConflicto('video_duplicado', 'Ese Video ID ya está registrado.'),
  videoNoListo: () => new ErrorConflicto('video_no_listo', 'El video aún no está listo: espera a que Stream termine de procesarlo.'),
  videoEnProgramaPublicado: () =>
    new ErrorConflicto(
      'video_en_programa_publicado',
      'Este módulo está en un programa publicado: asígnale otro video listo en lugar de quitarlo.',
    ),
  duracionRequerida: () => new ErrorValidacion('duracion_requerida', 'Sin Stream configurado, escribe la duración del video en segundos.'),
  actividadNoEncontrada: () => new ErrorNoEncontrado('actividad_no_encontrada', 'Esta actividad no está en el borrador.'),
  actividadDependida: () =>
    new ErrorConflicto('actividad_dependida', 'Otra actividad depende de esta: quita o cambia primero esa actividad.'),
  actividadDuplicada: () => new ErrorConflicto('actividad_duplicada', 'Esa actividad ya está en el programa.'),
  origenNoEncontrado: () => new ErrorNoEncontrado('origen_no_encontrado', 'Ese formato o requisito no existe en la empresa.'),
  requisitoNoAplica: () => new ErrorConflicto('requisito_no_aplica', 'Los requisitos de documentos son solo del programa de contratistas.'),
  cambiosNoAplican: (detalle: string) => new ErrorValidacion('cambios_no_aplican', detalle),
  formatoNoEncontrado: () => new ErrorNoEncontrado('formato_no_encontrado', 'Este formato no existe en la empresa.'),
};

/** Solo el rol `sst` edita el contenido (403 `solo_lectura`). */
export function exigirEditor(admin: AdminSesionActiva): void {
  if (admin.rol !== 'sst') throw erroresContenido.soloLectura();
}
