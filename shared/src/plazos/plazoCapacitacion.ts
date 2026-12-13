/**
 * Plazo para completar la capacitación (0033). La fecha límite se fija al inscribir a la persona (inscripción + días
 * configurados) y no se mueve si cambia la configuración; solo el rol `sst` la amplía. Nadie queda bloqueado.
 *
 * Reglas puras en la zona de Bogotá: el día límite cuenta completo hasta las 23:59 de Bogotá. Las fechas sin hora
 * (`aaaa-mm-dd`) se representan como `Date` a la medianoche UTC de ese día. La misma regla está en SQL
 * (`plazo_personas`, migración 0033) para la lista, el resumen y la tarea diaria.
 */
import { z } from 'zod';
import { ESTADOS_PLAZO, LIMITES_PLAZO_CAPACITACION } from './reglasPlazos.ts';

const { diasParaCompletar, avisoDiasAntes } = LIMITES_PLAZO_CAPACITACION;

/** `PUT /api/admin/plazos/capacitacion`. */
export const ConfigPlazoCapacitacion = z
  .object({
    diasParaCompletar: z.number().int().min(diasParaCompletar.min).max(diasParaCompletar.max).nullable(),
    avisoDiasAntes: z.number().int().min(avisoDiasAntes.min).max(avisoDiasAntes.max),
  })
  .refine((v) => v.diasParaCompletar === null || v.avisoDiasAntes < v.diasParaCompletar, {
    path: ['avisoDiasAntes'],
    message: 'El aviso debe ser antes del plazo',
  });
export type ConfigPlazoCapacitacion = z.infer<typeof ConfigPlazoCapacitacion>;

export const EstadoPlazo = z.enum(ESTADOS_PLAZO);
export type EstadoPlazo = z.infer<typeof EstadoPlazo>;

export const PlazoPersona = z.object({
  /** Último día para completar (`aaaa-mm-dd`, Bogotá), o `null` sin plazo. */
  fechaLimite: z.iso.date().nullable(),
  /** Días que faltan (0 = hoy es el último día; negativo = vencido). `null` sin plazo. */
  diasRestantes: z.number().int().nullable(),
  estado: EstadoPlazo,
});
export type PlazoPersona = z.infer<typeof PlazoPersona>;

/** `GET /api/admin/plazos/capacitacion`: la configuración y las pendientes que aún no tienen fecha. */
export const PlazoCapacitacionEmpresa = z.object({
  diasParaCompletar: z.number().int().nullable(),
  avisoDiasAntes: z.number().int(),
  /** Personas vigentes inscritas, sin completar y sin fecha límite (las que alcanza "Aplicar plazo"). */
  pendientesSinFecha: z.number().int().min(0),
  actualizadoEn: z.string().nullable(),
});
export type PlazoCapacitacionEmpresa = z.infer<typeof PlazoCapacitacionEmpresa>;

/** `GET /api/admin/plazos/capacitacion/resumen`: personas vigentes con el plazo por vencer y vencido. */
export const ResumenPlazos = z.object({ porVencer: z.number().int().min(0), vencidos: z.number().int().min(0) });
export type ResumenPlazos = z.infer<typeof ResumenPlazos>;

/** `POST /api/admin/plazos/capacitacion/aplicar`: a cuántas se les fijó la fecha y cuál. */
export const AplicarPlazoResultado = z.object({ personas: z.number().int().min(0), fechaLimite: z.iso.date() });
export type AplicarPlazoResultado = z.infer<typeof AplicarPlazoResultado>;

/** `POST /api/admin/trabajadores/:id/plazo`: la fecha nueva (debe ser posterior a hoy en Bogotá). */
export const AmpliarPlazoPayload = z.strictObject({ fechaLimite: z.iso.date('Elige una fecha válida.') });
export type AmpliarPlazoPayload = z.infer<typeof AmpliarPlazoPayload>;

// ── Reglas puras ────────────────────────────────────────────────────────────────────────────────────────────

const DIA_MS = 24 * 60 * 60 * 1000;
const FECHA_BOGOTA = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' });

/** Día calendario en Bogotá de un instante, `aaaa-mm-dd`. */
export function diaBogota(instante: Date): string {
  return FECHA_BOGOTA.format(instante);
}

/** `aaaa-mm-dd` → `Date` a la medianoche UTC de ese día. */
export function fechaDeIso(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** `Date` de un día (medianoche UTC) → `aaaa-mm-dd`. */
export function isoDeFecha(fecha: Date): string {
  return fecha.toISOString().slice(0, 10);
}

/** Día de la inscripción en Bogotá + `dias`. `null` si no hay plazo configurado. */
export function calcularFechaLimite(inscritoEn: Date, dias: number | null): Date | null {
  if (dias === null) return null;
  return new Date(fechaDeIso(diaBogota(inscritoEn)).getTime() + dias * DIA_MS);
}

/** Días entre hoy (Bogotá) y la fecha límite: 0 el último día, negativo cuando ya venció. */
export function diasRestantes(fechaLimite: Date, hoy: Date): number {
  return Math.round((fechaLimite.getTime() - fechaDeIso(diaBogota(hoy)).getTime()) / DIA_MS);
}

export function estadoPlazo(fechaLimite: Date | null, completado: boolean, hoy: Date, avisoDiasAntes: number): EstadoPlazo {
  if (completado) return 'completado';
  if (fechaLimite === null) return 'sin_plazo';
  const faltan = diasRestantes(fechaLimite, hoy);
  if (faltan < 0) return 'vencido';
  return faltan <= avisoDiasAntes ? 'por_vencer' : 'en_tiempo';
}

/** El plazo de una persona tal como viaja por la API. */
export function plazoPersona(fechaLimite: string | null, completado: boolean, hoy: Date, avisoDiasAntes: number): PlazoPersona {
  const fecha = fechaLimite === null ? null : fechaDeIso(fechaLimite);
  return {
    fechaLimite,
    diasRestantes: fecha === null ? null : diasRestantes(fecha, hoy),
    estado: estadoPlazo(fecha, completado, hoy, avisoDiasAntes),
  };
}
