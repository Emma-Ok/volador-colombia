import type { CategoriaPeligro, DatosPersonaPeligros, NivelPeligro } from '@volador/shared';

// ── Fase 3: identificación de peligros ──────────────────────────────────────────────────────────────────────

export interface PeligroCatalogo {
  readonly id: string;
  readonly categoria: CategoriaPeligro;
  readonly nombre: string;
  readonly orden: number | null;
}

export interface ItemIdentificacion {
  readonly peligroId: string;
  readonly descripcion: string | null;
  readonly nivelPercibido: NivelPeligro;
  readonly controlSugerido: string | null;
}

export interface NuevaIdentificacion {
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly area: string;
  readonly actividad: string;
  readonly observaciones: string | null;
  readonly items: readonly ItemIdentificacion[];
  /** Modo `abierta` (0041): las tres respuestas y los datos de la persona al enviar (snapshot). */
  readonly respuestas?: Readonly<Record<string, string>>;
  readonly datosPersona?: DatosPersonaPeligros;
}

export interface ItemIdentificacionGuardado extends ItemIdentificacion {
  readonly categoria: CategoriaPeligro;
  readonly peligro: string;
}

export interface IdentificacionGuardada {
  readonly id: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly area: string;
  readonly actividad: string;
  readonly observaciones: string | null;
  readonly createdAt: string;
  readonly items: readonly ItemIdentificacionGuardado[];
  readonly respuestas: Readonly<Record<string, string>> | null;
  readonly datosPersona: DatosPersonaPeligros | null;
}

/** Identificación con los datos del trabajador (consolidado y exportación del admin). */
export interface IdentificacionConTrabajador extends IdentificacionGuardada {
  readonly trabajador: { readonly nombre: string; readonly cedula: string; readonly cargo: string | null };
}

export interface PeligrosRepository {
  /** Catálogo activo, ordenado por categoría y `orden`. */
  listCatalogoActivo(): Promise<readonly PeligroCatalogo[]>;
  findIdentificacion(trabajadorId: string, cursoId: string): Promise<IdentificacionGuardada | null>;
  /** Guarda la identificación con sus ítems. `null` si ya existía una (`unique (trabajador_id, curso_id)`). */
  crearIdentificacion(nueva: NuevaIdentificacion): Promise<IdentificacionGuardada | null>;
  /** Identificaciones del curso de los trabajadores de la empresa, de la más reciente a la más antigua. */
  listIdentificaciones(empresaId: string, cursoId: string): Promise<readonly IdentificacionConTrabajador[]>;
}
