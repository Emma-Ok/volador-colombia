/**
 * Vacunas del contratista, dosis por dosis (0037). El estado lo calcula el servidor con `calcularVacuna`; en el
 * navegador, `import type` de estos tipos y constantes de `@volador/shared/reglas`.
 */
import { z } from 'zod';
import { VACUNAS } from '../reglas.ts';
import { ESTADOS_DOSIS, ESTADOS_VACUNA, LIMITES_VACUNAS } from './reglasVacunas.ts';

export const EstadoDosis = z.enum(ESTADOS_DOSIS);
export type EstadoDosis = z.infer<typeof EstadoDosis>;

export const DosisVacuna = z.object({
  dosis: z.number().int().min(1),
  /** El archivo más reciente de la dosis; `null` si aún no la carga. */
  archivoId: z.uuid().nullable(),
  fechaAplicacion: z.iso.date().nullable(),
  /** Desde cuándo le toca; `null` en la primera o si la anterior no tiene fecha. */
  fechaEstimada: z.iso.date().nullable(),
  estado: EstadoDosis,
  /** Motivo del rechazo. */
  motivo: z.string().nullable(),
  /** Para el responsable SST: no bloquean la revisión. */
  advertencias: z.array(z.string()),
});
export type DosisVacuna = z.infer<typeof DosisVacuna>;

export const EstadoVacuna = z.enum(ESTADOS_VACUNA);
export type EstadoVacuna = z.infer<typeof EstadoVacuna>;

export const VacunaContratista = z.object({ vacuna: z.string(), estado: EstadoVacuna, dosis: z.array(DosisVacuna) });
export type VacunaContratista = z.infer<typeof VacunaContratista>;

/** `POST /api/admin/contratistas/:id/vacunas/dosis/:archivoId/revision` (solo `sst`). */
export const RevisarDosis = z.discriminatedUnion('estado', [
  z.strictObject({ estado: z.literal('aprobada') }),
  z.strictObject({
    estado: z.literal('rechazada'),
    motivo: z.string('Escribe el motivo del rechazo.').trim().min(3, 'Escribe el motivo del rechazo.').max(500, 'Máximo 500 caracteres.'),
  }),
]);
export type RevisarDosis = z.infer<typeof RevisarDosis>;

// ── Esquema de la empresa ────────────────────────────────────────────────────────────────────────────────────

const entero = ({ min, max }: { readonly min: number; readonly max: number }) =>
  z.number('Escribe un número.').int('Escribe un número entero.').min(min, `Mínimo ${min}.`).max(max, `Máximo ${max}.`);

/** Días desde la dosis anterior, en orden: la posición 0 es la primera dosis (siempre `null`). */
const DiasPorDosis = z
  .array(entero(LIMITES_VACUNAS.diasDesdeAnterior).nullable())
  .min(LIMITES_VACUNAS.dosis.min, 'Cada vacuna lleva al menos una dosis.')
  .max(LIMITES_VACUNAS.dosis.max, `Máximo ${LIMITES_VACUNAS.dosis.max} dosis.`)
  .refine((dias) => dias.every((d, i) => (i === 0) === (d === null)), 'Indica los días desde la dosis anterior (la primera no lleva).');

/** `GET` y `PUT /api/admin/configuracion/vacunas` (solo `sst`). */
export const ConfigVacunas = z.strictObject({
  esquema: z.strictObject({ vacuna_tetano: DiasPorDosis, vacuna_fiebre_amarilla: DiasPorDosis }),
  /** Días después de la fecha estimada antes de dar la dosis por atrasada. */
  margenDias: entero(LIMITES_VACUNAS.margenDias),
}) satisfies z.ZodType<{ esquema: Record<(typeof VACUNAS)[number], (number | null)[]>; margenDias: number }>;
export type ConfigVacunas = z.infer<typeof ConfigVacunas>;

// ── Cálculo ──────────────────────────────────────────────────────────────────────────────────────────────────

export interface EsquemaVacuna {
  readonly vacuna: string;
  readonly diasDesdeAnterior: readonly (number | null)[];
}

export interface DosisCargada {
  readonly archivoId: string;
  readonly dosis: number;
  /** `aaaa-mm-dd`. */
  readonly fechaAplicacion: string | null;
  /** ISO 8601: si una dosis tiene varios archivos, vale el más reciente. */
  readonly subidoAt: string;
}

