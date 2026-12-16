import { z } from 'zod';
import { CategoriaNotificacion } from './notificaciones/categorias.ts';
import { ROLES_ADMIN } from './reglas.ts';
import {
  DESTINATARIOS_NOTIFICACION,
  EVENTOS_NOTIFICACION,
  EVENTOS_SISTEMA,
  LIMITES_NOTIFICACION,
  PRIORIDADES_NOTIFICACION,
  erroresPlantilla,
  type EventoNotificacion,
} from './notificacionesReglas.ts';

/**
 * Notificaciones del panel (fase 1): bandeja del admin y reglas por evento que configura el rol `sst`.
 * Reglas sin zod (eventos, variables, render): `@volador/shared/notificaciones-reglas`.
 */

export const EventoNotificacionSchema = z.enum(EVENTOS_NOTIFICACION);
export const PrioridadNotificacionSchema = z.enum(PRIORIDADES_NOTIFICACION);
export const DestinatariosNotificacionSchema = z.enum(DESTINATARIOS_NOTIFICACION);

// ── Bandeja ──────────────────────────────────────────────────────────────────────────────────────────────────

export const NotificacionSchema = z.object({
  id: z.uuid(),
  evento: z.enum([...EVENTOS_NOTIFICACION, ...EVENTOS_SISTEMA]),
  prioridad: PrioridadNotificacionSchema,
  titulo: z.string(),
  mensaje: z.string(),
  /** Ruta interna del panel (`/admin/...`) o `null`. */
  enlace: z.string().nullable(),
  entidadTipo: z.string().nullable(),
  entidadId: z.uuid().nullable(),
  /** Instante ISO en que la leyó, o `null` si no la ha leído. */
  leidaEn: z.string().nullable(),
  creadaEn: z.string(),
});
export type Notificacion = z.infer<typeof NotificacionSchema>;

export const ListaNotificacionesSchema = z.object({
  items: z.array(NotificacionSchema),
  /** Total con los filtros aplicados (para paginar). */
  total: z.number().int().min(0),
  pagina: z.number().int().min(1),
  porPagina: z.number().int().min(1),
  /** No leídas del admin (sin filtros): el contador de la campana. */
  noLeidas: z.number().int().min(0),
  /** No leídas por categoría (sin filtros): el contador de cada tab de la bandeja. */
  noLeidasPorCategoria: z.record(CategoriaNotificacion, z.number().int().min(0)),
});
export type ListaNotificaciones = z.infer<typeof ListaNotificacionesSchema>;

export const ConteoNotificacionesSchema = z.object({ noLeidas: z.number().int().min(0) });
export type ConteoNotificaciones = z.infer<typeof ConteoNotificacionesSchema>;

/** Query de `GET /api/admin/notificaciones`. Valores fuera de rango vuelven al valor por defecto. */
export const FiltrosNotificacionesSchema = z.object({
  /** `1`: solo las no leídas. */
  noLeidas: z
    .enum(['1'])
    .optional()
    .catch(undefined)
    .transform((v) => v === '1'),
  prioridad: PrioridadNotificacionSchema.optional().catch(undefined),
  /** Tab de la bandeja: solo los eventos de esa categoría (`otras`: los que no tienen ninguna). */
  categoria: CategoriaNotificacion.optional().catch(undefined),
  pagina: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
  porPagina: z.coerce
    .number()
    .int()
    .min(1)
    .max(LIMITES_NOTIFICACION.maxPorPagina)
    .catch(LIMITES_NOTIFICACION.porPagina)
    .default(LIMITES_NOTIFICACION.porPagina),
});
export type FiltrosNotificaciones = z.output<typeof FiltrosNotificacionesSchema>;

// ── Reglas ───────────────────────────────────────────────────────────────────────────────────────────────────

/** Parámetros por evento: solo la inscripción estancada tiene (días sin avance). */
export const ParametrosNotificacionSchema = z
  .object({
    dias: z
      .number()
      .int('Los días deben ser un número entero.')
      .min(LIMITES_NOTIFICACION.diasMin, `Mínimo ${LIMITES_NOTIFICACION.diasMin} día.`)
      .max(LIMITES_NOTIFICACION.diasMax, `Máximo ${LIMITES_NOTIFICACION.diasMax} días.`)
      .optional(),
  })
  .strict();
export type ParametrosNotificacion = z.infer<typeof ParametrosNotificacionSchema>;

