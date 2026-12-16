import { z } from 'zod';
import { TIPOS_TRABAJADOR } from './reglas.ts';
import { EnlaceFormatoSchema } from './formatos.ts';
import { errorRangoFechas } from './reportes/rangoFechas.ts';
import {
  CANALES_REPORTE,
  ESTADOS_REPORTE,
  LIMITES_REPORTE,
  TIPOS_REPORTE,
  erroresCambioReporte,
  urlCanalValida,
} from './reportesReglas.ts';

/**
 * Reportes de actos y condiciones inseguras: formulario del portal, "Mis reportes", canal público y gestión del
 * panel. Reglas sin zod (estados, transiciones, vencimiento): `@volador/shared/reportes-reglas`.
 */

export const TipoReporteSchema = z.enum(TIPOS_REPORTE);
export const EstadoReporteSchema = z.enum(ESTADOS_REPORTE);
export const CanalReporteSchema = z.enum(CANALES_REPORTE);

/** Texto obligatorio, sin espacios a los lados. */
const obligatorio = (max: number, vacio: string) => z.string().trim().min(1, vacio).max(max, `Máximo ${max} caracteres.`);

/** Texto opcional: ausente ⇒ sin cambio (`undefined`); vacío o `null` ⇒ `null` (borra el valor). */
const opcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Máximo ${max} caracteres.`)
    .transform((v) => v || null)
    .nullable()
    .optional();

const fecha = z.iso.date('Usa una fecha válida (aaaa-mm-dd).');

// ── Categorías ───────────────────────────────────────────────────────────────────────────────────────────────

export const CategoriaReporteSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  descripcion: z.string().nullable(),
  activa: z.boolean(),
  orden: z.number().int(),
});
export type CategoriaReporte = z.infer<typeof CategoriaReporteSchema>;

export const CrearCategoriaPayloadSchema = z
  .object({
    nombre: obligatorio(LIMITES_REPORTE.categoriaNombre, 'Escribe el nombre de la categoría.'),
    descripcion: opcional(LIMITES_REPORTE.categoriaDescripcion),
  })
  .strict();
export type CrearCategoriaPayload = z.infer<typeof CrearCategoriaPayloadSchema>;

export const ActualizarCategoriaPayloadSchema = z
  .object({
    nombre: obligatorio(LIMITES_REPORTE.categoriaNombre, 'Escribe el nombre de la categoría.').optional(),
    descripcion: opcional(LIMITES_REPORTE.categoriaDescripcion),
    activa: z.boolean().optional(),
  })
  .strict()
  .refine((p) => p.nombre !== undefined || p.activa !== undefined || p.descripcion !== undefined, 'No hay cambios para guardar.');
export type ActualizarCategoriaPayload = z.input<typeof ActualizarCategoriaPayloadSchema>;

/** Orden completo de las categorías (todas las de la empresa, sin repetir). */
export const OrdenCategoriasPayloadSchema = z
  .object({ ids: z.array(z.uuid()).min(1).max(LIMITES_REPORTE.maxCategorias) })
  .strict()
  .refine((p) => new Set(p.ids).size === p.ids.length, 'Hay categorías repetidas.');
export type OrdenCategoriasPayload = z.infer<typeof OrdenCategoriasPayloadSchema>;

// ── Canal de reporte ─────────────────────────────────────────────────────────────────────────────────────────

/** Lo que necesita la página pública: a dónde lleva "Reportar ahora" y el código para precargar el ingreso. */
export const CanalPublicoSchema = z.object({
  canal: CanalReporteSchema,
  /** Solo con canal externo. */
  url: z.string().nullable(),
  /** Código de la empresa para `?empresa=` (precarga el ingreso); `null` si no se pudo resolver. */
  codigoEmpresa: z.string().nullable(),
});
export type CanalPublico = z.infer<typeof CanalPublicoSchema>;

export const AjusteCanalSchema = z.object({
  canal: CanalReporteSchema,
  /** La URL externa se conserva aunque el canal esté en interno (para volver a ella). */
  url: z.string().nullable(),
  actualizadoEn: z.string(),
});
export type AjusteCanal = z.infer<typeof AjusteCanalSchema>;

export const ActualizarCanalPayloadSchema = z
  .object({
    canal: CanalReporteSchema,
    url: z
      .string()
      .trim()
      .nullable()
      .transform((v) => v || null),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.url !== null && !urlCanalValida(p.url)) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: 'Escribe una dirección completa que empiece por https://' });
    } else if (p.canal === 'externo' && p.url === null) {
      ctx.addIssue({ code: 'custom', path: ['url'], message: 'Para usar un canal externo escribe su dirección.' });
    }
  });
export type ActualizarCanalPayload = z.input<typeof ActualizarCanalPayloadSchema>;

export const ConfiguracionReportesSchema = z.object({
  categorias: z.array(CategoriaReporteSchema),
  canal: AjusteCanalSchema,
});
export type ConfiguracionReportes = z.infer<typeof ConfiguracionReportesSchema>;

// ── Portal: crear y "Mis reportes" ───────────────────────────────────────────────────────────────────────────

export const CrearReportePayloadSchema = z
  .object({
    tipo: TipoReporteSchema,
    categoriaId: z.uuid('Elige una categoría.'),
    lugar: obligatorio(LIMITES_REPORTE.lugar, 'Escribe dónde está el riesgo.'),
    sede: opcional(LIMITES_REPORTE.sede),
    descripcion: obligatorio(LIMITES_REPORTE.descripcion, 'Describe lo que viste.'),
  })
  .strict();
export type CrearReportePayload = z.input<typeof CrearReportePayloadSchema>;

/** Datos del formulario: categorías activas y la sede de la persona (para prellenar). */
export const FormularioReporteSchema = z.object({
  categorias: z.array(CategoriaReporteSchema.pick({ id: true, nombre: true, descripcion: true })),
  sede: z.string().nullable(),
});
export type FormularioReporte = z.infer<typeof FormularioReporteSchema>;

export const ReporteCreadoSchema = z.object({
  id: z.uuid(),
  consecutivo: z.string(),
  estado: EstadoReporteSchema,
  creadoEn: z.string(),
  tieneFoto: z.boolean(),
});
export type ReporteCreado = z.infer<typeof ReporteCreadoSchema>;

/** Lo que ve quien reportó: nunca los comentarios internos ni el responsable. */
export const MiReporteSchema = z.object({
  id: z.uuid(),
  consecutivo: z.string(),
  tipo: TipoReporteSchema,
  categoria: z.string(),
  lugar: z.string(),
  estado: EstadoReporteSchema,
  creadoEn: z.string(),
  actualizadoEn: z.string(),
  tieneFoto: z.boolean(),
  /** Solo cuando el reporte quedó cerrado: lo que se hizo con él. */
  accionCorrectiva: z.string().nullable(),
});
export type MiReporte = z.infer<typeof MiReporteSchema>;

export const MisReportesSchema = z.object({ reportes: z.array(MiReporteSchema) });
export type MisReportes = z.infer<typeof MisReportesSchema>;

// ── Panel ────────────────────────────────────────────────────────────────────────────────────────────────────

/** Query de `GET /api/admin/reportes`. Valores inválidos se ignoran; un rango de fechas al revés, no (400). */
export const FiltrosReportesSchema = z
  .object({
    estado: EstadoReporteSchema.optional().catch(undefined),
    tipo: TipoReporteSchema.optional().catch(undefined),
    categoriaId: z.uuid().optional().catch(undefined),
    sede: z.string().trim().min(1).max(LIMITES_REPORTE.sede).optional().catch(undefined),
    desde: fecha.optional().catch(undefined),
    hasta: fecha.optional().catch(undefined),
    vencidos: z
      .enum(['1'])
      .optional()
      .catch(undefined)
      .transform((v) => v === '1'),
    pagina: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
    porPagina: z.coerce
      .number()
      .int()
      .min(1)
      .max(LIMITES_REPORTE.maxPorPagina)
      .catch(LIMITES_REPORTE.porPagina)
      .default(LIMITES_REPORTE.porPagina),
  })
  .superRefine((f, ctx) => {
    const mensaje = errorRangoFechas(f);
    if (mensaje) ctx.addIssue({ code: 'custom', path: ['hasta'], message: mensaje });
  });
export type FiltrosReportes = z.output<typeof FiltrosReportesSchema>;

const PersonaReporteSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  tipo: z.enum(TIPOS_TRABAJADOR),
});

export const ResponsableReporteSchema = z.object({
  id: z.uuid(),
  nombre: z.string().nullable(),
  email: z.string(),
});
export type ResponsableReporte = z.infer<typeof ResponsableReporteSchema>;

export const ReporteFilaSchema = z.object({
  id: z.uuid(),
  consecutivo: z.string(),
  tipo: TipoReporteSchema,
  categoria: z.string(),
  lugar: z.string(),
  sede: z.string().nullable(),
  estado: EstadoReporteSchema,
  persona: PersonaReporteSchema,
  responsable: ResponsableReporteSchema.nullable(),
  fechaCompromiso: z.string().nullable(),
  vencido: z.boolean(),
  tieneFoto: z.boolean(),
  creadoEn: z.string(),
  actualizadoEn: z.string(),
});
export type ReporteFila = z.infer<typeof ReporteFilaSchema>;

export const ContadoresReportesSchema = z.object({
  abiertos: z.number().int().min(0),
  enGestion: z.number().int().min(0),
  vencidos: z.number().int().min(0),
  cerrados: z.number().int().min(0),
  descartados: z.number().int().min(0),
  total: z.number().int().min(0),
});
export type ContadoresReportes = z.infer<typeof ContadoresReportesSchema>;

export const ListaReportesSchema = z.object({
  items: z.array(ReporteFilaSchema),
  /** Total con los filtros aplicados (para paginar). */
  total: z.number().int().min(0),
  pagina: z.number().int().min(1),
  porPagina: z.number().int().min(1),
  /** De toda la empresa (sin filtros). */
  contadores: ContadoresReportesSchema,
  /** Opciones de los filtros: todas las categorías (también las inactivas) y las sedes existentes. */
  categorias: z.array(CategoriaReporteSchema.pick({ id: true, nombre: true, activa: true })),
  sedes: z.array(z.string()),
});
export type ListaReportes = z.infer<typeof ListaReportesSchema>;

export const EventoReporteSchema = z.object({
  id: z.uuid(),
  tipo: z.enum(['creado', 'estado', 'asignacion', 'gestion', 'comentario']),
  /** `null` en la creación (la hace la persona) o si el admin ya no existe. */
  admin: ResponsableReporteSchema.nullable(),
  comentario: z.string().nullable(),
  antes: z.record(z.string(), z.unknown()).nullable(),
  despues: z.record(z.string(), z.unknown()).nullable(),
  fecha: z.string(),
});
export type EventoReporte = z.infer<typeof EventoReporteSchema>;

export const ReporteDetalleSchema = ReporteFilaSchema.extend({
  descripcion: z.string(),
  accionCorrectiva: z.string().nullable(),
  cerradoEn: z.string().nullable(),
  persona: PersonaReporteSchema.extend({ cargo: z.string().nullable(), enlace: z.string() }),
  historial: z.array(EventoReporteSchema),
  /** Admins sst activos a los que se puede asignar. */
  responsables: z.array(ResponsableReporteSchema),
  /** Estados a los que puede pasar desde el actual. */
  transiciones: z.array(EstadoReporteSchema),
});
export type ReporteDetalle = z.infer<typeof ReporteDetalleSchema>;

/**
 * `PATCH /api/admin/reportes/:id` (rol sst): estado, responsable, acción correctiva, fecha de compromiso y un
 * comentario interno. Las reglas que dependen del estado actual (transición, cerrar con acción, descartar o reabrir
 * con comentario) las aplica `erroresCambioReporte` en el servidor y en el navegador.
 */
export const ActualizarReportePayloadSchema = z
  .object({
    estado: EstadoReporteSchema.optional(),
    responsableAdminId: z.uuid().nullable().optional(),
    accionCorrectiva: opcional(LIMITES_REPORTE.accionCorrectiva),
    fechaCompromiso: fecha.nullable().optional(),
    comentario: opcional(LIMITES_REPORTE.comentario),
  })
  .strict();
export type ActualizarReportePayload = z.input<typeof ActualizarReportePayloadSchema>;
export type ActualizacionReporte = z.output<typeof ActualizarReportePayloadSchema>;

/** Enlace firmado de 60 s a la foto (mismo formato que el de los formatos). */
export const EnlaceFotoReporteSchema = EnlaceFormatoSchema;
export type EnlaceFotoReporte = z.infer<typeof EnlaceFotoReporteSchema>;

export { erroresCambioReporte };
