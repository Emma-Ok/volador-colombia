import type { DocumentosTexts, InduccionContent } from '@modules/sst/domain/types';
import { induccionContent } from '@modules/sst/data/induccion.data';

/**
 * Recorrido de contratistas y visitantes (`/contratistas`, 0012). Las secciones y actividades vienen de
 * `GET /api/contratistas/programa`; aquí solo cambian los textos respecto a la inducción del trabajador. El
 * certificado de ingreso lo genera el responsable SST desde el panel cuando revisa los documentos.
 */
const induccion = {
  ...induccionContent,
  title: 'Ingreso de contratistas y visitantes',
  intro:
    'Antes de ingresar al proyecto: mira la inducción de seguridad, presenta la evaluación, diligencia los formatos y adjunta tus documentos. Tu avance se guarda en el servidor.',
  shortTitle: 'Ingreso de contratistas',
  programa: {
    ...induccionContent.programa,
    certificateLocked: 'Lo emite el responsable SST',
    certificateLockedTitle: 'Tu certificado de ingreso aún no está listo',
    certificateLockedMessage:
      'Lo genera el responsable SST cuando completes las actividades y apruebe tus documentos. Te faltan {pendientes}.',
    toastComplete: '¡Completaste el ingreso! Tu certificado está listo.',
    sidebarTitle: 'Tu ingreso',
    sectionsLabel: 'Actividades del ingreso',
  },
} satisfies InduccionContent;

const documentos = {
  nombres: {
    cedula: 'Cédula',
    seguridad_social: 'Seguridad social',
    arl_afiliacion: 'Certificado de afiliación ARL',
    aptitud_medica: 'Concepto de aptitud médica laboral',
    entrega_epp: 'Entrega de EPP',
    induccion_empresa: 'Inducción de tu empresa',
    vacuna_tetano: 'Tétano',
    vacuna_hepatitis_b: 'Hepatitis B',
    vacuna_fiebre_amarilla: 'Fiebre amarilla',
  },
  estados: {
    pendiente: 'Pendiente',
    enviado: 'En revisión',
    no_posee: 'Novedad: no lo tienes',
    aprobado: 'Aprobado',
    rechazado: 'Rechazado',
  },
  estadosVacuna: { completo: 'Esquema completo', parcial: 'Esquema parcial', sin_soporte: 'Sin soporte' },
  ayudaArchivo: 'PDF, JPG o PNG, máximo 10 MB. Puedes tomar una foto desde el celular.',
  elegirArchivo: 'Archivo',
  subir: 'Subir',
  subiendo: 'Subiendo…',
  subiendoProgreso: 'Subiendo… {porcentaje} %',
  preparandoFoto: 'Preparando la foto…',
  fotoReducida: 'Foto ajustada para subirla más rápido: {antes} → {despues}.',
  reintentar: 'Reintentar',
  cancelarSubida: 'Cancelar subida',
  subidaCancelada: 'Cancelaste la subida. El archivo sigue elegido: puedes subirlo cuando quieras.',
  errorTiempo: 'La subida se detuvo por falta de señal. Busca mejor señal y toca «Reintentar».',
  reemplazar: 'Reemplazar',
  vigenciaLegend: 'Vigente hasta',
  vigenciaHint: 'La fecha hasta la que está vigente tu afiliación.',
  vigente: 'Vigente hasta el {fecha}',
  datos: {
    elegir: 'Elige una opción',
    clase: 'Clase de riesgo',
    claseHint: 'Está en el certificado de tu ARL: va de I a V.',
    claseEnviada: 'Clase de riesgo {clase} · expedido el {fecha}',
    tipoExamen: 'Tipo de examen',
    concepto: 'Concepto del médico',
    conceptoHint: 'Tal como aparece en tu certificado.',
    fechaExpedicion: 'Fecha de expedición',
    fechaExamen: 'Fecha del examen',
    fechaFutura: 'La fecha no puede ser futura.',
    faltaClase: 'Elige la clase de riesgo.',
    faltaTipo: 'Elige el tipo de examen.',
    faltaConcepto: 'Elige el concepto del médico.',
    faltaAutorizacion: 'Marca la autorización para enviar este documento.',
  },
  dosisTitulo: 'Dosis {n} de {total}',
  dosisFechaLegend: 'Fecha de aplicación',
  dosisConSoporte: 'Aplicada el {fecha}',
  archivosTitulo: 'Archivos enviados',
  verArchivo: 'Ver',
  noPosee: 'No poseo este documento',
  noPoseeMotivo: 'Motivo (opcional)',
  noPoseeMotivoHint: 'Cuéntale al responsable SST por qué no lo tienes.',
  noPoseeConfirmar: 'Confirmar novedad',
  cancelar: 'Cancelar',
  noPoseeRegistrada: 'Registraste que no tienes este documento. El responsable SST revisará la novedad.',
  novedadAceptada: 'El responsable SST aceptó la novedad.',
  rechazadoTitulo: 'Rechazado por el responsable SST',
  aprobadoMensaje: 'El responsable SST aprobó este documento.',
  aprobadoVencido: 'La vigencia de este documento ya venció. Sube el certificado vigente para que el responsable SST lo revise.',
  faltaArchivo: 'Elige el archivo.',
  faltaFecha: 'Completa la fecha.',
  archivoGrande: 'El archivo supera los 10 MB.',
  archivoTipo: 'El archivo debe ser PDF, JPG o PNG.',
  toastSubido: 'Documento enviado',
  toastNoPosee: 'Novedad registrada',
  errorRed: 'No se pudo enviar. Revisa tu señal e intenta de nuevo.',
  sinDatos: 'No pudimos cargar tus documentos. Recarga la página.',
} satisfies DocumentosTexts;

export const contratistasContent = {
  title: induccion.title,
  intro: induccion.intro,
  induccion,
  documentos,
} as const;
