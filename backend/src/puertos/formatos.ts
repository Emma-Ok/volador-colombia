import type { DatosFormato, EsquemaFormato, ModalidadVinculacion } from '@volador/shared';

// ── Formatos digitales (0010) ────────────────────────────────────────────────────────────────────────────────

/** Formato de la empresa con su esquema (validado al leerlo). */
export interface FormatoDefinicion {
  readonly id: string;
  readonly empresaId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly proceso: string;
  readonly version: string;
  readonly fechaVersion: string;
  readonly esquema: EsquemaFormato;
}

/** Respuesta enviada (inmutable: un trigger impide editarla o borrarla). */
export interface RespuestaFormato {
  readonly id: string;
  readonly trabajadorId: string;
  readonly formatoId: string;
  readonly datos: DatosFormato;
  /** `null` en los formatos sin firma (la encuesta sociodemográfica). */
  readonly firmaPath: string | null;
  /** `trazo` (recuadro) o `escrita` (nombre escrito). Lo firmado antes de la 0042 es `trazo`. */
  readonly firmaTipo: 'trazo' | 'escrita';
  readonly pdfPath: string;
  readonly enviadoAt: string;
  /** SHA-256 (hex) del PDF guardado. */
  readonly hashSha256: string;
}

export interface NuevaRespuestaFormato {
  readonly trabajadorId: string;
  readonly formatoId: string;
  /** Versión del programa con la que se envió (0016). */
  readonly programaId?: string | null;
  readonly datos: DatosFormato;
  readonly firmaPath: string | null;
  readonly firmaTipo?: 'trazo' | 'escrita';
  /** Nombre aceptado como firma (solo la escrita). */
  readonly firmaNombre?: string | null;
  readonly pdfPath: string;
  readonly enviadoAt: string;
  /** HMAC-SHA256 (hex) de la IP: trazabilidad sin guardar la IP. */
  readonly ipHash: string;
  readonly userAgent: string | null;
  readonly hashSha256: string;
}

export type TipoArchivoFormato = 'application/pdf' | 'image/png';

/**
 * Perfil laboral (0010–0011): prellena y bloquea los formatos. Lo que falta lo diligencia el trabajador y queda
 * guardado la primera vez (nunca se sobrescribe desde un formato).
 */
export interface PerfilLaboral {
  readonly modalidad: ModalidadVinculacion | null;
  readonly tipoDocumento: string | null;
  readonly area: string | null;
  readonly sede: string | null;
  /** `aaaa-mm-dd`. */
  readonly fechaIngreso: string | null;
  readonly relacionLaboral: string | null;
  readonly formaVinculacion: string | null;
}

export const PERFIL_LABORAL_VACIO: PerfilLaboral = {
  modalidad: null,
  tipoDocumento: null,
  area: null,
  sede: null,
  fechaIngreso: null,
  relacionLaboral: null,
  formaVinculacion: null,
};

export interface TrabajadorConPerfil {
  readonly id: string;
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly perfil: PerfilLaboral;
}

export interface FormatosRepository {
  /** Formato de la empresa (`null` si no existe, es de otra empresa o su esquema no es válido). */
  findFormato(id: string, empresaId: string): Promise<FormatoDefinicion | null>;
  findRespuesta(trabajadorId: string, formatoId: string): Promise<RespuestaFormato | null>;
  /** Formatos enviados por el trabajador (para el estado del programa). */
  listEnviados(trabajadorId: string): Promise<readonly { readonly formatoId: string; readonly enviadoAt: string }[]>;
  /** `duplicada` si ya había una (`unique (trabajador_id, formato_id)`). */
  crearRespuesta(nueva: NuevaRespuestaFormato): Promise<RespuestaFormato | 'duplicada'>;
  /** Perfil laboral del trabajador (lo que aún no tiene, `null`). */
  findPerfilLaboral(trabajadorId: string): Promise<PerfilLaboral>;
  /** Guarda solo los datos que el perfil aún no tenía (la primera vez que el trabajador los diligencia). */
  completarPerfilLaboral(trabajadorId: string, datos: Partial<PerfilLaboral>): Promise<void>;
  /** Respuestas del trabajador a los formatos de su empresa, por código (prellenado cruzado). */
  respuestasPorCodigo(trabajadorId: string, empresaId: string): Promise<ReadonlyMap<string, DatosFormato>>;
  /** Formato activo de la empresa por código (`null` si no existe o su esquema no es válido). */
  findFormatoPorCodigo(empresaId: string, codigo: string): Promise<FormatoDefinicion | null>;
  /** Respuestas de un formato (la matriz sociodemográfica). */
  listRespuestasDeFormato(formatoId: string): Promise<readonly { readonly trabajadorId: string; readonly datos: DatosFormato }[]>;
  /** Trabajadores (no contratistas) de la empresa con su perfil laboral, por nombre (una fila de la matriz cada uno). */
  listTrabajadoresConPerfil(empresaId: string): Promise<readonly TrabajadorConPerfil[]>;
  /** Bucket privado `formatos` (sin sobrescribir: cada envío usa un path nuevo). */
  subirArchivo(path: string, contenido: Uint8Array, tipo: TipoArchivoFormato): Promise<void>;
  descargarArchivo(path: string): Promise<Uint8Array | null>;
}
