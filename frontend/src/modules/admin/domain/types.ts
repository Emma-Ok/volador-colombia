import type {
  Audiencia,
  ColumnaContratista,
  EstadoContratista,
  EstadoRequisito,
  EstadoTrabajador,
  EstadoVacuna,
  EstadoVersion,
  EstadoVideo,
  ModoNota,
  NivelPeligro,
  RequisitoContratista,
  Semaforo,
  TipoActividad,
  TipoPregunta,
  TipoTrabajador,
  VacunaContratista,
} from '@volador/shared/reglas';

/** Textos del panel admin del responsable SST (`/admin`). */
export interface AdminContent {
  readonly routes: {
    readonly inicio: string;
    readonly ingresar: string;
    readonly trabajadorBase: string;
    readonly nuevo: string;
    readonly peligros: string;
    readonly contratistas: string;
    /** Gestor de contenido (rol `sst` edita; `consulta` solo ve). */
    readonly contenido: string;
    readonly evaluaciones: string;
    readonly programas: string;
    /** Destino del enlace del correo (`RUTA_CONFIRMAR_ENLACE_ADMIN`): se abre sin sesión. */
    readonly confirmar: string;
  };
  readonly meta: { readonly title: string; readonly description: string };
  readonly nav: {
    readonly label: string;
    readonly resumen: string;
    readonly peligros: string;
    readonly contratistas: string;
    readonly contenido: string;
  };
  readonly shell: {
    readonly logout: string;
    readonly qrButton: string;
    readonly sessionExpired: string;
  };
  readonly login: AdminLoginTexts;
  readonly confirmar: AdminConfirmarTexts;
  readonly resumen: AdminResumenTexts;
  readonly lista: AdminListaTexts;
  readonly estados: Readonly<Record<EstadoTrabajador, string>>;
  readonly tipos: Readonly<Record<TipoTrabajador, string>>;
  readonly niveles: Readonly<Record<NivelPeligro, string>>;
  readonly detalle: AdminDetalleTexts;
  readonly form: AdminFormTexts;
  readonly importar: AdminImportarTexts;
  readonly qr: AdminQrTexts;
  readonly peligros: AdminPeligrosTexts;
  readonly contratistas: AdminContratistasTexts;
  readonly contenido: AdminContenidoTexts;
  readonly errores: {
    readonly network: string;
    readonly unavailableTitle: string;
    readonly unavailableMessage: string;
    readonly notFoundTitle: string;
    readonly notFoundMessage: string;
    readonly back: string;
  };
}

/** Gestor de contenido: sub-navegación, estados de versión y editor de evaluaciones. */
export interface AdminContenidoTexts {
  readonly title: string;
  readonly intro: string;
  readonly subnavLabel: string;
  readonly subnav: readonly { readonly id: 'evaluaciones' | 'videos' | 'programas'; readonly label: string; readonly href: string }[];
  readonly soloLectura: string;
  readonly estados: Readonly<Record<EstadoVersion, string>>;
  /** "v{n}". */
  readonly version: string;
  readonly evaluaciones: AdminEvaluacionesTexts;
  readonly videos: AdminVideosTexts;
  readonly programas: AdminProgramasTexts;
}

