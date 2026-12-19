/**
 * Contratos de los formatos digitales (0010): el trabajador diligencia y firma en la app; el backend valida contra
 * el esquema, genera el PDF (pdf-lib) y lo guarda en Storage privado. Las reglas de cada campo están en
 * `formatosReglas.ts` (sin zod, para el navegador); aquí la forma del esquema y de la API.
 */
import { z } from 'zod';
import {
  LIMITES_FORMATO,
  PRELLENAR_DESDE,
  TIPOS_CALCULO,
  TIPOS_CAMPO,
  type CampoFormato,
  type DatosFormato,
  type EsquemaFormato,
  type ValorCampo,
} from './formatosReglas.ts';

const OpcionCampoSchema = z.object({
  valor: z.string().min(1).max(60),
  etiqueta: z.string().min(1),
  pideCual: z.boolean().optional(),
});

export const CampoFormatoSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/),
  etiqueta: z.string().min(1),
  tipo: z.enum(TIPOS_CAMPO),
  obligatorio: z.boolean(),
  opciones: z.array(OpcionCampoSchema).min(1).optional(),
  sensible: z.boolean().optional(),
  prellenarDesde: z.enum(PRELLENAR_DESDE).optional(),
  ayuda: z.string().optional(),
  texto: z.string().optional(),
  etiquetaCual: z.string().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  decimales: z.number().int().min(0).max(4).optional(),
  calculo: z
    .object({
      tipo: z.enum(TIPOS_CALCULO),
      desde: z.string().optional(),
      peso: z.string().optional(),
      talla: z.string().optional(),
    })
    .optional(),
  unidad: z.string().max(20).optional(),
  equivalente: z
    .object({ formato: z.string().min(1), campo: z.string().min(1), mapa: z.record(z.string(), z.string()).optional() })
    .optional(),
  columna: z
    .string()
    .regex(/^[A-Z]{1,3}$/)
    .optional(),
}) satisfies z.ZodType<CampoFormato>;

export const EsquemaFormatoSchema = z
  .object({
    secciones: z
      .array(
        z.object({
          id: z.string().regex(/^[a-z][a-z0-9_]{0,59}$/),
          titulo: z.string().min(1),
          descripcion: z.string().optional(),
          campos: z.array(CampoFormatoSchema).min(1),
        }),
      )
      .min(1),
    firma: z.object({ etiqueta: z.string().min(1) }).optional(),
  })
  .refine((e) => {
    const ids = e.secciones.flatMap((s) => s.campos.map((c) => c.id));
    return new Set(ids).size === ids.length;
  }, 'Ids de campo repetidos')
  .refine(
    (e) =>
      e.secciones.every((s) =>
        s.campos.every((c) => (c.tipo === 'seleccion' || c.tipo === 'casillas' ? (c.opciones?.length ?? 0) > 0 : true)),
      ),
    'Selección o casillas sin opciones',
  )
  .refine(
    (e) => e.secciones.every((s) => s.campos.every((c) => (c.tipo === 'calculado' ? c.calculo !== undefined : true))),
    'Campo calculado sin cálculo',
  ) satisfies z.ZodType<EsquemaFormato>;

export const ValorCampoSchema = z.union([
  z.string(),
  z.number(),
  z.array(z.string()),
  z.object({ valor: z.string(), cual: z.string().optional() }),
]) satisfies z.ZodType<ValorCampo>;

/** Encabezado oficial del formato (logo, proceso, código, versión, fecha). */
export const FormatoEncabezadoSchema = z.object({
  id: z.uuid(),
  codigo: z.string(),
  titulo: z.string(),
  proceso: z.string(),
  version: z.string(),
  fechaVersion: z.string(),
});
export type FormatoEncabezado = z.infer<typeof FormatoEncabezadoSchema>;

/** Respuesta ya enviada (inmutable): el formato queda de solo lectura. */
export const FormatoEnviadoSchema = z.object({
  enviadoAt: z.string(),
  /** SHA-256 del PDF guardado. */
  hash: z.string(),
  datos: z.record(z.string(), ValorCampoSchema),
});
export interface FormatoEnviado {
  readonly enviadoAt: string;
  readonly hash: string;
  readonly datos: DatosFormato;
}

