import type { ApiError } from '@volador/shared';

export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 429 | 500 | 502;

/** Error de negocio con estado HTTP y mensaje en español apto para mostrar al trabajador. */
export class AppError extends Error {
  constructor(
    readonly status: HttpErrorStatus,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toBody(): ApiError {
    return { error: { code: this.code, message: this.message } };
  }
}

export const errores = {
  noAutenticado: () => new AppError(401, 'no_autenticado', 'Tu sesión terminó. Vuelve a ingresar con tu cédula.'),
  /**
   * Cédula inexistente, código de empresa equivocado o fecha de expedición incorrecta: MISMO código HTTP, código y
   * mensaje (no permite averiguar qué cédulas están registradas).
   */
  datosNoCoinciden: () =>
    new AppError(401, 'datos_no_coinciden', 'Los datos no coinciden. Revisa tu cédula y la fecha de expedición.'),
  /** Trabajador sin fecha de expedición cargada: no entra (sin puerta trasera) hasta que el responsable SST la registre. */
  fechaExpedicionPendiente: () =>
    new AppError(
      403,
      'fecha_expedicion_pendiente',
      'Aún no tenemos registrada la fecha de expedición de tu cédula. Contacta al responsable SST para que la registre.',
    ),
  demasiadosIngresos: () =>
    new AppError(429, 'demasiados_intentos', 'Hiciste demasiados intentos. Espera 15 minutos y vuelve a intentarlo.'),
  /** Un contratista llamando la API del programa SST (o al revés): mismo trato que un recurso ajeno. */
  audienciaNoPermitida: () =>
    new AppError(403, 'audiencia_no_permitida', 'Esta sección no corresponde a tu tipo de ingreso.'),
  cursoNoEncontrado: () => new AppError(404, 'curso_no_encontrado', 'Esta capacitación no existe o no está activa.'),
  videoNoConfigurado: () => new AppError(409, 'video_no_configurado', 'El video de esta capacitación aún no está publicado.'),
  // Documentos del contratista (0013)
  requisitoNoEncontrado: () => new AppError(404, 'requisito_no_encontrado', 'Este documento no hace parte de tu ingreso.'),
  noPoseeNoPermitido: () =>
    new AppError(409, 'no_posee_no_permitido', 'Este documento es obligatorio: no se puede declarar "No poseo".'),
  requisitoAprobado: () =>
    new AppError(409, 'requisito_aprobado', 'Este documento ya fue aprobado por el responsable SST.'),
  archivoVacio: () => new AppError(400, 'archivo_vacio', 'El archivo está vacío.'),
  claveIdempotenciaReutilizada: () =>
    new AppError(409, 'clave_idempotencia_reutilizada', 'Vuelve a elegir el archivo e intenta de nuevo.'),
  archivoDemasiadoGrande: () => new AppError(413, 'archivo_demasiado_grande', 'El archivo supera los 10 MB.'),
  tipoArchivoNoPermitido: () =>
    new AppError(415, 'tipo_no_permitido', 'El archivo debe ser un PDF, JPG o PNG válido.'),
  datosDocumentoInvalidos: (message: string) => new AppError(400, 'datos_documento_invalidos', message),
  archivoNoEncontrado: () => new AppError(404, 'archivo_no_encontrado', 'El archivo no existe.'),
  videoPendiente: () => new AppError(409, 'video_pendiente', 'Primero completa el video de la capacitación.'),
  evaluacionNoDisponible: () =>
    new AppError(404, 'evaluacion_no_disponible', 'La evaluación de esta capacitación aún no está publicada.'),
  evaluacionAprobada: () => new AppError(409, 'evaluacion_aprobada', 'Ya aprobaste esta evaluación.'),
  intentosAgotados: () =>
    new AppError(403, 'intentos_agotados', 'Agotaste los intentos. Debes volver a ver el video para intentarlo de nuevo.'),
  intentoNoEncontrado: () => new AppError(404, 'intento_no_encontrado', 'Este intento de la evaluación no existe.'),
  intentoAjeno: () => new AppError(403, 'intento_ajeno', 'Este intento de la evaluación no es tuyo.'),
  intentoCerrado: () =>
    new AppError(409, 'intento_cerrado', 'Este intento ya fue calificado. Vuelve a la evaluación para ver tu resultado.'),
  respuestasInvalidas: () =>
    new AppError(400, 'respuestas_invalidas', 'Responde cada pregunta del intento con una de sus opciones.'),
  certificadoNoEncontrado: () => new AppError(404, 'certificado_no_encontrado', 'No encontramos este certificado.'),
  certificadoAjeno: () => new AppError(403, 'certificado_ajeno', 'Este certificado no es tuyo.'),
  certificadoRevocado: () => new AppError(410, 'certificado_revocado', 'Este certificado fue revocado.'),
  // ── Identificación de peligros (F3) ──
  evaluacionPendiente: () =>
    new AppError(409, 'evaluacion_pendiente', 'Primero aprueba la evaluación para registrar la identificación de peligros.'),
  peligrosNoAplica: () => new AppError(409, 'peligros_no_aplica', 'Esta capacitación no tiene identificación de peligros.'),
  peligrosRegistrados: () => new AppError(409, 'peligros_registrados', 'Ya registraste tu identificación de peligros.'),
  peligroInvalido: () => new AppError(400, 'peligro_invalido', 'Uno de los peligros marcados ya no está disponible. Recarga la página.'),
  // ── Programa unificado (/sst) ──
  programaNoEncontrado: () =>
    new AppError(404, 'programa_no_encontrado', 'Tu empresa aún no tiene una inducción activa. Contacta al responsable SST.'),
  formatoEnviado: () =>
    new AppError(409, 'formato_enviado', 'Este formato ya fue enviado al responsable SST y no se puede modificar.'),
  enlaceVencido: () => new AppError(410, 'enlace_vencido', 'El enlace venció. Vuelve a pedir la descarga desde el panel.'),
  formatoNoEnviado: () => new AppError(404, 'formato_no_enviado', 'Todavía no has enviado este formato.'),
  formatoInvalido: (campo: string) =>
    new AppError(400, 'formato_invalido', `Revisa el campo «${campo}» antes de enviar.`),
  firmaInvalida: () => new AppError(400, 'firma_invalida', 'Firma de nuevo en el recuadro antes de enviar.'),
  /** Respuestas con datos de salud: solo el rol SST (403, y queda en la auditoría el intento). */
  matrizNoDisponible: () =>
    new AppError(404, 'matriz_no_disponible', 'La empresa no tiene la encuesta sociodemográfica (SST-FOR-011) configurada.'),
  datosSensibles: () =>
    new AppError(403, 'datos_sensibles', 'Solo el responsable SST puede consultar los datos de salud de este formato.'),
  /** Reclasificar a Contratista sin programa de contratistas publicado: la persona se quedaría sin recorrido (404). */
  sinProgramaContratistas: () =>
    new AppError(
      409,
      'sin_programa_contratistas',
      'Tu empresa no tiene un programa de ingreso de contratistas publicado: si la marcas como Contratista se queda sin recorrido. Pide que lo configuren antes de reclasificarla.',
    ),
  /** Soportes y revisión de contratistas (cédula, carné de vacunas): solo el rol SST (403, auditado). */
  soloResponsableSst: () =>
    new AppError(403, 'solo_responsable_sst', 'Tu rol es de consulta: solo el responsable SST puede ver los soportes y revisar a los contratistas.'),
  actividadNoEncontrada: () => new AppError(404, 'actividad_no_encontrada', 'Esta actividad no existe en tu inducción.'),
  actividadAutomatica: () =>
    new AppError(409, 'actividad_automatica', 'Esta actividad se marca sola cuando la terminas en la app.'),
  actividadBloqueada: (dependencia: string | null) =>
    new AppError(
      409,
      'actividad_bloqueada',
      dependencia ? `Primero completa «${dependencia}».` : 'Primero completa la actividad anterior.',
    ),
  // ── Panel admin (F3) ──
  adminNoAutenticado: () => new AppError(401, 'admin_no_autenticado', 'Tu sesión terminó. Vuelve a ingresar con tu correo.'),
  codigoInvalido: () => new AppError(401, 'codigo_invalido', 'El código no es válido o ya venció. Pide uno nuevo.'),
  enlaceInvalido: () =>
    new AppError(401, 'enlace_invalido', 'El enlace venció o ya se usó. Pide un nuevo enlace para ingresar.'),
  demasiadasSolicitudes: () =>
    new AppError(429, 'demasiadas_solicitudes', 'Hiciste demasiados intentos. Espera 15 minutos y vuelve a intentarlo.'),
  trabajadorNoEncontrado: () => new AppError(404, 'trabajador_no_encontrado', 'Este trabajador no existe en tu empresa.'),
  cedulaDuplicada: () => new AppError(409, 'cedula_duplicada', 'Ya existe un trabajador con esa cédula en tu empresa.'),
  certificadoYaRevocado: () => new AppError(409, 'certificado_ya_revocado', 'Este certificado ya estaba revocado.'),
  sinCurso: () => new AppError(404, 'sin_curso', 'Tu empresa aún no tiene una inducción activa.'),
  // ── Panel de contratistas (0014) ──
  contratistaNoEncontrado: () => new AppError(404, 'contratista_no_encontrado', 'Este contratista no existe en tu empresa.'),
  requisitoSinEnvio: () =>
    new AppError(409, 'requisito_sin_envio', 'El contratista aún no ha enviado este documento ni registrado una novedad.'),
  requisitoSinNovedad: () => new AppError(409, 'requisito_sin_novedad', 'Este requisito no tiene una novedad por aceptar.'),
  certificadoIngresoNoDisponible: (faltan: number) =>
    new AppError(
      409,
      'requisitos_incompletos',
      `Aún no se puede generar el certificado: falta${faltan === 1 ? '' : 'n'} ${faltan} requisito${faltan === 1 ? '' : 's'}.`,
    ),
  sinCertificadoIngreso: () => new AppError(409, 'sin_certificado', 'Primero genera el certificado de ingreso.'),
  correoNoConfigurado: () => new AppError(409, 'correo_no_configurado', 'Correo pendiente de configurar.'),
  correoFallido: () => new AppError(502, 'correo_fallido', 'No se pudo enviar el correo. Intenta de nuevo en unos minutos.'),
  baseDeDatos: () => new AppError(500, 'error_interno', 'No pudimos procesar la solicitud. Intenta de nuevo.'),
} as const;
