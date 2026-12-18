/**
 * Contratos de la Fase 3, panel admin del responsable SST (`/admin`).
 *
 * Todo lo que devuelve la API admin está filtrado por la empresa del admin autenticado (cookie `sst_admin`).
 * En el navegador: `import type` de estos tipos (sin cargar zod).
 */
import { z } from 'zod';
import { CedulaSchema, FechaExpedicionSchema } from './capacitacion.ts';
import { DatosPersonaPeligrosSchema, IdentificacionResumenSchema } from './peligros.ts';
import { FILTROS_INDUCCION } from './administrados/filtros.ts';
import { EstadoPasoSchema } from './programa.ts';
import { FormatoAdminSchema } from './formatos.ts';
import { SituacionPersonaSchema } from './situacion.ts';
import {
  CATEGORIAS_PELIGRO,
  ESTADOS_ACTIVIDAD,
  ESTADOS_TRABAJADOR,
  FILTROS_ESTADO_TRABAJADOR,
  FILTROS_SITUACION,
  NIVELES_PELIGRO,
  ROLES_ADMIN,
  TIPOS_ACTIVIDAD,
  TIPOS_TRABAJADOR,
} from './reglas.ts';

// ── Login por código al correo ───────────────────────────────────────────────────────────────────────────────

export const EmailAdminSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'El correo no es válido.')
  .pipe(z.email('Escribe un correo válido.'));

export const SolicitarCodigoPayloadSchema = z.object({ email: EmailAdminSchema }).strict();
export type SolicitarCodigoPayload = z.input<typeof SolicitarCodigoPayloadSchema>;

export const VerificarCodigoPayloadSchema = z
  .object({
    email: EmailAdminSchema,
    codigo: z
      .string()
      .transform((value) => value.replaceAll(/\s/g, ''))
      .pipe(z.string().regex(/^\d{6,10}$/, 'Escribe el código de 6 dígitos que te llegó al correo.')),
  })
  .strict();
export type VerificarCodigoPayload = z.input<typeof VerificarCodigoPayloadSchema>;

/**
 * Canje del enlace del correo (PKCE). `solicitud`: id que viaja en la URL de retorno; `code`: código de
 * autorización que agrega Supabase Auth. Sin más campos (ningún destino de redirección viaja aquí).
 */
export const ConfirmarEnlacePayloadSchema = z
  .object({
    solicitud: z.uuid(),
    code: z.string().regex(/^[A-Za-z0-9-]{8,128}$/),
  })
  .strict();
export type ConfirmarEnlacePayload = z.infer<typeof ConfirmarEnlacePayloadSchema>;

/** Respuesta de "solicitar código": la misma exista o no el correo (no revela quién es admin). */
export const SolicitudCodigoSchema = z.object({ enviado: z.literal(true) });
export type SolicitudCodigo = z.infer<typeof SolicitudCodigoSchema>;

export const AdminSesionSchema = z.object({
  adminId: z.uuid(),
  email: z.string(),
  nombre: z.string().nullable(),
  empresaId: z.uuid(),
  empresaNombre: z.string(),
  codigoEmpresa: z.string(),
  /** `sst` ve las respuestas con datos sensibles (SST-FOR-057); `consulta`, solo el cumplimiento. */
  rol: z.enum(ROLES_ADMIN),
  /** URL del QR de acceso de los trabajadores: `${PUBLIC_SITE_URL}/sst/ingresar?empresa=CODIGO`. */
  urlAcceso: z.string(),
});
export type AdminSesion = z.infer<typeof AdminSesionSchema>;

// ── Resumen y lista de trabajadores ──────────────────────────────────────────────────────────────────────────

export const CursoAdminSchema = z.object({
  id: z.uuid(),
  titulo: z.string(),
  maxIntentos: z.number().int(),
  notaMinima: z.number().int(),
  preguntasPorIntento: z.number().int(),
  requierePeligros: z.boolean(),
});
export type CursoAdmin = z.infer<typeof CursoAdminSchema>;

/** Programa que se mide (el activo de la empresa). */
export const ProgramaAdminSchema = z.object({
  id: z.uuid(),
  nombre: z.string(),
  proyecto: z.string().nullable(),
  /** Número de actividades. */
  actividades: z.number().int().min(0),
});
export type ProgramaAdmin = z.infer<typeof ProgramaAdminSchema>;