export interface AdminProgramasTexts {
  readonly title: string;
  readonly intro: string;
  readonly audiencias: Readonly<Record<Audiencia, string>>;
  readonly columnas: { readonly programa: string; readonly audiencia: string; readonly publicada: string; readonly actividades: string; readonly borrador: string };
  readonly sinPublicar: string;
  readonly sinBorrador: string;
  readonly vacio: string;
  readonly volver: string;
  readonly tipos: Readonly<Record<TipoActividad, string>>;
  readonly obligatoria: string;
  readonly opcional: string;
  readonly digital: string;
  readonly acciones: {
    readonly crearBorrador: string;
    readonly publicar: string;
    readonly descartar: string;
    readonly agregar: string;
    readonly subir: string;
    readonly bajar: string;
    readonly editar: string;
    readonly quitar: string;
    readonly ayudas: string;
  };
  readonly sinBorradorAviso: string;
  readonly enBorradorAviso: string;
  readonly seccionVacia: string;
  readonly editarDialog: {
    readonly title: string;
    readonly titulo: string;
    readonly descripcion: string;
    readonly obligatoria: string;
    readonly obligatoriaHint: string;
    readonly curso: string;
    readonly cursoHint: string;
    /** "Video: {video} · Evaluación: {evaluacion}" */
    readonly cursoInfo: string;
    readonly videoPropio: string;
    readonly sinVideo: string;
    /** El módulo usa el video de respaldo del curso (sin un video de Stream listo). */
    readonly videoRespaldo: string;
    readonly sinEvaluacion: string;
    /** "v{n} publicada" */
    readonly evaluacionVersion: string;
    readonly conEvaluacion: string;
    readonly conPeligros: string;
    readonly irVideos: string;
    readonly irEvaluacion: string;
    readonly vigencia: string;
    readonly vigenciaHint: string;
    readonly vigenciaSeguridadSocial: string;
    readonly permiteNoPosee: string;
    readonly permiteNoPoseeHint: string;
    readonly vacunas: string;
    readonly vacunasHint: string;
    readonly dosis: string;
    readonly nombresVacuna: Readonly<Record<VacunaContratista, string>>;
    readonly guardar: string;
    readonly cancelar: string;
  };
  readonly agregarDialog: {
    readonly title: string;
    readonly seccion: string;
    readonly que: string;
    readonly formatos: string;
    readonly requisitos: string;
    readonly nada: string;
    readonly agregar: string;
    readonly cancelar: string;
  };
  readonly quitarDialog: { readonly title: string; readonly message: string; readonly confirmar: string; readonly cancelar: string };
  readonly ayudasDialog: {
    readonly title: string;
    readonly intro: string;
    readonly guardar: string;
    readonly cancelar: string;
    readonly guardado: string;
  };
  readonly publicarDialog: AdminEvaluacionesTexts['publicarDialog'];
  readonly descartarDialog: AdminEvaluacionesTexts['descartarDialog'];
  readonly guardado: string;
  readonly publicado: string;
}

export interface AdminVideosTexts {
  readonly title: string;
  readonly intro: string;
  readonly streamPendiente: string;
  readonly estados: Readonly<Record<EstadoVideo, string>>;
  readonly subir: {
    readonly title: string;
    readonly titulo: string;
    readonly archivo: string;
    /** "MP4, MOV o WebM de hasta {mb} MB." */
    readonly archivoHint: string;
    readonly enviar: string;
    /** "Subiendo… {p} %" */
    readonly progreso: string;
    readonly listo: string;
    readonly muyGrande: string;
    readonly sinArchivo: string;
    readonly fallo: string;
  };
  readonly manual: {
    readonly title: string;
    readonly hint: string;
    readonly titulo: string;
    readonly streamUid: string;
    readonly duracion: string;
    readonly duracionHint: string;
    readonly porcentaje: string;
    readonly enviar: string;
  };
  readonly lista: {
    readonly title: string;
    readonly vacio: string;
    readonly duracion: string;
    readonly sinDuracion: string;
    readonly porcentaje: string;
    readonly guardarPorcentaje: string;
    readonly actualizar: string;
    readonly modulos: string;
    readonly sinModulos: string;
    readonly miniatura: string;
  };
  readonly modulos: {
    readonly title: string;
    readonly intro: string;
    readonly sinVideo: string;
    /** "Video de {modulo}". */
    readonly etiqueta: string;
    readonly asignar: string;
    /** Aviso: el módulo usa el video de respaldo del curso. */
    readonly respaldo: string;
  };
  readonly guardado: string;
}

