import type { ConceptoMedico, EstadoRequisito, MetadatosARL, RequisitoContratista, TipoArchivoDocumento } from '@volador/shared';
import type { Certificado } from './certificados.ts';

/** Empresa contratista (0012). */
export interface EmpresaContratista {
  readonly id: string;
  readonly nombre: string;
  readonly nit: string;
}

export interface EmpresasContratistasRepository {
  /** Crea las que no existen (por NIT) y devuelve el id de cada NIT. El nombre de una existente no cambia. */
  asegurar(empresaId: string, empresas: readonly Omit<EmpresaContratista, 'id'>[]): Promise<ReadonlyMap<string, string>>;
  listar(empresaId: string): Promise<readonly EmpresaContratista[]>;
  /** Empresa contratista de la persona (`null` si no tiene). */
  findDeTrabajador(trabajadorId: string): Promise<EmpresaContratista | null>;
}

// ── Requisitos documentales del contratista (0013) ──────────────────────────────────────────────────────────

export interface RequisitoRegistro {
  readonly trabajadorId: string;
  readonly requisito: RequisitoContratista;
  readonly estado: EstadoRequisito;
  /** `aaaa-mm-dd`: último día de vigencia, si el documento vence. */
  readonly fechaVigencia: string | null;
  readonly noPoseeMotivo: string | null;
  /** ISO 8601: cuándo declaró "No poseo este documento". */
  readonly novedadAt: string | null;
  readonly novedadAceptadaAt: string | null;
  readonly rechazoMotivo: string | null;
  readonly revisadoAt: string | null;
  readonly enviadoAt: string | null;
  readonly updatedAt: string;
}

/** Columnas que cambian en un requisito (las omitidas no se tocan). */
export interface CambioRequisito {
  readonly estado?: EstadoRequisito;
  readonly fechaVigencia?: string | null;
  readonly noPoseeMotivo?: string | null;
  readonly novedadAt?: string | null;
  readonly novedadAceptadaAt?: string | null;
  readonly novedadAceptadaPor?: string | null;
  readonly rechazoMotivo?: string | null;
  readonly revisadoAt?: string | null;
  readonly revisadoPor?: string | null;
  readonly enviadoAt?: string | null;
}

/** Datos del soporte (0036): solo el certificado de ARL y el concepto de aptitud médica (dato de salud). */
export type MetadatosArchivo =
  ({ readonly requisito: 'arl_afiliacion' } & MetadatosARL) | ({ readonly requisito: 'aptitud_medica' } & ConceptoMedico);

export interface ArchivoContratista {
  readonly id: string;
  readonly trabajadorId: string;
  readonly requisito: RequisitoContratista;
  readonly dosis: number | null;
  /** `aaaa-mm-dd`: fecha de aplicación de la dosis. */
  readonly fechaDosis: string | null;
  readonly path: string;
  readonly mime: TipoArchivoDocumento;
  readonly bytes: number;
  readonly sha256: string;
  readonly nombreOriginal: string;
  /** `Idempotency-Key` de la subida (0022): un reintento con la misma clave no crea otro archivo. */
  readonly claveIdempotencia: string | null;
  readonly metadatos: MetadatosArchivo | null;
  readonly createdAt: string;
}

export interface ContratistasRepository {
  listRequisitos(trabajadorId: string): Promise<readonly RequisitoRegistro[]>;
  /** Del más reciente al más antiguo. */
  listArchivos(trabajadorId: string): Promise<readonly ArchivoContratista[]>;
  findArchivo(id: string): Promise<ArchivoContratista | null>;
  /** Crea el requisito si no existía y aplica los cambios (`updated_at` = `ahora`). */
  guardarRequisito(
    trabajadorId: string,
    requisito: RequisitoContratista,
    cambios: CambioRequisito,
    ahora: string,
  ): Promise<RequisitoRegistro>;
  /** `'clave_duplicada'`: otra petición con la misma clave de idempotencia ya creó su archivo (carrera). */
  crearArchivo(archivo: Omit<ArchivoContratista, 'id' | 'createdAt'>): Promise<ArchivoContratista | 'clave_duplicada'>;
  /** Bucket privado `contratistas` (sin sobrescribir: cada subida usa un path nuevo). */
  subirArchivo(path: string, contenido: Uint8Array, mime: TipoArchivoDocumento): Promise<void>;
  /** Quita del bucket un objeto que no llegó a registrarse (carrera de idempotencia). Sin error si falla. */
  descartarArchivo(path: string): Promise<void>;
  descargarArchivo(path: string): Promise<Uint8Array | null>;
  // ── Panel admin (0014) ──
  /** Contratistas de la empresa (tipo `Contratista`) con su empresa contratista, por nombre. */
  listContratistasEmpresa(empresaId: string): Promise<readonly ContratistaBase[]>;
  /** Requisitos de todos los contratistas de la empresa. */
  listRequisitosEmpresa(empresaId: string): Promise<readonly RequisitoRegistro[]>;
  /** Clase de riesgo del certificado de ARL más reciente de cada contratista de la empresa (por trabajador). */
  listClasesRiesgoEmpresa(empresaId: string): Promise<ReadonlyMap<string, number>>;
  /** Certificados de cualquier versión del programa de contratistas de la empresa (0016). */
  listCertificadosContratistas(empresaId: string): Promise<readonly Certificado[]>;
  /** Respuestas de contratistas a esos formatos (de la empresa: los formatos son por empresa). Paginadas. */
  listFormatosEnviados(formatoIds: readonly string[]): Promise<readonly { readonly trabajadorId: string; readonly formatoId: string }[]>;
}

export interface ContratistaBase {
  readonly id: string;
  readonly cedula: string;
  readonly nombre: string;
  readonly cargo: string | null;
  readonly empresaContratista: { readonly id: string; readonly nombre: string; readonly nit: string } | null;
}
