import type { Audiencia, EstadoVersion, EstadoVideo, ModoNota, TipoActividad, TipoPregunta, VacunaId } from '@volador/shared/reglas';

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
  /** Asignación masiva de la inducción publicada (0040). `{n}` = personas inscritas. */
  readonly asignar: { readonly boton: string; readonly confirmar: string; readonly hecho: string; readonly nadie: string };
  readonly title: string;
  readonly intro: string;
  readonly audiencias: Readonly<Record<Audiencia, string>>;
  readonly columnas: {
    readonly programa: string;
    readonly audiencia: string;
    readonly publicada: string;
    readonly actividades: string;
    readonly borrador: string;
  };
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
    /** ARL y aptitud médica: la vigencia cuenta desde la fecha del documento. */
    readonly vigenciaDesdeDocumento: string;
    readonly permiteNoPosee: string;
    readonly permiteNoPoseeHint: string;
    readonly vacunas: string;
    readonly vacunasHint: string;
    readonly dosis: string;
    readonly nombresVacuna: Readonly<Record<VacunaId, string>>;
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