export interface AdminEvaluacionesTexts {
  readonly title: string;
  readonly intro: string;
  readonly columnas: { readonly curso: string; readonly publicada: string; readonly preguntas: string; readonly borrador: string };
  readonly sinPublicar: string;
  readonly sinBorrador: string;
  readonly abrir: string;
  readonly vacio: string;
  readonly volver: string;
  readonly crearBorrador: string;
  readonly crearBorradorHint: string;
  readonly editandoBorrador: string;
  readonly mostrandoPublicada: string;
  readonly vistaPrevia: string;
  readonly publicar: string;
  readonly descartar: string;
  readonly config: {
    readonly title: string;
    readonly preguntasPorIntento: string;
    readonly notaMinima: string;
    readonly notaMinimaHint: string;
    readonly modoNota: string;
    readonly modos: Readonly<Record<ModoNota, string>>;
    readonly maxIntentos: string;
    readonly orden: string;
    readonly ordenFijo: string;
    readonly ordenAleatorio: string;
    readonly guardar: string;
    readonly puntajeTotal: string;
  };
  readonly preguntas: {
    readonly title: string;
    readonly vacio: string;
    readonly agregar: string;
    readonly editar: string;
    readonly quitar: string;
    readonly subir: string;
    readonly bajar: string;
    /** "{n} pts". */
    readonly puntos: string;
    readonly noCalifica: string;
    readonly correcta: string;
    readonly fija: string;
    readonly quitarConfirm: string;
  };
  readonly tipos: Readonly<Record<TipoPregunta, string>>;
  readonly form: {
    readonly tituloNueva: string;
    readonly tituloEditar: string;
    readonly tipo: string;
    readonly enunciado: string;
    readonly ayuda: string;
    readonly ayudaHint: string;
    readonly califica: string;
    readonly calificaHint: string;
    readonly puntos: string;
    readonly seleccionar: string;
    readonly grupos: string;
    readonly grupoTitulo: string;
    readonly grupoSeleccionar: string;
    readonly agregarGrupo: string;
    readonly quitarGrupo: string;
    readonly opciones: string;
    readonly opcionTexto: string;
    readonly opcionCorrecta: string;
    readonly opcionGrupo: string;
    readonly opcionFija: string;
    readonly agregarOpcion: string;
    readonly quitarOpcion: string;
    readonly abiertaHint: string;
    readonly guardar: string;
    readonly cancelar: string;
  };
  readonly vistaPreviaDialog: {
    readonly title: string;
    /** "Cada intento muestra {n} preguntas ({orden})." */
    readonly intro: string;
    readonly enOrden: string;
    readonly alAzar: string;
    readonly abierta: string;
    readonly cerrar: string;
  };
  readonly publicarDialog: {
    readonly title: string;
    /** "Se publicará la versión {v}; la versión {anterior} pasa a archivada." */
    readonly intro: string;
    readonly introPrimera: string;
    readonly aviso: string;
    readonly agregadas: string;
    readonly quitadas: string;
    readonly modificadas: string;
    readonly configuracion: string;
    readonly sinCambios: string;
    readonly errores: string;
    readonly confirmar: string;
    readonly cancelar: string;
    readonly cargando: string;
  };
  readonly descartarDialog: { readonly title: string; readonly message: string; readonly confirmar: string; readonly cancelar: string };
  readonly guardado: string;
  readonly publicado: string;
}

export interface AdminLoginTexts {
  readonly title: string;
  readonly intro: string;
  readonly emailLabel: string;
  readonly emailHint: string;
  readonly requestCode: string;
  readonly requesting: string;
  readonly codeTitle: string;
  /** "Te enviamos un correo. Ábrelo y toca el enlace, o escribe el código si lo trae." */
  readonly codeSent: string;
  /** "Solo llega si {email} está autorizado…" */
  readonly codeSentNote: string;
  readonly codeLabel: string;
  readonly codeHint: string;
  readonly verify: string;
  readonly verifying: string;
  readonly changeEmail: string;
  readonly resend: string;
  readonly invalidEmail: string;
  readonly invalidCode: string;
}