export const ReglaNotificacionSchema = z.object({
  id: z.uuid(),
  evento: EventoNotificacionSchema,
  activa: z.boolean(),
  prioridad: PrioridadNotificacionSchema,
  tituloPlantilla: z.string(),
  mensajePlantilla: z.string(),
  parametros: ParametrosNotificacionSchema,
  destinatarios: DestinatariosNotificacionSchema,
  /** Admins elegidos (solo con `especificos`). */
  adminsDestino: z.array(z.uuid()),
  updatedAt: z.string(),
});
export type ReglaNotificacion = z.infer<typeof ReglaNotificacionSchema>;

/** Admin de la empresa que se puede elegir como destinatario. */
export const AdminDestinoSchema = z.object({
  id: z.uuid(),
  nombre: z.string().nullable(),
  email: z.string(),
  rol: z.enum(ROLES_ADMIN),
});
export type AdminDestino = z.infer<typeof AdminDestinoSchema>;

/** `GET /api/admin/notificaciones/reglas` (solo rol sst): una regla por evento y los admins activos. */
export const ReglasNotificacionSchema = z.object({
  reglas: z.array(ReglaNotificacionSchema),
  admins: z.array(AdminDestinoSchema),
});
export type ReglasNotificacion = z.infer<typeof ReglasNotificacionSchema>;

const plantilla = (maximo: number, campo: string) =>
  z.string().trim().min(1, `Escribe el ${campo}.`).max(maximo, `El ${campo} admite hasta ${maximo} caracteres.`);

/**
 * Cambios de una regla. La plantilla solo puede usar las variables de su evento; `especificos` exige al menos un
 * admin y `todos_sst` no lleva ninguno; los parámetros dependen del evento.
 */
export const ActualizacionReglaSchema = z
  .object({
    evento: EventoNotificacionSchema,
    activa: z.boolean(),
    prioridad: PrioridadNotificacionSchema,
    tituloPlantilla: plantilla(LIMITES_NOTIFICACION.titulo, 'título'),
    mensajePlantilla: plantilla(LIMITES_NOTIFICACION.mensaje, 'mensaje'),
    parametros: ParametrosNotificacionSchema,
    destinatarios: DestinatariosNotificacionSchema,
    adminsDestino: z.array(z.uuid()).max(LIMITES_NOTIFICACION.maxDestinatarios),
  })
  .superRefine((regla, ctx) => {
    for (const campo of ['tituloPlantilla', 'mensajePlantilla'] as const) {
      for (const mensaje of erroresPlantilla(regla.evento, regla[campo])) ctx.addIssue({ code: 'custom', path: [campo], message: mensaje });
    }
    validarDestinatarios(regla, ctx);
    validarParametros(regla.evento, regla.parametros, ctx);
  });
export type ActualizacionRegla = z.infer<typeof ActualizacionReglaSchema>;

function validarDestinatarios(regla: { destinatarios: string; adminsDestino: readonly string[] }, ctx: z.RefinementCtx): void {
  if (regla.destinatarios === 'especificos' && regla.adminsDestino.length === 0) {
    ctx.addIssue({ code: 'custom', path: ['adminsDestino'], message: 'Elige al menos un administrador.' });
  }
  if (regla.destinatarios === 'todos_sst' && regla.adminsDestino.length > 0) {
    ctx.addIssue({ code: 'custom', path: ['adminsDestino'], message: 'Con "todos los responsables SST" no se eligen administradores.' });
  }
  if (new Set(regla.adminsDestino).size !== regla.adminsDestino.length) {
    ctx.addIssue({ code: 'custom', path: ['adminsDestino'], message: 'Hay administradores repetidos.' });
  }
}

function validarParametros(evento: EventoNotificacion, parametros: ParametrosNotificacion, ctx: z.RefinementCtx): void {
  if (evento === 'inscripcion_estancada' && parametros.dias === undefined) {
    ctx.addIssue({ code: 'custom', path: ['parametros', 'dias'], message: 'Indica cuántos días sin avance.' });
  }
  if (evento !== 'inscripcion_estancada' && parametros.dias !== undefined) {
    ctx.addIssue({ code: 'custom', path: ['parametros', 'dias'], message: 'Este evento no usa días.' });
  }
}

/** `PUT /api/admin/notificaciones/reglas`: una o varias reglas (sin eventos repetidos). */
export const ActualizarReglasPayloadSchema = z.object({
  reglas: z
    .array(ActualizacionReglaSchema)
    .min(1, 'No hay cambios para guardar.')
    .max(EVENTOS_NOTIFICACION.length)
    .refine((reglas) => new Set(reglas.map((r) => r.evento)).size === reglas.length, 'Hay eventos repetidos.'),
});
export type ActualizarReglasPayload = z.infer<typeof ActualizarReglasPayloadSchema>;
