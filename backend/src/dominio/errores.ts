/**
 * Errores esperados de la aplicación. Cada subclase fija el estado HTTP; `codigo` es estable (lo usa el frontend) y
 * `message` está en español, apto para mostrarle a la persona. El manejador de Hono (`app.onError`) los convierte en
 * `{ codigo, mensaje }`; cualquier otro error es un 500 `error_interno` y se registra con el `requestId`.
 */
export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 429 | 500 | 502;

export abstract class AppError extends Error {
  abstract readonly status: HttpErrorStatus;

  constructor(
    readonly codigo: string,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = new.target.name;
  }
}

/** 400: datos de la solicitud inválidos (forma, reglas de negocio de un campo, archivo vacío). */
export class ErrorValidacion extends AppError {
  readonly status = 400;
}
/** 401: sin sesión, sesión vencida o credenciales que no coinciden. */
export class ErrorNoAutenticado extends AppError {
  readonly status = 401;
}
/** 403: con sesión, pero sin permiso (rol, audiencia, recurso de otra persona). */
export class ErrorSinPermiso extends AppError {
  readonly status = 403;
}
/** 404: no existe (o no es de la empresa de quien pregunta: mismo trato). */
export class ErrorNoEncontrado extends AppError {
  readonly status = 404;
}
/** 409: el estado actual no permite la acción (duplicado, ya enviado, concurrencia). */
export class ErrorConflicto extends AppError {
  readonly status = 409;
}
/** 410: existió, pero ya no está disponible (revocado, enlace vencido). */
export class ErrorYaNoDisponible extends AppError {
  readonly status = 410;
}
/** 413: cuerpo o archivo demasiado grande. */
export class ErrorDemasiadoGrande extends AppError {
  readonly status = 413;
}
/** 415: tipo de contenido o de archivo no admitido. */
export class ErrorTipoNoSoportado extends AppError {
  readonly status = 415;
}
/** 429: límite de intentos. */
export class ErrorDemasiadosIntentos extends AppError {
  readonly status = 429;
}
/** 500: falla interna (base de datos, almacenamiento); el detalle solo va al log. */
export class ErrorInterno extends AppError {
  readonly status = 500;
}
/** 502: un servicio externo (correo, Cloudflare Stream) no respondió bien. */
export class ErrorServicioExterno extends AppError {
  readonly status = 502;
}