/** `/admin/auth/confirmar`: canje del enlace del correo. */
export interface AdminConfirmarTexts {
  readonly title: string;
  readonly invalidTitle: string;
  readonly invalidMessage: string;
  readonly blockedTitle: string;
  readonly blockedMessage: string;
  readonly unavailableTitle: string;
  readonly unavailableMessage: string;
  readonly newLink: string;
}

export interface AdminResumenTexts {
  readonly title: string;
  readonly cursoLabel: string;
  /** "{n} actividades". */
  readonly actividades: string;
  readonly sinCurso: string;
  readonly cards: {
    readonly trabajadores: string;
    readonly cumplimiento: string;
    readonly completados: string;
    readonly enProgreso: string;
    readonly sinIniciar: string;
    readonly certificados: string;
  };
  /** "{n} revocados". */
  readonly revocados: string;
  readonly exportCumplimiento: string;
  readonly exportPeligros: string;
  /** SST-FOR-011 en .xlsx (solo el rol SST). */
  readonly exportMatriz: string;
  /** Aviso de transición: "{n} trabajadores sin fecha de expedición…". */
  readonly sinFechaUno: string;
  readonly sinFechaVarios: string;
}

export interface AdminListaTexts {
  readonly title: string;
  readonly nuevo: string;
  readonly importar: string;
  readonly buscarLabel: string;
  readonly buscarPlaceholder: string;
  readonly estadoLabel: string;
  readonly tipoLabel: string;
  /** Filtro: algún formato digital (TH-FOR-011, SST-FOR-057) sin enviar. */
  readonly formatosPendientes: string;
  readonly todos: string;
  readonly filtrar: string;
  readonly limpiar: string;
  readonly columnas: {
    readonly trabajador: string;
    readonly tipo: string;
    readonly estado: string;
    readonly actividades: string;
    readonly video: string;
    readonly evaluacion: string;
    readonly peligros: string;
    readonly certificado: string;
  };
  readonly peligrosSi: string;
  readonly peligrosNo: string;
  readonly revocado: string;
  /** Marca de quien no tiene fecha de expedición (no puede ingresar). */
  readonly sinFecha: string;
  readonly sinFechaTitulo: string;
  readonly vacio: string;
  readonly vacioFiltros: string;
  /** "{desde}–{hasta} de {total}". */
  readonly rango: string;
  readonly anterior: string;
  readonly siguiente: string;
  readonly paginacion: string;
  readonly verDetalle: string;
}

