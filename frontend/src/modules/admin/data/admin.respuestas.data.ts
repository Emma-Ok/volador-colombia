import type { RespuestasEvaluacionTexts } from '@modules/admin/domain/types/respuestas';

export const respuestasEvaluacionTexts: RespuestasEvaluacionTexts = {
  title: 'Respuestas de evaluaciones',
  intro: 'Es un dato personal sensible: cada consulta queda registrada en la auditoría.',
  ver: 'Ver respuestas',
  cargando: 'Cargando…',
  vacio: 'Esta persona aún no ha presentado evaluaciones.',
  intento: 'Intento {n}',
  version: 'Versión {n}',
  puntaje: '{puntaje} de {total}',
  aprobado: 'Aprobado',
  reprobado: 'No aprobado',
  archivado: 'Archivado',
  sinDetalle: 'Este intento es anterior al registro de respuestas.',
  acerto: 'Acertó',
  fallo: 'Falló',
  sinCalificar: 'Sin calificación automática',
  elegida: 'Elegida',
  correcta: 'Correcta',
  sinRespuesta: 'Sin respuesta',
  textoEscrito: 'Respuesta escrita',
  networkError: 'No pudimos cargar las respuestas. Revisa tu conexión e inténtalo de nuevo.',
};