/**
 * Conteos del panel de un grupo de personas (todas, o las de un tipo). Cada persona se mide con el programa de su
 * audiencia; completado = certificado de ese programa vigente (no revocado, no archivado y sin vencer).
 */
export const ConteosAdminSchema = z.object({
  personas: z.number().int().min(0),
  completados: z.number().int().min(0),
  enProgreso: z.number().int().min(0),
  sinIniciar: z.number().int().min(0),
  /** Su certificado venció y aún no tiene el de la reinducción. */
  vencidos: z.number().int().min(0),
  /** Completados cuyo certificado vence dentro del plazo de aviso (están también en `completados`). */
  porVencer: z.number().int().min(0),
  certificadosEmitidos: z.number().int().min(0),
  certificadosRevocados: z.number().int().min(0),
  /** Completados / personas × 100 (0 si no hay nadie), con un decimal. */
  porcentajeCumplimiento: z.number().min(0).max(100),
  /** Sin fecha de expedición registrada: no pueden ingresar hasta que se cargue. */
  sinFechaExpedicion: z.number().int().min(0),
});
export type ConteosAdmin = z.infer<typeof ConteosAdminSchema>;

export const ResumenAdminSchema = ConteosAdminSchema.extend({
  /** Programa publicado de los trabajadores; `null` si no tiene. */
  programa: ProgramaAdminSchema.nullable(),
  /** Programa publicado de los contratistas; `null` si no tiene. */
  programaContratistas: ProgramaAdminSchema.nullable(),
  /** Curso de la evaluación del programa de trabajadores (reglas de intentos y nota); `null` si no tiene. */
  curso: CursoAdminSchema.nullable(),
  /** Los mismos conteos separados por tipo (los totales de arriba son la suma). */
  porTipo: z.object({ Trabajador: ConteosAdminSchema, Contratista: ConteosAdminSchema }),
});
export type ResumenAdmin = z.infer<typeof ResumenAdminSchema>;

/** Indicador aparte de la inducción de trabajadores y contratistas (no se mezcla con v3 ni con contratistas). */
export const ResumenInduccionSchema = z.object({
  /** `false` si la empresa no tiene el programa publicado. */
  publicada: z.boolean(),
  asignadas: z.number().int().min(0),
  completadas: z.number().int().min(0),
  pendientes: z.number().int().min(0),
});
export type ResumenInduccion = z.infer<typeof ResumenInduccionSchema>;

/** Sección «Inducción de trabajadores y contratistas» de la ficha de una persona. */
export const InduccionPersonaSchema = z.object({
  programa: z.string().nullable(),
  estado: z.enum(['sin_asignar', 'pendiente', 'en_curso', 'completada']),
  pasos: z.array(z.object({ paso: z.string(), estado: z.string(), completadaAt: z.string().nullable() })),
  intentos: z.array(
    z.object({
      finalizadoAt: z.string().nullable(),
      puntaje: z.number().nullable(),
      total: z.number().nullable(),
      aprobado: z.boolean().nullable(),
    }),
  ),
  /** Las respuestas abiertas existen (el texto lo abre solo `sst`: `InduccionPeligrosSchema`). */
  peligrosEnviados: z.boolean(),
  peligrosFecha: z.string().nullable(),
  certificado: z
    .object({
      codigo: z.string(),
      fecha: z.string(),
      venceEl: z.string().nullable(),
      puntaje: z.number(),
      total: z.number(),
      revocado: z.boolean(),
    })
    .nullable(),
});
export type InduccionPersona = z.infer<typeof InduccionPersonaSchema>;

/** Texto de las respuestas abiertas y los datos precargados (solo `sst`; cada consulta va a `audit_log`). */
export const InduccionPeligrosSchema = z.object({
  fecha: z.string(),
  datosPersona: DatosPersonaPeligrosSchema.nullable(),
  respuestas: z.record(z.string(), z.string()),
});
export type InduccionPeligros = z.infer<typeof InduccionPeligrosSchema>;