/** `GET /api/sst/formatos/:actividadId`: esquema, datos prellenados (bloqueados) y la respuesta si ya lo envió. */
export const FormatoTrabajadorSchema = z.object({
  actividadId: z.uuid(),
  formato: FormatoEncabezadoSchema.extend({ esquema: EsquemaFormatoSchema }),
  /** Valores del perfil del trabajador para los campos con `prellenarDesde`. */
  prellenado: z.record(z.string(), ValorCampoSchema),
  /** Campos que no se pueden cambiar (los prellenados; la modalidad solo si ya está en el perfil). */
  bloqueados: z.array(z.string()),
  respuesta: FormatoEnviadoSchema.nullable(),
  /** Nombre registrado de la persona: con el que debe coincidir la firma escrita. */
  firmante: z.object({ nombre: z.string() }),
});
export interface FormatoTrabajador {
  readonly actividadId: string;
  readonly formato: FormatoEncabezado & { readonly esquema: EsquemaFormato };
  readonly prellenado: Readonly<Record<string, ValorCampo>>;
  readonly bloqueados: readonly string[];
  readonly respuesta: FormatoEnviado | null;
  readonly firmante: { readonly nombre: string };
}

/** Imagen de la firma trazada: PNG en data URL (`data:image/png;base64,…`). */
const FirmaImagenSchema = z
  .string()
  .max(Math.ceil((LIMITES_FORMATO.firmaBytes * 4) / 3) + 64, 'La firma es muy grande.')
  .regex(/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/, 'Firma inválida.');

/**
 * Firma de la persona: trazo en el recuadro o nombre escrito (que vale como firma electrónica si lo acepta). El
 * servidor compara el nombre con el registrado. Un texto suelto es el formato anterior (solo trazo): así no se
 * pierden los envíos que quedaron en la cola sin conexión.
 */
export const FirmaSchema = z.preprocess(
  (valor) => (typeof valor === 'string' ? { tipo: 'trazo', imagen: valor } : valor),
  z.discriminatedUnion('tipo', [
    z.object({ tipo: z.literal('trazo'), imagen: FirmaImagenSchema }),
    z.object({ tipo: z.literal('escrita'), nombre: z.string().trim().min(1).max(200), aceptada: z.literal(true) }),
  ]),
);
export type Firma =
  { readonly tipo: 'trazo'; readonly imagen: string } | { readonly tipo: 'escrita'; readonly nombre: string; readonly aceptada: true };

/** `POST …/vista-previa` (PDF sin guardar) y `POST …/enviar`. */
export const EnviarFormatoPayloadSchema = z.object({
  datos: z.record(z.string().max(60), z.unknown()),
  /** `null` solo si el formato no lleva firma (el servidor lo decide con el esquema). */
  firma: FirmaSchema.nullable(),
});
export type EnviarFormatoPayload = z.infer<typeof EnviarFormatoPayloadSchema>;
export const VistaPreviaFormatoPayloadSchema = z.object({
  datos: z.record(z.string().max(60), z.unknown()),
  firma: FirmaSchema.nullable(),
});
export type VistaPreviaFormatoPayload = z.infer<typeof VistaPreviaFormatoPayloadSchema>;

export const ResultadoEnvioFormatoSchema = z.object({
  enviadoAt: z.string(),
  hash: z.string(),
  /** Código del certificado si con este formato el programa quedó completo. */
  certificadoCodigo: z.string().nullable(),
});
export type ResultadoEnvioFormato = z.infer<typeof ResultadoEnvioFormatoSchema>;

// ── Panel admin ──────────────────────────────────────────────────────────────────────────────────────────────

/** Un formato digital del programa para un trabajador: enviado (con fecha y hash) o pendiente. */
export const FormatoAdminSchema = z.object({
  formatoId: z.uuid(),
  codigo: z.string(),
  titulo: z.string(),
  /** Tiene datos sensibles: solo el rol SST ve sus respuestas y su PDF. */
  sensible: z.boolean(),
  enviadoAt: z.string().nullable(),
  hash: z.string().nullable(),
  /** Cómo firmó: `trazo` (recuadro) o `escrita` (nombre escrito); `null` si no lleva firma o aún no lo envía. */
  firmaTipo: z.enum(['trazo', 'escrita']).nullable(),
});
export type FormatoAdmin = z.infer<typeof FormatoAdminSchema>;

/** Enlace firmado y de vida corta al PDF guardado. */
export const EnlaceFormatoSchema = z.object({ url: z.string(), expiraEnSegundos: z.number().int().positive() });
export type EnlaceFormato = z.infer<typeof EnlaceFormatoSchema>;
