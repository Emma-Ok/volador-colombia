import type { FiltroEstadoTrabajador, NivelPeligro, TipoTrabajador } from '@volador/shared/reglas';
import type { AdminContenidoTexts } from './types/contenido';
import type { AdminContratistasTexts } from './types/contratistas';
export type * from './types/contenido';
export type * from './types/contratistas';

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
    /** 403 del panel para quien tiene sesión de trabajador y no la del panel (el middleware reescribe aquí). */
    readonly sinPermiso: string;
    /** Recorrido del trabajador (salida de la página 403). */
    readonly recorrido: string;
    /** Bandeja de notificaciones del admin y configuración de las reglas (solo rol sst). */
    readonly notificaciones: string;
    readonly configNotificaciones: string;
    /** Reportes de actos y condiciones inseguras, y su configuración (categorías y canal). */
    readonly reportes: string;
    readonly configReportes: string;
    /** Logo, firmas y cargos de los certificados (solo rol sst). */
    readonly configEmpresa: string;
    /** Recordatorios, vigencia de los certificados y reinducción (solo rol sst). */
    readonly configPlazos: string;
  };
  readonly meta: { readonly title: string; readonly description: string };
  readonly nav: {
    readonly label: string;
    readonly resumen: string;
    readonly peligros: string;
    readonly contratistas: string;
    readonly contenido: string;
    readonly reportes: string;
    readonly empresa: string;
    readonly plazos: string;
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
  readonly estados: Readonly<Record<FiltroEstadoTrabajador, string>>;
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
  readonly sinPermiso: {
    readonly title: string;
    readonly message: string;
    readonly ingresar: string;
    readonly volver: string;
  };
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
  /** Aviso junto al código: la sesión queda abierta 24 h en este equipo. */
  readonly sessionNotice: string;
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
  /** Etiqueta del programa de los contratistas (junto al de los trabajadores). */
  readonly programaContratistasLabel: string;
  readonly cards: {
    /** Total de personas (trabajadores + contratistas). */
    readonly personas: string;
    readonly cumplimiento: string;
    readonly completados: string;
    readonly enProgreso: string;
    readonly sinIniciar: string;
    readonly porVencer: string;
    readonly vencidos: string;
    readonly certificados: string;
  };
  /** Enlace de una tarjeta a la lista filtrada: "Ver {estado}". */
  readonly verEnLista: string;
  /** "{n} revocados". */
  readonly revocados: string;
  /** Tabla con los mismos conteos separados por tipo. */
  readonly porTipo: {
    readonly title: string;
    readonly columnas: {
      readonly tipo: string;
      readonly personas: string;
      readonly cumplimiento: string;
      readonly completados: string;
      readonly enProgreso: string;
      readonly sinIniciar: string;
      readonly vencidos: string;
      readonly certificados: string;
    };
  };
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
  /** Nombre accesible de la barra de filtros. */
  readonly filtrosLabel: string;
  /** Nombre accesible y texto de ejemplo del buscador. */
  readonly buscarLabel: string;
  readonly estadoLabel: string;
  readonly tipoLabel: string;
  /** Filtro: algún formato digital (TH-FOR-011, SST-FOR-057) sin enviar. */
  readonly formatosPendientes: string;
  readonly incluirPrueba: string;
  readonly induccionLabel: string;
  readonly induccionOpciones: Readonly<Record<'asignada' | 'sin_asignar' | 'pendiente' | 'completada', string>>;
  readonly todos: string;
  readonly limpiar: string;
  /** Botón que abre el panel de filtros: "Filtros" y, con alguno aplicado, "Filtros ({n})". */
  readonly filtros: string;
  readonly filtrosConteo: string;
  readonly filtrosTitulo: string;
  readonly filtrosIntro: string;
  readonly aplicar: string;
  /** "Limpiar" dentro del panel (quita los filtros, no el buscador). */
  readonly limpiarPanel: string;
  /** Nombre accesible de la fila de chips. */
  readonly filtrosActivos: string;
  /** Nombre accesible de la X de un chip ("Quitar filtro: {filtro}"). */
  readonly quitarFiltro: string;
  /** Aviso tras crear a alguien desde el modal ("{nombre} quedó registrado."). */
  readonly creado: string;
  readonly contadorUno: string;
  /** "{n} personas". */
  readonly contadorVarios: string;
  readonly errorLista: string;
  readonly reintentar: string;
  readonly columnas: {
    readonly trabajador: string;
    readonly tipo: string;
    /** Empresa contratista (solo contratistas). */
    readonly empresa: string;
    /** Fecha de alta en el portal. */
    readonly registro: string;
    readonly estado: string;
    readonly actividades: string;
    readonly video: string;
    readonly evaluacion: string;
    readonly peligros: string;
    readonly certificado: string;
  };
  /** Nombre accesible del "—" de la columna Empresa (un trabajador no tiene empresa contratista). */
  readonly sinEmpresa: string;
  /** "Registro {fecha}" (filas apiladas del celular). */
  readonly registradoEl: string;
  readonly peligrosSi: string;
  readonly peligrosNo: string;
  readonly revocado: string;
  /** "Vence {fecha}" / "Venció {fecha}". */
  readonly venceEl: string;
  readonly vencioEl: string;
  /** Desde el segundo ciclo. */
  readonly reinduccion: string;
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
  readonly actividadEstados: {
    readonly completada: string;
    readonly en_progreso: string;
    readonly pendiente: string;
    readonly bloqueada: string;
  };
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
    /** Cómo firmó la persona. */
    readonly firmaTrazada: string;
    readonly firmaEscrita: string;
  };
  /** Pasos de un módulo (detalle con su fecha). */
  readonly pasosModulo: {
    readonly video: string;
    readonly evaluacion: string;
    readonly peligros: string;
    readonly asistencia: string;
    readonly asistenciaFormulario: string;
  };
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
    readonly venceEl: string;
    readonly vencioEl: string;
    readonly anteriores: string;
    /** "Ver PDF de {codigo}". */
    readonly verAnterior: string;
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
  /** Al rol consulta, que no puede registrar personas. */
  readonly soloSst: string;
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