/** Query de `GET /api/admin/trabajadores` (los valores vacíos se ignoran). */
export const FiltrosTrabajadoresSchema = z.object({
  buscar: z
    .string()
    .trim()
    .max(80)
    .optional()
    .transform((value) => value || undefined),
  estado: z.enum(FILTROS_ESTADO_TRABAJADOR).optional().catch(undefined),
  tipo: z.enum(TIPOS_TRABAJADOR).optional().catch(undefined),
  /** Solo los que tienen algún formato digital sin enviar. */
  formatosPendientes: z
    .enum(['1'])
    .optional()
    .catch(undefined)
    .transform((v) => v === '1'),
  /** `retirados` o `prueba`; sin valor, solo las personas activas que no son de prueba. */
  situacion: z.enum(FILTROS_SITUACION).optional().catch(undefined),
  /** Estado de la inducción de trabajadores y contratistas (0041). */
  induccion: z.enum(FILTROS_INDUCCION).optional().catch(undefined),
  /** «Incluir personas de prueba» (solo rol `sst`; el servidor lo ignora para `consulta`). */
  incluirPrueba: z
    .enum(['1'])
    .optional()
    .catch(undefined)
    .transform((v) => v === '1'),
  pagina: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});
export type FiltrosTrabajadores = z.output<typeof FiltrosTrabajadoresSchema>;

export const TrabajadorFilaSchema = z.object({
  id: z.uuid(),
  cedula: z.string(),
  nombre: z.string(),
  cargo: z.string().nullable(),
  tipo: z.enum(TIPOS_TRABAJADOR).nullable(),
  /** Empresa contratista (solo los contratistas; `null` para un trabajador). */
  empresaContratista: z.string().nullable(),
  /** Fecha de alta en el portal, `aaaa-mm-dd` (Bogotá). */
  registradoEl: z.string(),
  estado: z.enum(ESTADOS_TRABAJADOR),
  /** Actividades del programa completadas / total. */
  actividadesCompletadas: z.number().int().min(0),
  actividadesTotal: z.number().int().min(0),
  /** Video del curso de la evaluación. */
  porcentajeVideo: z.number().min(0).max(100),
  videoCompletado: z.boolean(),
  /** Intentos cerrados que cuentan para el límite (no archivados). */
  intentosUsados: z.number().int().min(0),
  /** Mejor puntaje entre todos los intentos (también los archivados). */
  mejorPuntaje: z.number().int().nullable(),
  totalPreguntas: z.number().int().nullable(),
  peligros: z.boolean(),
  certificadoCodigo: z.string().nullable(),
  /** `aaaa-mm-dd` (Bogotá). */
  certificadoFecha: z.string().nullable(),
  certificadoRevocado: z.boolean(),
  /** Último día de vigencia, `aaaa-mm-dd`. */
  certificadoVenceEl: z.string().nullable(),
  porVencer: z.boolean(),
  /** 1 la primera inducción; 2 o más, reinducción. */
  ciclo: z.number().int().min(1),
  /** Sin fecha de expedición: no puede ingresar (la lista lo marca). La fecha nunca viaja en la lista. */
  sinFechaExpedicion: z.boolean(),
  /** Situación, fecha y motivo del retiro, y si es de prueba (quién la retiró: en la ficha). */
  ...SituacionPersonaSchema.omit({ retiradoPor: true }).shape,
});
export type TrabajadorFila = z.infer<typeof TrabajadorFilaSchema>;

export const ListaTrabajadoresSchema = z.object({
  filas: z.array(TrabajadorFilaSchema),
  total: z.number().int().min(0),
  pagina: z.number().int().min(1),
  porPagina: z.number().int().min(1),
});
export type ListaTrabajadores = z.infer<typeof ListaTrabajadoresSchema>;

// ── Detalle de un trabajador ─────────────────────────────────────────────────────────────────────────────────

export const TrabajadorBasicoSchema = z.object({
  id: z.uuid(),
  cedula: z.string(),
  nombre: z.string(),
  cargo: z.string().nullable(),
  tipo: z.enum(TIPOS_TRABAJADOR).nullable(),
  /** `aaaa-mm-dd`; `null` = no registrada (el trabajador no puede ingresar). Solo en el detalle y el formulario. */
  fechaExpedicion: z.string().nullable(),
});
export type TrabajadorBasico = z.infer<typeof TrabajadorBasicoSchema>;