export interface AdminDetalleTexts {
  readonly back: string;
  readonly cedula: string;
  readonly cargo: string;
  readonly tipo: string;
  readonly fechaExpedicion: string;
  readonly sinFecha: string;
  readonly sinDato: string;
  readonly timelineTitle: string;
  readonly actividadesTitle: string;
  /** "{completadas} de {total} completadas". */
  readonly actividadesResumen: string;
  readonly actividadEstados: { readonly completada: string; readonly en_progreso: string; readonly pendiente: string; readonly bloqueada: string };
  /** Respuestas que no se califican solas (SST-FOR-093: 1 y 7): las revisa el responsable SST. */
  readonly revisionTitle: string;
  readonly revisionIntro: string;
  /** "Respondida el {fecha}". */
  readonly revisionFecha: string;
  readonly revisionSinRespuesta: string;
  /** Formatos digitales firmados por el trabajador. */
  readonly formatos: {
    readonly title: string;
    readonly intro: string;
    /** "Enviado el {fecha}". */
    readonly enviado: string;
    readonly pendiente: string;
    readonly sensible: string;
    readonly descargar: string;
    readonly descargando: string;
    /** El rol `consulta` no ve los formatos con datos de salud. */
    readonly soloSst: string;
    readonly hash: string;
  };
  /** Pasos de un módulo (detalle con su fecha). */
  readonly pasosModulo: { readonly video: string; readonly evaluacion: string; readonly peligros: string; readonly asistencia: string };
  readonly timeline: {
    readonly video: string;
    /** "{porcentaje}% visto". */
    readonly videoAvance: string;
    readonly videoCompleto: string;
    readonly videoSinIniciar: string;
    readonly evaluacion: string;
    /** "Intento {n}: {puntaje}/{total}". */
    readonly intento: string;
    readonly intentoAbierto: string;
    readonly aprobado: string;
    readonly reprobado: string;
    readonly archivado: string;
    readonly sinIntentos: string;
    readonly peligros: string;
    readonly peligrosNoAplica: string;
    readonly peligrosPendiente: string;
    /** "{n} peligros · {area} · {actividad}". */
    readonly peligrosResumen: string;
    readonly certificado: string;
    readonly certificadoPendiente: string;
    readonly revocadoEl: string;
  };
  readonly acciones: {
    readonly title: string;
    readonly editar: string;
    readonly reiniciar: string;
    readonly reiniciarHint: string;
    readonly verPdf: string;
    readonly descargarPdf: string;
    readonly revocar: string;
  };
  readonly reiniciarDialog: {
    readonly title: string;
    readonly message: string;
    readonly cancel: string;
    readonly confirm: string;
    readonly done: string;
  };
  readonly revocarDialog: {
    readonly title: string;
    readonly message: string;
    readonly motivoLabel: string;
    readonly motivoHint: string;
    readonly cancel: string;
    readonly confirm: string;
    readonly done: string;
  };
  readonly editarDialog: { readonly title: string; readonly done: string };
  readonly sinCurso: string;
}

export interface AdminFormTexts {
  readonly nuevoTitle: string;
  readonly nuevoIntro: string;
  readonly cedulaLabel: string;
  readonly cedulaHint: string;
  readonly nombreLabel: string;
  readonly cargoLabel: string;
  readonly tipoLabel: string;
  readonly optional: string;
  readonly guardar: string;
  readonly guardando: string;
  readonly cancelar: string;
  readonly requerido: string;
  readonly cedulaInvalida: string;
  readonly fechaLabel: string;
  readonly fechaHint: string;
  readonly fechaIncompleta: string;
  readonly fechaInvalida: string;
  readonly creado: string;
}

export interface AdminImportarTexts {
  readonly title: string;
  readonly intro: string;
  readonly plantilla: string;
  readonly plantillaNombre: string;
  /** Contenido de la plantilla (encabezado + ejemplos). */
  readonly plantillaCsv: string;
  readonly archivoLabel: string;
  readonly archivoHint: string;
  readonly importar: string;
  readonly importando: string;
  readonly cerrar: string;
  /** "{creados} creados · {actualizados} actualizados · {errores} con error". */
  readonly resultado: string;
  readonly erroresTitle: string;
  readonly fila: string;
  readonly cedula: string;
  readonly mensaje: string;
  readonly archivoGrande: string;
  readonly sinArchivo: string;
}

export interface AdminQrTexts {
  readonly title: string;
  readonly intro: string;
  readonly alt: string;
  readonly copiar: string;
  readonly copiado: string;
  readonly descargarSvg: string;
  readonly descargarPng: string;
  readonly cerrar: string;
}

export interface AdminPeligrosTexts {
  readonly title: string;
  readonly intro: string;
  /** "{n} reportes". */
  readonly totalReportes: string;
  readonly consolidadoTitle: string;
  readonly columnas: {
    readonly peligro: string;
    readonly conteo: string;
    readonly niveles: string;
    readonly predominante: string;
  };
  readonly reportesTitle: string;
  readonly reportesColumnas: {
    readonly trabajador: string;
    readonly area: string;
    readonly peligros: string;
    readonly nivelMaximo: string;
    readonly fecha: string;
  };
  readonly vacio: string;
  readonly export: string;
}

