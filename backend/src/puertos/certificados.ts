import type { ClaseCertificado } from '@volador/shared';
import type { RutasMarca } from './marca.ts';

/** Datos de la empresa que van en el certificado. */
export interface EmpresaCertificado {
  readonly id: string;
  readonly nombre: string;
  readonly nit: string | null;
  /** Reemplaza `{proyecto}` en los formularios de asistencia (0034). */
  readonly proyectoNombre: string;
  readonly responsableSst: string | null;
  readonly representanteLegal: string | null;
  readonly responsableSstCargo: string | null;
  readonly representanteLegalCargo: string | null;
  /** Rutas actuales en el bucket `empresa-marca` (0030). */
  readonly imagenes: RutasMarca;
  /** Vigencia de los certificados que se emitan (`empresa_ajustes`, 0032). */
  readonly vigenciaMeses: number;
}

export interface TrabajadorCertificado {
  readonly id: string;
  readonly empresaId: string;
  readonly nombre: string;
  readonly cedula: string;
  readonly cargo: string | null;
  readonly tipo: string | null;
  /** `aaaa-mm-dd` o `null`. Nunca entra al snapshot del certificado ni a las exportaciones. */
  readonly fechaExpedicion: string | null;
  /** Empresa de la que viene (la contratista, la de origen o la que escribió); `null` si no la tiene. */
  readonly empresaOrigen?: string | null | undefined;
}

/**
 * Snapshot inmutable guardado en `certificados.datos` al emitir: lo que se certificó, aunque después cambien la
 * empresa, el trabajador o el curso. Claves en snake_case, tal como quedan en el jsonb.
 */
export interface DatosCertificado {
  readonly empresa: string;
  readonly nit: string | null;
  readonly nombre: string;
  readonly cedula: string;
  readonly cargo: string | null;
  readonly tipo: string | null;
  readonly curso: string;
  readonly puntaje: number;
  readonly total: number;
  /** Fecha de emisión en America/Bogota, `aaaa-mm-dd`. */
  readonly fecha: string;
  readonly responsable_sst: string | null;
  readonly representante_legal: string | null;
  /** Cargos de los firmantes y rutas de sus imágenes al emitir (0030); no están en los certificados anteriores. */
  readonly responsable_sst_cargo?: string | null | undefined;
  readonly representante_legal_cargo?: string | null | undefined;
  readonly imagenes?: RutasMarca | undefined;
  /** Cambia el texto del certificado ("y participó en la identificación de peligros…"). */
  readonly requiere_peligros: boolean;
  /** Certificado de ingreso de contratistas (0014): cambia el título y el texto del PDF. */
  readonly clase?: ClaseCertificado | undefined;
  readonly empresa_contratista?: string | null | undefined;
  readonly nit_contratista?: string | null | undefined;
  /** Último día de vigencia (`aaaa-mm-dd`). */
  readonly vence_el?: string | null | undefined;
  /** Versiones con las que se completó (0016): del programa y de su evaluación. */
  readonly programa_version?: number | undefined;
  readonly evaluacion_version?: number | null | undefined;
  /** Intensidad horaria de la inducción del trabajador; no está en los certificados anteriores ni en los de ingreso. */
  readonly intensidad_horas?: number | undefined;
  /** Certificado de inducción de trabajadores y contratistas (0040): empresa de la persona (o contratista) y huella SHA-256 del snapshot. */
  readonly empresa_origen?: string | null | undefined;
  readonly hash_sha256?: string | undefined;
}

export interface Certificado {
  readonly id: string;
  readonly codigo: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  /** Programa completado (`null` en los certificados por curso anteriores a la unificación). */
  readonly programaId: string | null;
  readonly intentoId: string;
  readonly emitidoAt: string;
  /** Último día de vigencia; `null` = sin vencimiento. En los anteriores a la 0032, el de `certificado_vencimientos`. */
  readonly venceEl: string | null;
  /** Inducción a la que corresponde: 1 la primera; 2 o más, reinducción. */
  readonly ciclo: number;
  readonly pdfPath: string | null;
  readonly datos: DatosCertificado;
  readonly revocado: boolean;
  readonly revocadoAt: string | null;
  readonly revocadoMotivo: string | null;
  /** Archivado al renovarlo (certificado de ingreso vencido o revocado); `null` = el actual. */
  readonly archivadoAt: string | null;
}

export interface NuevoCertificado {
  /** Aleatorio (`VC-…`); con `prefijoConsecutivo` no se usa: el código sale del consecutivo. */
  readonly codigo?: string;
  readonly trabajadorId: string;
  readonly cursoId: string;
  readonly programaId: string;
  readonly intentoId: string;
  readonly emitidoAt: string;
  readonly venceEl?: string | null;
  readonly datos: DatosCertificado;
  /** Prefijo del consecutivo (`IND`): el código lo asigna la base, sin huecos, en la misma transacción. */
  readonly prefijoConsecutivo?: string;
}

/** Resultado de insertar un certificado (las restricciones únicas resuelven la idempotencia y las colisiones). */
export type CreacionCertificado =
  | { readonly kind: 'creado'; readonly certificado: Certificado }
  /** Ya había uno para el trabajador y el programa (emisión concurrente). */
  | { readonly kind: 'ya_existe' }
  /** El código aleatorio ya estaba en uso: generar otro. */
  | { readonly kind: 'codigo_repetido' };

export interface CertificadosRepository {
  /** Certificado del programa en el ciclo actual de la persona (uno no archivado por trabajador, programa y ciclo). */
  findByTrabajadorPrograma(trabajadorId: string, programaId: string): Promise<Certificado | null>;
  /** Todos los de la persona (también archivados y de ciclos anteriores), del más reciente al más antiguo. */
  listDeTrabajador(trabajadorId: string): Promise<Certificado[]>;
  findByCodigo(codigo: string): Promise<Certificado | null>;
  crear(certificado: NuevoCertificado): Promise<CreacionCertificado>;
  setPdfPath(id: string, pdfPath: string): Promise<void>;
  /** Revoca si no estaba revocado. `false` si ya lo estaba (o lo revocó otra petición a la vez). */
  revocar(id: string, revocadoAt: string, motivo: string): Promise<boolean>;
  /** Archiva (renovación). `false` si ya estaba archivado (o lo archivó otra petición a la vez). */
  archivar(id: string, archivadoAt: string): Promise<boolean>;
}

/** Bucket privado `certificados` de Storage. */
export interface ArchivosRepository {
  subirPdf(path: string, contenido: Uint8Array): Promise<void>;
  /** `null` si el archivo no existe. */
  descargarPdf(path: string): Promise<Uint8Array | null>;
}