export const IntentoAdminSchema = z.object({
  id: z.uuid(),
  iniciadoAt: z.string(),
  finalizadoAt: z.string().nullable(),
  puntaje: z.number().int().nullable(),
  total: z.number().int().nullable(),
  aprobado: z.boolean().nullable(),
  /** Archivado al agotar los intentos o en una reinducción (ya no cuenta para el límite). */
  archivado: z.boolean(),
});
export type IntentoAdmin = z.infer<typeof IntentoAdminSchema>;

export const CertificadoAdminSchema = z.object({
  codigo: z.string(),
  /** `aaaa-mm-dd` (Bogotá). */
  fecha: z.string(),
  /** Último día de vigencia, `aaaa-mm-dd`; `null` = sin vencimiento. */
  venceEl: z.string().nullable(),
  emitidoAt: z.string(),
  puntaje: z.number().int(),
  total: z.number().int(),
  revocado: z.boolean(),
  revocadoAt: z.string().nullable(),
  revocadoMotivo: z.string().nullable(),
});
export type CertificadoAdmin = z.infer<typeof CertificadoAdminSchema>;

/** Avance del trabajador en una actividad del programa (línea de tiempo del detalle). */
export const ActividadAdminSchema = z.object({
  id: z.uuid(),
  seccion: z.string(),
  codigo: z.string().nullable(),
  titulo: z.string(),
  tipo: z.enum(TIPOS_ACTIVIDAD),
  estado: z.enum(ESTADOS_ACTIVIDAD),
  bloqueada: z.boolean(),
  /** ISO 8601. */
  completadaAt: z.string().nullable(),
  /** Módulos: cada paso (video, evaluación, peligros, asistencia) con su estado y fecha. */
  pasos: z.array(EstadoPasoSchema).nullable(),
});
export type ActividadAdmin = z.infer<typeof ActividadAdminSchema>;

/**
 * Respuesta del último intento a una pregunta que no se califica sola (SST-FOR-093: la 1, abierta, y la 7, EPP
 * según el cargo): la revisa el responsable SST.
 */
export const RespuestaRevisionSchema = z.object({
  preguntaId: z.uuid(),
  enunciado: z.string(),
  /** Texto escrito (pregunta abierta) o `null`. */
  texto: z.string().nullable(),
  /** Opciones marcadas. */
  opciones: z.array(z.string()),
  respondidaAt: z.string(),
});
export type RespuestaRevision = z.infer<typeof RespuestaRevisionSchema>;

export const TrabajadorDetalleSchema = z.object({
  trabajador: TrabajadorBasicoSchema,
  situacion: SituacionPersonaSchema,
  programa: ProgramaAdminSchema.nullable(),
  /** Una por actividad del programa, en su orden. */
  actividades: z.array(ActividadAdminSchema),
  curso: CursoAdminSchema.nullable(),
  estado: z.enum(ESTADOS_TRABAJADOR),
  progreso: z
    .object({
      porcentaje: z.number().min(0).max(100),
      segundosVistos: z.number().int().min(0),
      completadoAt: z.string().nullable(),
      actualizadoAt: z.string(),
    })
    .nullable(),
  intentos: z.array(IntentoAdminSchema),
  /** Respuestas para revisión del responsable (último intento cerrado). */
  revision: z.array(RespuestaRevisionSchema),
  /** Formatos digitales del programa (enviados o pendientes). */
  formatos: z.array(FormatoAdminSchema),
  identificacion: IdentificacionResumenSchema.nullable(),
  certificado: CertificadoAdminSchema.nullable(),
  /** Los demás certificados de la persona (inducciones anteriores), del más reciente al más antiguo. */
  certificadosAnteriores: z.array(CertificadoAdminSchema),
});
export type TrabajadorDetalle = z.infer<typeof TrabajadorDetalleSchema>;

// ── Alta, edición e importación ──────────────────────────────────────────────────────────────────────────────