export const errores = {
  noAutenticado: () => new ErrorNoAutenticado('no_autenticado', 'Tu sesión terminó. Vuelve a ingresar con tu cédula.'),
  /**
   * Cédula inexistente, código de empresa equivocado o fecha de expedición incorrecta: MISMO código HTTP, código y
   * mensaje (no permite averiguar qué cédulas están registradas).
   */
  datosNoCoinciden: () =>
    new ErrorNoAutenticado('datos_no_coinciden', 'Los datos no coinciden. Revisa tu cédula y la fecha de expedición.'),
  /** Trabajador sin fecha de expedición cargada: no entra (sin puerta trasera) hasta que el responsable SST la registre. */
  fechaExpedicionPendiente: () =>
    new ErrorSinPermiso(
      'fecha_expedicion_pendiente',
      'Aún no tenemos registrada la fecha de expedición de tu cédula. Contacta al responsable SST para que la registre.',
    ),
  /** Persona retirada de la nómina: solo se le dice a quien acertó la cédula y la fecha de expedición. */
  accesoInactivo: () => new ErrorSinPermiso('acceso_inactivo', 'Tu acceso está inactivo, comunícate con SST.'),
  demasiadosIngresos: () =>
    new ErrorDemasiadosIntentos('demasiados_intentos', 'Hiciste demasiados intentos. Espera 15 minutos y vuelve a intentarlo.'),
  /** Un contratista llamando la API del programa SST (o al revés): mismo trato que un recurso ajeno. */
  audienciaNoPermitida: () => new ErrorSinPermiso('audiencia_no_permitida', 'Esta sección no corresponde a tu tipo de ingreso.'),
  cursoNoEncontrado: () => new ErrorNoEncontrado('curso_no_encontrado', 'Esta capacitación no existe o no está activa.'),
  videoNoConfigurado: () => new ErrorConflicto('video_no_configurado', 'El video de esta capacitación aún no está publicado.'),
  // Documentos del contratista (0013)
  requisitoNoEncontrado: () => new ErrorNoEncontrado('requisito_no_encontrado', 'Este documento no hace parte de tu ingreso.'),
  noPoseeNoPermitido: () => new ErrorConflicto('no_posee_no_permitido', 'Este documento es obligatorio: no se puede declarar "No poseo".'),
  requisitoAprobado: () => new ErrorConflicto('requisito_aprobado', 'Este documento ya fue aprobado por el responsable SST.'),
  archivoVacio: () => new ErrorValidacion('archivo_vacio', 'El archivo está vacío.'),
  claveIdempotenciaReutilizada: () =>
    new ErrorConflicto('clave_idempotencia_reutilizada', 'Vuelve a elegir el archivo e intenta de nuevo.'),
  archivoDemasiadoGrande: () => new ErrorDemasiadoGrande('archivo_demasiado_grande', 'El archivo supera los 10 MB.'),
  tipoArchivoNoPermitido: () => new ErrorTipoNoSoportado('tipo_no_permitido', 'El archivo debe ser un PDF, JPG o PNG válido.'),
  datosDocumentoInvalidos: (message: string) => new ErrorValidacion('datos_documento_invalidos', message),
  archivoNoEncontrado: () => new ErrorNoEncontrado('archivo_no_encontrado', 'El archivo no existe.'),
  videoPendiente: () => new ErrorConflicto('video_pendiente', 'Primero completa el video de la capacitación.'),
  evaluacionNoDisponible: () =>
    new ErrorNoEncontrado('evaluacion_no_disponible', 'La evaluación de esta capacitación aún no está publicada.'),
  evaluacionAprobada: () => new ErrorConflicto('evaluacion_aprobada', 'Ya aprobaste esta evaluación.'),
  intentosAgotados: () =>
    new ErrorSinPermiso('intentos_agotados', 'Agotaste los intentos. Debes volver a ver el video para intentarlo de nuevo.'),
  intentoNoEncontrado: () => new ErrorNoEncontrado('intento_no_encontrado', 'Este intento de la evaluación no existe.'),
  intentoAjeno: () => new ErrorSinPermiso('intento_ajeno', 'Este intento de la evaluación no es tuyo.'),
  intentoCerrado: () =>
    new ErrorConflicto('intento_cerrado', 'Este intento ya fue calificado. Vuelve a la evaluación para ver tu resultado.'),
  respuestasInvalidas: () => new ErrorValidacion('respuestas_invalidas', 'Responde cada pregunta del intento con una de sus opciones.'),
  certificadoNoEncontrado: () => new ErrorNoEncontrado('certificado_no_encontrado', 'No encontramos este certificado.'),
  certificadoAjeno: () => new ErrorSinPermiso('certificado_ajeno', 'Este certificado no es tuyo.'),
  certificadoRevocado: () => new ErrorYaNoDisponible('certificado_revocado', 'Este certificado fue revocado.'),
  // ── Identificación de peligros (F3) ──
  evaluacionPendiente: () =>
    new ErrorConflicto('evaluacion_pendiente', 'Primero aprueba la evaluación para registrar la identificación de peligros.'),
  peligrosNoAplica: () => new ErrorConflicto('peligros_no_aplica', 'Esta capacitación no tiene identificación de peligros.'),
  peligrosRegistrados: () => new ErrorConflicto('peligros_registrados', 'Ya registraste tu identificación de peligros.'),
  peligroInvalido: () => new ErrorValidacion('peligro_invalido', 'Uno de los peligros marcados ya no está disponible. Recarga la página.'),
  // ── Programa unificado (/sst) ──
  programaNoEncontrado: () =>
    new ErrorNoEncontrado('programa_no_encontrado', 'Tu empresa aún no tiene una inducción activa. Contacta al responsable SST.'),
  formatoEnviado: () => new ErrorConflicto('formato_enviado', 'Este formato ya fue enviado al responsable SST y no se puede modificar.'),
  enlaceVencido: () => new ErrorYaNoDisponible('enlace_vencido', 'El enlace venció. Vuelve a pedir la descarga desde el panel.'),
  formatoNoEnviado: () => new ErrorNoEncontrado('formato_no_enviado', 'Todavía no has enviado este formato.'),
  formatoInvalido: (campo: string) => new ErrorValidacion('formato_invalido', `Revisa el campo «${campo}» antes de enviar.`),
  /** La firma escrita no es el nombre registrado (400): el mensaje lo dice para que la persona lo corrija. */
  firmaNombreNoCoincide: (registrado: string) =>
    new ErrorValidacion('firma_nombre_no_coincide', `Escribe tu nombre tal como está registrado: ${registrado}`),
  firmaInvalida: () => new ErrorValidacion('firma_invalida', 'Firma de nuevo en el recuadro antes de enviar.'),
  /** Respuestas con datos de salud: solo el rol SST (403, y queda en la auditoría el intento). */
  matrizNoDisponible: () =>
    new ErrorNoEncontrado('matriz_no_disponible', 'La empresa no tiene la encuesta sociodemográfica (SST-FOR-011) configurada.'),
  datosSensibles: () =>
    new ErrorSinPermiso('datos_sensibles', 'Solo el responsable SST puede consultar los datos de salud de este formato.'),
  /** Reclasificar a Contratista sin programa de contratistas publicado: la persona se quedaría sin recorrido (404). */
  sinProgramaContratistas: () =>
    new ErrorConflicto(
      'sin_programa_contratistas',
      'Tu empresa no tiene un programa de ingreso de contratistas publicado: si la marcas como Contratista se queda sin recorrido. Pide que lo configuren antes de reclasificarla.',
    ),
  /** Soportes y revisión de contratistas (cédula, carné de vacunas): solo el rol SST (403, auditado). */
  soloResponsableSst: () =>
    new ErrorSinPermiso(
      'solo_responsable_sst',
      'Tu rol es de consulta: solo el responsable SST puede ver los soportes y revisar a los contratistas.',
    ),
  actividadNoEncontrada: () => new ErrorNoEncontrado('actividad_no_encontrada', 'Esta actividad no existe en tu inducción.'),
  actividadAutomatica: () => new ErrorConflicto('actividad_automatica', 'Esta actividad se marca sola cuando la terminas en la app.'),
  actividadBloqueada: (dependencia: string | null) =>
    new ErrorConflicto(
      'actividad_bloqueada',
      dependencia ? `Primero completa «${dependencia}».` : 'Primero completa la actividad anterior.',
    ),
  // ── Panel admin (F3) ──
  adminNoAutenticado: () => new ErrorNoAutenticado('admin_no_autenticado', 'Tu sesión terminó. Vuelve a ingresar con tu correo.'),
  /** Un trabajador (sesión del portal, sin la del panel) que llama al panel: autenticado pero sin permiso. */
  soloAdmin: () => new ErrorSinPermiso('solo_admin', 'Esta sección es solo para el responsable SST de la empresa.'),
  codigoInvalido: () => new ErrorNoAutenticado('codigo_invalido', 'El código no es válido o ya venció. Pide uno nuevo.'),
  enlaceInvalido: () => new ErrorNoAutenticado('enlace_invalido', 'El enlace venció o ya se usó. Pide un nuevo enlace para ingresar.'),
  demasiadasSolicitudes: () =>
    new ErrorDemasiadosIntentos('demasiadas_solicitudes', 'Hiciste demasiados intentos. Espera 15 minutos y vuelve a intentarlo.'),
  trabajadorNoEncontrado: () => new ErrorNoEncontrado('trabajador_no_encontrado', 'Este trabajador no existe en tu empresa.'),
  cedulaDuplicada: () => new ErrorConflicto('cedula_duplicada', 'Ya existe un trabajador con esa cédula en tu empresa.'),
  /** Crear, importar, editar, reiniciar y revocar: solo el rol SST (403, auditado). */
  soloSstPersonas: () =>
    new ErrorSinPermiso(
      'solo_responsable_sst',
      'Tu rol es de consulta: solo el responsable SST puede registrar personas, cambiar sus datos, reiniciarlas o revocar certificados.',
    ),
  /** Respuestas abiertas de peligros de la inducción (texto de la persona): solo el rol SST. */
  soloSstPeligros: () =>
    new ErrorSinPermiso(
      'solo_responsable_sst',
      'Tu rol es de consulta: solo el responsable SST puede ver o exportar las respuestas de identificación de peligros.',
    ),
  peligrosNoRegistrados: () => new ErrorNoEncontrado('peligros_no_registrados', 'Esta persona aún no envió su identificación de peligros.'),
  /** Respuestas de las evaluaciones de una persona: dato sensible, solo el rol SST. */
  soloSstRespuestas: () =>
    new ErrorSinPermiso(
      'solo_responsable_sst',
      'Tu rol es de consulta: solo el responsable SST puede ver las respuestas de las evaluaciones.',
    ),
  /** Id de la URL que no es un UUID (cuando la ruta lo responde con 400 y no con 404). */
  idInvalido: () => new ErrorValidacion('id_invalido', 'El identificador no es válido.'),
  // Situación de la persona (0031)
  soloSstSituacion: () =>
    new ErrorSinPermiso(
      'solo_responsable_sst',
      'Tu rol es de consulta: solo el responsable SST puede cambiar la situación de una persona.',
    ),
  /** Ya está retirada: su ficha es de solo lectura hasta que la reactiven. */
  personaRetirada: () => new ErrorConflicto('persona_retirada', 'Está retirada; reactívala desde su ficha.'),
  personaActiva: () => new ErrorConflicto('persona_activa', 'Esta persona ya está activa.'),
  certificadoYaRevocado: () => new ErrorConflicto('certificado_ya_revocado', 'Este certificado ya estaba revocado.'),
  sinCurso: () => new ErrorNoEncontrado('sin_curso', 'Tu empresa aún no tiene una inducción activa.'),
  // ── Panel de contratistas (0014) ──
  contratistaNoEncontrado: () => new ErrorNoEncontrado('contratista_no_encontrado', 'Este contratista no existe en tu empresa.'),
  aptitudConRestriccion: () =>
    new ErrorConflicto(
      'aptitud_requiere_revision',
      'El concepto médico de este soporte no permite aprobarlo. Revísalo y recházalo con un motivo, o espera un certificado nuevo.',
    ),
  /** Aprobar o rechazar la vacuna completa dejó de existir (0037). */
  vacunaPorDosis: () => new ErrorYaNoDisponible('vacuna_por_dosis', 'Las vacunas se revisan dosis por dosis. Recarga la página.'),
  dosisAprobada: () => new ErrorConflicto('dosis_aprobada', 'Esta dosis ya fue aprobada: no hace falta volver a cargarla.'),
  dosisYaRevisada: () => new ErrorConflicto('dosis_revisada', 'Esta dosis ya tiene esa revisión. Recarga la página.'),
  dosisCambio: () =>
    new ErrorConflicto('dosis_cambio', 'Esta dosis cambió mientras la revisabas: hay otro archivo u otra revisión. Recarga la página.'),
  requisitoSinEnvio: () =>
    new ErrorConflicto('requisito_sin_envio', 'El contratista aún no ha enviado este documento ni registrado una novedad.'),
  requisitoSinNovedad: () => new ErrorConflicto('requisito_sin_novedad', 'Este requisito no tiene una novedad por aceptar.'),
  certificadoIngresoNoDisponible: (faltan: number) =>
    new ErrorConflicto(
      'requisitos_incompletos',
      `Aún no se puede generar el certificado: falta${faltan === 1 ? '' : 'n'} ${faltan} requisito${faltan === 1 ? '' : 's'}.`,
    ),
  sinCertificadoIngreso: () => new ErrorConflicto('sin_certificado', 'Primero genera el certificado de ingreso.'),
  correoNoConfigurado: () => new ErrorConflicto('correo_no_configurado', 'Correo pendiente de configurar.'),
  correoFallido: () => new ErrorServicioExterno('correo_fallido', 'No se pudo enviar el correo. Intenta de nuevo en unos minutos.'),
  baseDeDatos: () => new ErrorInterno('error_interno', 'No pudimos procesar la solicitud. Intenta de nuevo.'),
} as const;
