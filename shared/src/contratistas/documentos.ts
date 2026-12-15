/** Datos que acompañan a algunos soportes del contratista (0036), según el requisito. */
import { z } from 'zod';
import { AUTORIZACION_SALUD, CONCEPTOS_APTITUD, TIPOS_EXAMEN } from './reglasDocumentos.ts';

export const ClaseRiesgoARL = z.number().int().min(1).max(5);

export const MetadatosARL = z.strictObject({ claseRiesgo: ClaseRiesgoARL, fechaExpedicion: z.iso.date() });
export type MetadatosARL = z.infer<typeof MetadatosARL>;

export const ConceptoAptitud = z.enum(CONCEPTOS_APTITUD);

export const MetadatosAptitudMedica = z.strictObject({
  fechaExamen: z.iso.date(),
  tipoExamen: z.enum(TIPOS_EXAMEN),
  concepto: ConceptoAptitud,
});
export type MetadatosAptitudMedica = z.infer<typeof MetadatosAptitudMedica>;

/** Versión del texto que aceptó la persona; la fecha la pone el servidor. */
const AutorizacionEnviada = z.strictObject({ version: z.literal(AUTORIZACION_SALUD.version) });

/** Datos de la carga de un soporte, por clave de requisito. Los demás requisitos no llevan. */
export const MetadatosSoporteSchema = z.discriminatedUnion('requisito', [
  MetadatosARL.extend({ requisito: z.literal('arl_afiliacion') }),
  MetadatosAptitudMedica.extend({ requisito: z.literal('aptitud_medica'), autorizacion: AutorizacionEnviada }),
]);
export type MetadatosSoporte = z.infer<typeof MetadatosSoporteSchema>;

/** Igual que `MetadatosSoporteSchema`, y además las fechas no pueden ser posteriores a `hoy` (aaaa-mm-dd, Bogotá). */
export function metadatosSoporteHasta(hoy: string) {
  return MetadatosSoporteSchema.superRefine((m, ctx) => {
    const [campo, fecha] =
      m.requisito === 'arl_afiliacion' ? (['fechaExpedicion', m.fechaExpedicion] as const) : (['fechaExamen', m.fechaExamen] as const);
    if (fecha > hoy) ctx.addIssue({ code: 'custom', path: [campo], message: 'La fecha no puede ser futura.' });
  });
}

/** `POST /api/admin/contratistas/archivos/:id/concepto` (solo `sst`, auditado). */
export const ConceptoMedicoSchema = MetadatosAptitudMedica.extend({
  autorizacion: z.object({ version: z.string(), /** ISO 8601. */ fecha: z.string() }),
});
export type ConceptoMedico = z.infer<typeof ConceptoMedicoSchema>;