const NombreSchema = z.string().trim().min(2, 'Escribe el nombre completo.').max(120, 'El nombre es muy largo.');
const CargoSchema = z
  .string()
  .trim()
  .max(120, 'El cargo es muy largo.')
  .optional()
  .transform((value) => value || null);
const TipoSchema = z.enum(TIPOS_TRABAJADOR, 'El tipo debe ser Trabajador o Contratista.');

export const TrabajadorPayloadSchema = z.object({
  cedula: CedulaSchema,
  nombre: NombreSchema,
  cargo: CargoSchema,
  tipo: TipoSchema,
  /** Obligatoria: sin ella el trabajador no puede ingresar. */
  fechaExpedicion: FechaExpedicionSchema,
});
export type TrabajadorPayload = z.input<typeof TrabajadorPayloadSchema>;
export type TrabajadorPayloadValidado = z.output<typeof TrabajadorPayloadSchema>;

/** PATCH: solo los campos que cambian (al menos uno). */
export const TrabajadorCambiosSchema = z
  .object({ cedula: CedulaSchema, nombre: NombreSchema, cargo: CargoSchema, tipo: TipoSchema, fechaExpedicion: FechaExpedicionSchema })
  .partial()
  .refine((cambios) => Object.values(cambios).some((value) => value !== undefined), 'No hay cambios para guardar.');
export type TrabajadorCambios = z.input<typeof TrabajadorCambiosSchema>;

export const ImportarPayloadSchema = z.object({
  /**
   * Contenido del CSV (UTF-8): encabezado `cedula,nombre,cargo,tipo[,fecha_expedicion]` (separador `,` o `;`).
   * `fecha_expedicion` (`aaaa-mm-dd` o `dd/mm/aaaa`) es opcional: vacía no borra la que ya estaba.
   */
  csv: z.string().min(1, 'El archivo está vacío.').max(1_000_000, 'El archivo es demasiado grande (máx. 1 MB).'),
});
export type ImportarPayload = z.infer<typeof ImportarPayloadSchema>;

export const ImportacionResultadoSchema = z.object({
  creados: z.number().int().min(0),
  actualizados: z.number().int().min(0),
  /** `fila` = número de línea del archivo (la 1 es el encabezado). */
  errores: z.array(z.object({ fila: z.number().int().min(1), cedula: z.string().nullable(), mensaje: z.string() })),
});
export type ImportacionResultado = z.infer<typeof ImportacionResultadoSchema>;

export const RevocarPayloadSchema = z.object({
  motivo: z.string().trim().min(5, 'Escribe el motivo (mínimo 5 caracteres).').max(500, 'El motivo es muy largo.'),
});
export type RevocarPayload = z.input<typeof RevocarPayloadSchema>;

/** `{}`: acciones sin datos (reiniciar) también exigen JSON (defensa CSRF). */
export const SinDatosPayloadSchema = z.object({}).strict();

// ── Consolidado de peligros (insumo para la matriz de peligros) ──────────────────────────────────────────────

const ConteoNivelesSchema = z.object({ bajo: z.number().int(), medio: z.number().int(), alto: z.number().int() });

export const ConsolidadoPeligrosSchema = z.object({
  curso: CursoAdminSchema.nullable(),
  totalReportes: z.number().int().min(0),
  categorias: z.array(
    z.object({
      categoria: z.enum(CATEGORIAS_PELIGRO),
      /** Veces que se marcó algún peligro de la categoría. */
      total: z.number().int().min(0),
      peligros: z.array(
        z.object({
          peligroId: z.uuid(),
          nombre: z.string(),
          conteo: z.number().int().min(1),
          niveles: ConteoNivelesSchema,
          /** El nivel más reportado (en empate, el más alto). */
          nivelPredominante: z.enum(NIVELES_PELIGRO),
        }),
      ),
    }),
  ),
  reportes: z.array(
    z.object({
      trabajadorId: z.uuid(),
      nombre: z.string(),
      cedula: z.string(),
      cargo: z.string().nullable(),
      area: z.string(),
      actividad: z.string(),
      fecha: z.string(),
      peligros: z.number().int().min(1),
      nivelMaximo: z.enum(NIVELES_PELIGRO),
    }),
  ),
});
export type ConsolidadoPeligros = z.infer<typeof ConsolidadoPeligrosSchema>;