/** Pestaña Contratistas (0014): lista con semáforo, detalle con revisión de documentos y certificado de ingreso. */
export interface AdminContratistasTexts {
  readonly title: string;
  readonly intro: string;
  readonly sinPrograma: string;
  readonly exportar: string;
  readonly kpis: {
    readonly total: string;
    readonly certificados: string;
    readonly listos: string;
    readonly enRevision: string;
    readonly conNovedades: string;
    readonly porVencer: string;
  };
  readonly alertas: {
    readonly title: string;
    readonly certificado: string;
    readonly seguridadSocial: string;
    /** `{dias}`: faltan; negativo → `vencido`. */
    readonly faltan: string;
    readonly hoy: string;
    readonly vencido: string;
  };
  readonly filtros: {
    readonly buscar: string;
    readonly buscarPlaceholder: string;
    readonly empresa: string;
    readonly estado: string;
    readonly todas: string;
    readonly todos: string;
    readonly conNovedades: string;
    readonly filtrar: string;
    readonly limpiar: string;
  };
  readonly vacio: string;
  readonly vacioFiltros: string;
  readonly columnas: Readonly<Record<'contratista' | 'empresa' | 'estado' | 'certificado', string>> & {
    readonly requisitos: Readonly<Record<ColumnaContratista, string>>;
  };
  readonly estados: Readonly<Record<EstadoContratista, string>>;
  readonly semaforos: Readonly<Record<Semaforo, string>>;
  readonly novedades: string;
  readonly venceEl: string;
  readonly verDetalle: string;
  readonly detalle: AdminContratistaDetalleTexts;
}

export interface AdminContratistaDetalleTexts {
  readonly back: string;
  readonly sinEmpresa: string;
  readonly evaluacionTitle: string;
  readonly evaluacionAprobada: string;
  readonly evaluacionPendiente: string;
  readonly intentos: string;
  readonly requisitosTitle: string;
  readonly requisitosIntro: string;
  /** Rol consulta: ve el estado, sin soportes ni acciones (son del responsable SST). */
  readonly soloLectura: string;
  readonly nombres: Readonly<Record<RequisitoContratista, string>>;
  readonly estados: Readonly<Record<EstadoRequisito, string>>;
  readonly estadosVacuna: Readonly<Record<EstadoVacuna, string>>;
  readonly dosis: string;
  readonly aplicada: string;
  readonly vigenteHasta: string;
  readonly sinArchivos: string;
  readonly ver: string;
  readonly abriendo: string;
  readonly novedad: string;
  readonly novedadSinMotivo: string;
  readonly novedadAceptada: string;
  readonly rechazoAnterior: string;
  readonly aprobar: string;
  readonly rechazar: string;
  readonly aceptarNovedad: string;
  readonly motivoLabel: string;
  readonly motivoHint: string;
  readonly confirmarRechazo: string;
  readonly cancelar: string;
  readonly toastAprobado: string;
  readonly toastRechazado: string;
  readonly toastNovedad: string;
  readonly certificadoTitle: string;
  readonly certificadoIntro: string;
  readonly faltan: string;
  readonly vigenciaLabel: string;
  /** `{n}` meses. */
  readonly vigenciaOpcion: string;
  readonly generar: string;
  /** Botón deshabilitado: `{n}` requisitos pendientes (evaluación, formatos y documentos). */
  readonly generarBloqueado: string;
  /** Certificado vencido o revocado: el anterior queda archivado (histórico) y se emite uno nuevo. */
  readonly renovarTitle: string;
  readonly renovar: string;
  readonly generando: string;
  readonly toastGenerado: string;
  readonly codigo: string;
  readonly emitido: string;
  readonly vence: string;
  readonly noVigente: string;
  readonly revocado: string;
  readonly descargar: string;
  readonly verPdf: string;
  readonly correoTitle: string;
  readonly correoLabel: string;
  readonly correoHint: string;
  readonly enviar: string;
  readonly enviando: string;
  readonly correoPendiente: string;
  readonly toastEnviado: string;
  readonly correoInvalido: string;
  readonly networkError: string;
}