export interface RevisionDosis {
  readonly archivoId: string;
  readonly estado: 'aprobada' | 'rechazada';
  readonly motivo: string | null;
}

const DIA_MS = 86_400_000;
const sumar = (fecha: string, dias: number) => new Date(Date.parse(`${fecha}T00:00:00Z`) + dias * DIA_MS).toISOString().slice(0, 10);
const diasEntre = (desde: string, hasta: string) => Math.round((Date.parse(hasta) - Date.parse(desde)) / DIA_MS);
const diaBogota = (momento: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(momento);

function advertenciasDe(fecha: string | null, anterior: DosisCargada | undefined, dias: number | null, hoy: string): string[] {
  if (fecha === null) return [];
  const avisos = fecha > hoy ? ['La fecha de aplicación es futura.'] : [];
  if (!anterior?.fechaAplicacion) return avisos;
  const pasaron = diasEntre(anterior.fechaAplicacion, fecha);
  if (pasaron < 0) return [...avisos, `La fecha es anterior a la de la dosis ${anterior.dosis}.`];
  if (dias === null || pasaron >= dias) return avisos;
  return [...avisos, `Se aplicó ${pasaron} días después de la dosis ${anterior.dosis}; el esquema pide al menos ${dias}.`];
}

function estadoDeVacuna(dosis: readonly DosisVacuna[]): EstadoVacuna {
  const hay = (estado: EstadoDosis) => dosis.some((d) => d.estado === estado);
  if (dosis.every((d) => d.estado === 'aprobada')) return 'completa';
  if (hay('rechazada')) return 'rechazada';
  if (dosis[0]?.archivoId === null) return 'pendiente';
  if (hay('atrasada')) return 'atrasada';
  return hay('por_revisar') ? 'por_revisar' : 'al_dia';
}

/**
 * Estado de una vacuna a partir de sus dosis (pura; las fechas, en el día de Bogotá). Una dosis sin archivo está
 * `programada` hasta `fechaEstimada + margenDias`, ese día incluido, y después `atrasada`.
 */
export function calcularVacuna(
  esquema: EsquemaVacuna,
  dosisCargadas: readonly DosisCargada[],
  revisiones: readonly RevisionDosis[],
  hoy: Date,
  margenDias: number,
): VacunaContratista {
  const dia = diaBogota(hoy);
  const vigentes = new Map<number, DosisCargada>();
  for (const d of dosisCargadas) {
    const previa = vigentes.get(d.dosis);
    if (!previa || d.subidoAt > previa.subidoAt) vigentes.set(d.dosis, d);
  }
  const porArchivo = new Map(revisiones.map((r) => [r.archivoId, r]));
  const dosis = esquema.diasDesdeAnterior.map((dias, i): DosisVacuna => {
    const numero = i + 1;
    const anterior = vigentes.get(i);
    const fechaEstimada = anterior?.fechaAplicacion && dias !== null ? sumar(anterior.fechaAplicacion, dias) : null;
    const cargada = vigentes.get(numero);
    if (!cargada) {
      const atrasada = fechaEstimada !== null && dia > sumar(fechaEstimada, margenDias);
      const estado = atrasada ? 'atrasada' : 'programada';
      return { dosis: numero, archivoId: null, fechaAplicacion: null, fechaEstimada, estado, motivo: null, advertencias: [] };
    }
    const { archivoId, fechaAplicacion } = cargada;
    const revision = porArchivo.get(archivoId);
    return {
      dosis: numero,
      archivoId,
      fechaAplicacion,
      fechaEstimada,
      estado: revision?.estado ?? 'por_revisar',
      motivo: revision?.estado === 'rechazada' ? revision.motivo : null,
      advertencias: advertenciasDe(fechaAplicacion, anterior, dias, dia),
    };
  });
  return { vacuna: esquema.vacuna, estado: estadoDeVacuna(dosis), dosis };
}

/** Requisito "Esquema de vacunación": cumplido si todas sus vacunas están completas o al día. */
export function vacunaCumple(estado: EstadoVacuna): boolean {
  return estado === 'completa' || estado === 'al_dia';
}
