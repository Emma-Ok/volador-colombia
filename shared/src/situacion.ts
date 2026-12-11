/**
 * Situación de una persona en la empresa (0031): activa o retirada de la nómina, y si es una cuenta de prueba.
 * No es su avance en la inducción (`ESTADOS_TRABAJADOR`). Retirar no borra nada: certificados, firmas, intentos y
 * reportes quedan como historial.
 *
 * En el navegador: `import type` de estos tipos y constantes de `@volador/shared/reglas` (sin cargar zod).
 */
import { z } from 'zod';
import { REGLAS_ADMIN, SITUACIONES_PERSONA } from './reglas.ts';

/** Lo que muestra la ficha (trabajador o contratista). */
export const SituacionPersonaSchema = z.object({
  situacion: z.enum(SITUACIONES_PERSONA),
  /** `aaaa-mm-dd` (Bogotá); `null` si está activa. */
  fechaRetiro: z.string().nullable(),
  motivoRetiro: z.string().nullable(),
  /** Nombre (o correo) de quien la retiró. */
  retiradoPor: z.string().nullable(),
  /** Cuenta de prueba interna: entra al portal, pero no cuenta en el panel. */
  esPrueba: z.boolean(),
});
export type SituacionPersona = z.infer<typeof SituacionPersonaSchema>;

/** `POST /api/admin/trabajadores/:id/retirar`. */
export const RetirarPayloadSchema = z.strictObject({
  motivo: z
    .string()
    .trim()
    .min(REGLAS_ADMIN.minMotivoRetiro, `Escribe el motivo del retiro (mínimo ${REGLAS_ADMIN.minMotivoRetiro} caracteres).`)
    .max(REGLAS_ADMIN.maxMotivoRetiro, `El motivo es muy largo (máximo ${REGLAS_ADMIN.maxMotivoRetiro} caracteres).`),
});
export type RetirarPayload = z.infer<typeof RetirarPayloadSchema>;

/** `POST /api/admin/trabajadores/:id/reactivar`: sin datos (el JSON vacío es la defensa CSRF). */
export const ReactivarPayloadSchema = z.strictObject({});
export type ReactivarPayload = z.infer<typeof ReactivarPayloadSchema>;

/** `PATCH /api/admin/trabajadores/:id/prueba`. */
export const MarcarPruebaPayloadSchema = z.strictObject({ esPrueba: z.boolean() });
export type MarcarPruebaPayload = z.infer<typeof MarcarPruebaPayloadSchema>;
