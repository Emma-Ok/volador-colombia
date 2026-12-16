import type { ContratistasAdmin, EstadoDosis, EstadoVacuna } from '@volador/shared';
import type { ColumnaContratista, EstadoContratista, EstadoRequisito, RequisitoContratista, Semaforo } from '@volador/shared/reglas';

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
  readonly alertas: Readonly<Record<ContratistasAdmin['alertas'][number]['tipo'], string>> & {
    readonly title: string;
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
  /** `{n}` documentos por subir o corregir. */
  readonly documentosPendientes: string;
  /** `{clase}` en romanos. */
  readonly claseRiesgo: string;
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
  /** Ficha de una persona retirada. */
  readonly soloLecturaRetirado: string;
  readonly nombres: Readonly<Record<RequisitoContratista, string>>;
  readonly estados: Readonly<Record<EstadoRequisito, string>>;
  /** Vacunas, dosis por dosis (0037). */
  readonly vacunas: {
    readonly estados: Readonly<Record<EstadoVacuna, string>>;
    readonly estadosDosis: Readonly<Record<EstadoDosis, string>>;
    /** Primera dosis sin carné. */
    readonly sinCargar: string;
    /** `{estado}` y `{fecha}` desde la que le toca la dosis. */
    readonly desde: string;
    /** Rol consulta. */
    readonly soloEstado: string;
    /** `{n}` y `{vacuna}`. */
    readonly rechazarTitulo: string;
    readonly rechazarAyuda: string;
    readonly rechazarConfirmar: string;
    readonly toastAprobada: string;
    readonly toastRechazada: string;
  };
  readonly dosis: string;
  readonly aplicada: string;
  readonly vigenteHasta: string;
  readonly sinArchivos: string;
  /** Rol consulta, en un requisito sensible: en lugar de los archivos. */
  readonly soloSst: string;
  /** `{clase}` en romanos (encabezado de la ficha). */
  readonly claseRiesgo: string;
  readonly claseExpedida: string;
  /** `{documentos}`: nombres separados por coma. */
  readonly documentosPendientes: string;
  readonly verConcepto: string;
  readonly ocultarConcepto: string;
  readonly examen: string;
  readonly conceptoRestringe: string;
  readonly autorizacion: string;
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
