import type {
  AjusteCanal,
  CanalReporte,
  CategoriaReporte,
  ContadoresReportes,
  EstadoReporte,
  FiltrosReportes,
  ResponsableReporte,
  TipoFotoReporte,
  TipoReporte,
  TipoTrabajador,
} from '@volador/shared';

/** Reporte guardado (`reportes_condicion`) con el nombre de su categoría. */
export interface ReporteRegistro {
  readonly id: string;
  readonly empresaId: string;
  readonly consecutivo: string;
  readonly trabajadorId: string;
  readonly tipo: TipoReporte;
  readonly categoriaId: string;
  readonly categoria: string;
  readonly lugar: string;
  readonly sede: string | null;
  readonly descripcion: string;
  readonly fotoPath: string | null;
  readonly fotoMime: TipoFotoReporte | null;
  readonly fotoClave: string | null;
  readonly estado: EstadoReporte;
  readonly responsableAdminId: string | null;
  readonly accionCorrectiva: string | null;
  readonly fechaCompromiso: string | null;
  readonly cerradoEn: string | null;
  readonly claveIdempotencia: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PersonaReporte {
  readonly id: string;
  readonly nombre: string;
  readonly tipo: TipoTrabajador;
  readonly cargo: string | null;
}

/** Fila del panel: el reporte con la persona que lo hizo y su responsable. */
export interface ReporteConPersona extends ReporteRegistro {
  readonly persona: PersonaReporte;
  readonly responsable: ResponsableReporte | null;
}

export interface NuevoReporte {
  readonly empresaId: string;
  readonly trabajadorId: string;
  readonly tipo: TipoReporte;
  readonly categoriaId: string;
  readonly lugar: string;
  readonly sede: string | null;
  readonly descripcion: string;
  readonly claveIdempotencia: string | null;
}

export interface FotoReporte {
  readonly path: string;
  readonly mime: TipoFotoReporte;
  readonly bytes: number;
  readonly clave: string | null;
}

/** Cambios de la gestión ya validados (`undefined` = sin cambio; `null` = borra el valor). */
export interface CambiosReporte {
  readonly estado?: EstadoReporte;
  readonly responsableAdminId?: string | null;
  readonly accionCorrectiva?: string | null;
  readonly fechaCompromiso?: string | null;
  readonly cerradoEn?: string | null;
}

export type TipoEventoReporte = 'creado' | 'estado' | 'asignacion' | 'gestion' | 'comentario';

export interface NuevoEventoReporte {
  readonly reporteId: string;
  readonly empresaId: string;
  readonly adminId: string | null;
  readonly tipo: TipoEventoReporte;
  readonly comentario: string | null;
  readonly antes: Readonly<Record<string, string | null>> | null;
  readonly despues: Readonly<Record<string, string | null>> | null;
}

export interface EventoReporteRegistro extends NuevoEventoReporte {
  readonly id: string;
  readonly admin: ResponsableReporte | null;
  readonly createdAt: string;
}

/** Empresa a la que pertenece el canal público (por código, sesión o la única que existe). */
export interface EmpresaCanal {
  readonly id: string;
  readonly codigo: string;
}

export interface DatosCategoria {
  readonly nombre: string;
  readonly descripcion: string | null;
}

export interface CambiosCategoria {
  readonly nombre?: string | undefined;
  readonly descripcion?: string | null | undefined;
  readonly activa?: boolean | undefined;
}

/** Catálogo de categorías y ajuste del canal de reporte. */
export interface ReportesConfigRepository {
  /** Todas las de la empresa, por `orden` y nombre. */
  listCategorias(empresaId: string): Promise<CategoriaReporte[]>;
  /** `nombre_duplicado` si ya hay una con ese nombre en la empresa. */
  crearCategoria(empresaId: string, datos: DatosCategoria, orden: number): Promise<CategoriaReporte | 'nombre_duplicado'>;
  actualizarCategoria(
    empresaId: string,
    id: string,
    cambios: CambiosCategoria,
    updatedAt: string,
  ): Promise<CategoriaReporte | 'nombre_duplicado' | null>;
  /** Nuevo `orden` (1, 2, …) según la posición en `ids`. */
  ordenarCategorias(empresaId: string, ids: readonly string[], updatedAt: string): Promise<void>;
  /** `null` si la empresa no tiene fila de ajustes (anterior a la 0029: `asegurarPorDefecto`). */
  findCanal(empresaId: string): Promise<AjusteCanal | null>;
  guardarCanal(empresaId: string, canal: CanalReporte, url: string | null, adminId: string, updatedAt: string): Promise<AjusteCanal>;
  /** Categorías y canal por defecto (función SQL `reportes_por_defecto`, idempotente). */
  asegurarPorDefecto(empresaId: string): Promise<void>;
  findEmpresa(empresaId: string): Promise<EmpresaCanal | null>;
  findEmpresaPorCodigo(codigo: string): Promise<EmpresaCanal | null>;
  /** La empresa si es la única registrada (instalación de una sola empresa); si hay varias, `null`. */
  empresaUnica(): Promise<EmpresaCanal | null>;
}

/** Reportes, su historial y las fotos del bucket privado `reportes`. */
export interface ReportesDatosRepository {
  /** `clave_duplicada` si ese trabajador ya usó la clave (envío repetido): se lee con `findPorClave`. */
  crear(nuevo: NuevoReporte): Promise<ReporteRegistro | 'clave_duplicada'>;
  findPorClave(trabajadorId: string, clave: string): Promise<ReporteRegistro | null>;
  findDeEmpresa(id: string, empresaId: string): Promise<ReporteConPersona | null>;
  /** Los de esa persona, del más reciente al más antiguo. */
  listDeTrabajador(trabajadorId: string, limite: number): Promise<ReporteRegistro[]>;
  /** Solo si aún no tiene foto; `false` si ya tenía una. */
  guardarFoto(id: string, foto: FotoReporte, updatedAt: string): Promise<boolean>;
  /** Optimista: `null` si el reporte cambió después de leerlo (`leido.updatedAt` ya no coincide). */
  actualizar(
    leido: Pick<ReporteRegistro, 'id' | 'empresaId' | 'updatedAt'>,
    cambios: CambiosReporte,
    updatedAt: string,
  ): Promise<ReporteRegistro | null>;
  listar(
    empresaId: string,
    filtros: FiltrosReportes,
    hoy: string,
  ): Promise<{ readonly filas: ReporteConPersona[]; readonly total: number }>;
  contadores(empresaId: string, hoy: string): Promise<ContadoresReportes>;
  sedes(empresaId: string): Promise<string[]>;
  /** Admins sst activos de la empresa (a quienes se puede asignar). */
  listResponsables(empresaId: string): Promise<ResponsableReporte[]>;
  /** Persona que reporta (de la sesión): su sede para prellenar el formulario. */
  sedeDe(trabajadorId: string): Promise<string | null>;
  crearEvento(evento: NuevoEventoReporte): Promise<void>;
  listEventos(reporteId: string): Promise<EventoReporteRegistro[]>;
  subirFoto(path: string, contenido: Uint8Array, mime: TipoFotoReporte): Promise<void>;
  descartarFoto(path: string): Promise<void>;
  descargarFoto(path: string): Promise<Uint8Array | null>;
}

export interface ReportesRepository extends ReportesConfigRepository, ReportesDatosRepository {}
