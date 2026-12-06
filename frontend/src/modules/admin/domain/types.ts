import type { EstadoTrabajador, NivelPeligro, TipoTrabajador } from '@volador/shared/reglas';

/** Textos del panel admin del responsable SST (`/admin`). */
export interface AdminContent {
  readonly routes: {
    readonly inicio: string;
    readonly ingresar: string;
    readonly trabajadorBase: string;
    readonly nuevo: string;
    readonly peligros: string;
  };
  readonly meta: { readonly title: string; readonly description: string };
  readonly nav: { readonly label: string; readonly resumen: string; readonly peligros: string };
  readonly shell: {
    readonly logout: string;
    readonly qrButton: string;
    readonly sessionExpired: string;
  };
  readonly login: AdminLoginTexts;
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
  readonly errores: {
    readonly network: string;
    readonly unavailableTitle: string;
    readonly unavailableMessage: string;
    readonly notFoundTitle: string;
    readonly notFoundMessage: string;
    readonly back: string;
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
  /** "Si {email} está autorizado, te enviamos un código." */
  readonly codeSent: string;
  readonly codeLabel: string;
  readonly codeHint: string;
  readonly verify: string;
  readonly verifying: string;
  readonly changeEmail: string;
  readonly resend: string;
  readonly invalidEmail: string;
  readonly invalidCode: string;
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
}

export interface AdminListaTexts {
  readonly title: string;
  readonly nuevo: string;
  readonly importar: string;
  readonly buscarLabel: string;
  readonly buscarPlaceholder: string;
  readonly estadoLabel: string;
  readonly tipoLabel: string;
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
  readonly sinDato: string;
  readonly timelineTitle: string;
  readonly actividadesTitle: string;
  /** "{completadas} de {total} completadas". */
  readonly actividadesResumen: string;
  readonly actividadEstados: { readonly completada: string; readonly en_progreso: string; readonly pendiente: string; readonly bloqueada: string };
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
