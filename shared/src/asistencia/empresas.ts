/** Catálogo de empresas de donde viene la gente (0034): trabajadores de temporales, contratistas, visitantes… */
import { z } from 'zod';
import { LIMITES_ASISTENCIA } from './formularioReglas.ts';

const NombreEmpresa = z
  .string()
  .trim()
  .min(2, 'Escribe el nombre de la empresa.')
  .max(LIMITES_ASISTENCIA.empresa, `El nombre admite hasta ${LIMITES_ASISTENCIA.empresa} caracteres.`);

export const EmpresaOrigen = z.object({ id: z.uuid(), nombre: z.string(), orden: z.number().int(), activo: z.boolean() });
export type EmpresaOrigen = z.infer<typeof EmpresaOrigen>;

/** Una del catálogo u "Otro" (texto libre: no crea una fila). */
export const SeleccionEmpresa = z.union(
  [z.object({ empresaOrigenId: z.uuid() }).strict(), z.object({ otro: NombreEmpresa }).strict()],
  'Elige tu empresa o escríbela en «Otro».',
);
export type SeleccionEmpresa = z.infer<typeof SeleccionEmpresa>;

/** `GET /api/admin/empresas-origen` (y la respuesta de cada cambio). */
export const EmpresasOrigen = z.object({ empresas: z.array(EmpresaOrigen) });
export type EmpresasOrigen = z.infer<typeof EmpresasOrigen>;

export const CrearEmpresaOrigenPayload = z.object({ nombre: NombreEmpresa }).strict();
export type CrearEmpresaOrigenPayload = z.infer<typeof CrearEmpresaOrigenPayload>;

/** Renombrar, desactivar (no se borra) o dejarla en esa posición de la lista (1 = primera). */
export const EmpresaOrigenCambios = z
  .object({ nombre: NombreEmpresa.optional(), activo: z.boolean().optional(), orden: z.number().int().min(1).max(500).optional() })
  .strict()
  .refine((c) => Object.values(c).some((v) => v !== undefined), 'No hay cambios para guardar.');
export type EmpresaOrigenCambios = z.infer<typeof EmpresaOrigenCambios>;
