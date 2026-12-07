/** Constantes y tipos compartidos por los casos de uso de contratistas del panel. */
import type {
  Actividad,
  ColumnaContratista,
  EstadoContratista,
  ReglaRequisito,
  RequisitoContratista,
  Semaforo,
} from '@volador/shared';
import type { ProgramaEmpresa } from '../puertos/programa.ts';
import { fechaBogota } from '../dominio/certificados.ts';

export const COLUMNA_DE: Readonly<Record<RequisitoContratista, ColumnaContratista>> = {
  cedula: 'cedula',
  seguridad_social: 'seguridad_social',
  entrega_epp: 'entrega_epp',
  induccion_empresa: 'induccion_empresa',
  vacuna_tetano: 'vacunas',
  vacuna_hepatitis_b: 'vacunas',
  vacuna_fiebre_amarilla: 'vacunas',
};

export const ETIQUETA_SEMAFORO: Readonly<Record<Semaforo, string>> = {
  ok: 'Aprobado',
  revision: 'En revisión',
  alerta: 'Rechazado / novedad',
  pendiente: 'Pendiente',
};
export const ETIQUETA_ESTADO: Readonly<Record<EstadoContratista, string>> = {
  pendiente: 'Pendiente',
  en_revision: 'En revisión',
  listo: 'Listo para certificar',
  certificado: 'Certificado vigente',
  vencido: 'Certificado no vigente',
};

export const ahoraHoy = (ahora: () => Date) => fechaBogota(ahora());

/** Claves estables (iguales en todas las versiones) de esas actividades. */
export function clavesDe(info: Contexto, actividadIds: readonly string[]): string[] {
  return actividadIds.flatMap((id) => {
    const clave = info.programa.claves[id];
    return clave ? [clave] : [];
  });
}

export interface Contexto {
  readonly programa: ProgramaEmpresa;
  readonly actividades: readonly Actividad[];
  readonly cursoId: string | null;
  readonly evaluacionActividadId: string | null;
  readonly requisitos: readonly RequisitoContratista[];
  /** Reglas de cada requisito según la versión (dosis, vigencia, "No poseo"). */
  readonly reglas: ReadonlyMap<RequisitoContratista, ReglaRequisito>;
  readonly formatoActividades: readonly Extract<Actividad, { tipo: 'formato' }>[];
  /** Formatos digitales que exige el certificado de ingreso (todos los del programa). */
  readonly formatosRequeridos: readonly { readonly formatoId: string; readonly codigo: string }[];
}
