import type { ConfigVacunas, DosisVacuna, EstadoDosis, EstadoVacuna } from '@volador/shared';
import { LIMITES_VACUNAS, VACUNAS, type VacunaId } from '@volador/shared/reglas';
import type { BadgeVariant } from '@core/ui/atoms/Badge';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';
import { formatFecha, formatTemplate } from '@modules/admin/lib/admin';

/** Vacunas por dosis (0037): estado de cada dosis en la revisión y formulario del esquema en Plazos. */

export const VARIANTE_VACUNA: Readonly<Record<EstadoVacuna, BadgeVariant>> = {
  completa: 'success',
  al_dia: 'success',
  por_revisar: 'warning',
  atrasada: 'danger',
  rechazada: 'danger',
  pendiente: 'default',
};

export const VARIANTE_DOSIS: Readonly<Record<EstadoDosis, BadgeVariant>> = {
  por_revisar: 'warning',
  aprobada: 'success',
  rechazada: 'danger',
  programada: 'default',
  atrasada: 'danger',
};

/** "Programada (desde 02/01/2027)"; la primera dosis sin carné no tiene fecha: "Pendiente". */
export function textoDosis(d: DosisVacuna, texts: Pick<AdminContratistaDetalleTexts, 'vacunas'>): string {
  const { estadosDosis, desde, sinCargar } = texts.vacunas;
  if (d.estado === 'programada' && d.dosis === 1) return sinCargar;
  const sinArchivo = d.estado === 'programada' || d.estado === 'atrasada';
  if (!sinArchivo || !d.fechaEstimada) return estadosDosis[d.estado];
  return formatTemplate(desde, { estado: estadosDosis[d.estado], fecha: formatFecha(d.fechaEstimada) });
}

/** Aprobar o rechazar lo que está por revisar; lo ya revisado solo se corrige a la otra decisión. */
export function accionesDosis(d: DosisVacuna, edita: boolean) {
  const conArchivo = edita && d.archivoId !== null;
  return { aprobar: conArchivo && d.estado !== 'aprobada', rechazar: conArchivo && d.estado !== 'rechazada' };
}

// ── Esquema de la empresa ────────────────────────────────────────────────────────────────────────────────────

/** Días de la segunda dosis en adelante, como texto (la primera no lleva). */
export interface BorradorVacunas {
  readonly esquema: Readonly<Record<VacunaId, readonly string[]>>;
  readonly margen: string;
}

const comoNumero = (texto: string) => (/^\d{1,4}$/.test(texto.trim()) ? Number(texto) : Number.NaN);
const enRango = (texto: string, { min, max }: { readonly min: number; readonly max: number }) => {
  const n = comoNumero(texto);
  return n >= min && n <= max;
};

export function esConfigVacunas(v: unknown): v is ConfigVacunas {
  if (typeof v !== 'object' || v === null || typeof Reflect.get(v, 'margenDias') !== 'number') return false;
  const esquema: unknown = Reflect.get(v, 'esquema');
  return typeof esquema === 'object' && esquema !== null && VACUNAS.every((x) => Array.isArray(Reflect.get(esquema, x)));
}

export function borradorVacunas({ esquema, margenDias }: ConfigVacunas): BorradorVacunas {
  const dias = (vacuna: VacunaId) => esquema[vacuna].slice(1).map(String);
  return {
    esquema: { vacuna_tetano: dias('vacuna_tetano'), vacuna_fiebre_amarilla: dias('vacuna_fiebre_amarilla') },
    margen: String(margenDias),
  };
}

export function configVacunasDe({ esquema, margen }: BorradorVacunas): ConfigVacunas {
  const dias = (vacuna: VacunaId) => [null, ...esquema[vacuna].map(comoNumero)];
  return {
    esquema: { vacuna_tetano: dias('vacuna_tetano'), vacuna_fiebre_amarilla: dias('vacuna_fiebre_amarilla') },
    margenDias: comoNumero(margen),
  };
}

export const diasValidos = (texto: string) => enRango(texto, LIMITES_VACUNAS.diasDesdeAnterior);
export const margenValido = (texto: string) => enRango(texto, LIMITES_VACUNAS.margenDias);

export const borradorValido = (b: BorradorVacunas) => margenValido(b.margen) && VACUNAS.every((v) => b.esquema[v].every(diasValidos));

export const hayCambiosVacunas = (guardado: ConfigVacunas, b: BorradorVacunas) =>
  JSON.stringify(configVacunasDe(b)) !== JSON.stringify(guardado);
