/**
 * Formulario de asistencia de un módulo (0034): lo que SST recogía en Google Forms. Va en la versión del módulo
 * (`actividades.formulario_asistencia`); cada persona responde el de la suya.
 *
 * En el navegador: `import type` de aquí y las funciones de `@volador/shared/asistencia/reglas` (sin cargar zod).
 */
import { z } from 'zod';
import { SeleccionEmpresa } from './empresas.ts';
import { LIMITES_ASISTENCIA, PRECARGADOS_EDITABLES, puntosDeCampo } from './formularioReglas.ts';

export { calificarAsistencia, interpolarProyecto } from './formularioReglas.ts';

export const CampoPrecargado = z.enum(['nombre', 'documento', 'empresa', 'cargo', 'correo']);
export type CampoPrecargado = z.infer<typeof CampoPrecargado>;

const Base = {
  id: z.string().regex(/^[a-z0-9_]+$/, 'usa solo minúsculas, números y guion bajo'),
  etiqueta: z.string().min(1),
  obligatorio: z.boolean().default(true),
  ayuda: z.string().optional(),
};

const Precargado = z.object({ ...Base, tipo: z.literal('precargado'), campo: CampoPrecargado });
const Fecha = z.object({ ...Base, tipo: z.literal('fecha'), valorPorDefecto: z.literal('hoy').optional() });
const OpcionUnica = z.object({
  ...Base,
  tipo: z.literal('opcion_unica'),
  opciones: z.array(z.string().min(1)).min(2),
  correcta: z.string().optional(),
  /** Sin puntos, una pregunta con `correcta` vale 1. */
  puntos: z.number().int().min(0).optional(),
  /** Opción que ya viene marcada al abrir el formulario. */
  valorPorDefecto: z.string().optional(),
});
const SiNo = z.object({
  ...Base,
  tipo: z.literal('si_no'),
  opciones: z.array(z.enum(['Sí', 'No', 'Parcialmente'])).min(2),
  /** Respuestas que avisan al responsable SST. */
  alertaSi: z.array(z.string()).default([]),
  /** Respuestas que dejan el módulo sin completar: el registro se guarda y la persona puede responder de nuevo. */
  bloqueaSi: z.array(z.string()).default([]),
});
const Casillas = z.object({
  ...Base,
  tipo: z.literal('casillas'),
  opciones: z.array(z.string().min(1)).min(1),
  todasObligatorias: z.boolean(),
});
const Aceptacion = z.object({ ...Base, tipo: z.literal('aceptacion'), texto: z.string().min(1) });

export const CampoFormulario = z.discriminatedUnion('tipo', [Precargado, Fecha, OpcionUnica, SiNo, Casillas, Aceptacion]);
export type CampoFormulario = z.infer<typeof CampoFormulario>;

const Calificacion = z.object({ notaMinima: z.number().int().min(0).max(100), bloqueante: z.boolean() }).nullable();

/** Respuestas que el campo nombra en sus reglas, por clave. */
function nombradasEn(campo: CampoFormulario): Readonly<Record<string, readonly string[]>> {
  const una = (valor: string | undefined) => (valor === undefined ? [] : [valor]);
  if (campo.tipo === 'opcion_unica') return { correcta: una(campo.correcta), valorPorDefecto: una(campo.valorPorDefecto) };
  return campo.tipo === 'si_no' ? { alertaSi: campo.alertaSi, bloqueaSi: campo.bloqueaSi } : {};
}

/** Las que no están entre sus opciones (una alerta mal escrita nunca avisaría). */
function ajenasA(campo: CampoFormulario) {
  const opciones: readonly string[] = 'opciones' in campo ? campo.opciones : [];
  return Object.entries(nombradasEn(campo))
    .map(([clave, valores]) => ({ clave, valores: valores.filter((v) => !opciones.includes(v)) }))
    .filter((x) => x.valores.length > 0);
}

export const FormularioAsistencia = z
  .object({
    titulo: z.string().min(1),
    /** Línea bajo el título (empresa y proyecto). */
    subtitulo: z.string().optional(),
    descripcion: z.string().optional(),
    campos: z.array(CampoFormulario).min(1).max(LIMITES_ASISTENCIA.maxCampos),
    calificacion: Calificacion,
    /** Debajo del formulario, el QR y el enlace para reportar actos y condiciones inseguras (0029). */
    mostrarReportes: z.boolean().optional(),
  })
  .superRefine((f, ctx) => {
    const vistos = new Set<string>();
    f.campos.forEach((campo, i) => {
      if (vistos.has(campo.id)) ctx.addIssue({ code: 'custom', path: ['campos', i, 'id'], message: `el id «${campo.id}» está repetido` });
      vistos.add(campo.id);
      for (const ajenas of ajenasA(campo)) {
        const message = `«${ajenas.valores.join('», «')}» no está en las opciones`;
        ctx.addIssue({ code: 'custom', path: ['campos', i, ajenas.clave], message });
      }
    });
    if (f.calificacion && !f.campos.some((c) => (puntosDeCampo(c) ?? 0) > 0)) {
      ctx.addIssue({ code: 'custom', path: ['calificacion'], message: 'necesita al menos una pregunta con «correcta» y puntos' });
    }
  });
export type FormularioAsistencia = z.infer<typeof FormularioAsistencia>;

/** Formulario tal como se escribe en el editor, o sus errores (en español, con la ruta del campo). */
export function leerFormularioAsistencia(
  entrada: unknown,
): { readonly ok: true; readonly formulario: FormularioAsistencia } | { readonly ok: false; readonly errores: readonly string[] } {
  const r = FormularioAsistencia.safeParse(entrada, { error: z.locales.es().localeError });
  if (r.success) return { ok: true, formulario: r.data };
  const ruta = (path: readonly PropertyKey[]) => {
    const [primero, i, ...resto] = path;
    if (primero === 'campos' && typeof i === 'number') return [`campo ${i + 1}`, ...resto.map(String)].join(', ');
    return path.length > 0 ? path.map(String).join(', ') : 'formulario';
  };
  return { ok: false, errores: r.error.issues.map((issue) => `${ruta(issue.path)}: ${issue.message}`) };
}

export const RespuestaAsistencia = z.record(z.string(), z.union([z.string(), z.array(z.string()), z.boolean()]));
export type RespuestaAsistencia = z.infer<typeof RespuestaAsistencia>;

export const ResultadoAsistencia = z.object({
  puntaje: z.number().nullable(),
  aprobado: z.boolean().nullable(),
  alertas: z.array(z.string()),
  /** Respondió algo que deja el módulo pendiente (`bloqueaSi`), apruebe o no. */
  bloqueada: z.boolean(),
});
export type ResultadoAsistencia = z.infer<typeof ResultadoAsistencia>;

// ── API del portal ───────────────────────────────────────────────────────────────────────────────────────────

/** Campo sin las claves: ni la correcta, ni los puntos, ni las respuestas que avisan a SST o dejan pendiente el módulo. */
export const CampoPublico = z.discriminatedUnion('tipo', [
  Precargado,
  Fecha,
  OpcionUnica.omit({ correcta: true, puntos: true }),
  SiNo.omit({ alertaSi: true, bloqueaSi: true }),
  Casillas,
  Aceptacion,
]);
export type CampoPublico = z.infer<typeof CampoPublico>;

export const FormularioPublico = z.object({
  titulo: z.string(),
  subtitulo: z.string().optional(),
  descripcion: z.string().optional(),
  campos: z.array(CampoPublico),
  calificacion: Calificacion,
  mostrarReportes: z.boolean().optional(),
});
export type FormularioPublico = z.infer<typeof FormularioPublico>;

export const DatosPrecargados = z.object({
  nombre: z.string(),
  documento: z.string(),
  empresa: z.string().nullable(),
  cargo: z.string().nullable(),
  correo: z.string().nullable(),
});
export type DatosPrecargados = z.infer<typeof DatosPrecargados>;

/** `GET /api/{sst|contratistas}/modulos/:actividadId/asistencia`. */
export const AsistenciaModulo = z.object({
  formulario: FormularioPublico,
  precargados: DatosPrecargados,
  /** Datos del pre-registro que pide el formulario y la persona no tiene: los completa aquí, una sola vez. */
  faltantes: z.array(z.enum(PRECARGADOS_EDITABLES)),
  /** Empresas activas del catálogo; vacío si no hay que elegir. */
  empresas: z.array(z.object({ id: z.uuid(), nombre: z.string() })),
  yaRespondida: z.boolean(),
});
export type AsistenciaModulo = z.infer<typeof AsistenciaModulo>;

export const PreregistroPayload = z
  .object({
    empresa: SeleccionEmpresa.optional(),
    cargo: z.string().trim().min(2, 'Escribe tu cargo.').max(LIMITES_ASISTENCIA.cargo, 'El cargo es muy largo.').optional(),
    correo: z
      .string()
      .trim()
      .toLowerCase()
      .max(LIMITES_ASISTENCIA.correo, 'El correo es muy largo.')
      .pipe(z.email('Escribe un correo válido.'))
      .optional(),
  })
  .strict();
export type PreregistroPayload = z.infer<typeof PreregistroPayload>;

/** `PATCH /api/admin/personas/:id/preregistro`: SST corrige lo que la persona ya no puede cambiar. */
export const EditarPreregistroPayload = PreregistroPayload.refine(
  (c) => Object.values(c).some((v) => v !== undefined),
  'No hay cambios para guardar.',
);
export type EditarPreregistroPayload = z.infer<typeof EditarPreregistroPayload>;

/** `GET` y `PATCH /api/admin/personas/:id/preregistro` (solo rol sst). */
export const PreregistroPersona = z.object({
  personaId: z.uuid(),
  cargo: z.string().nullable(),
  correo: z.string().nullable(),
  /** Nombre de la empresa contratista (0012): si la tiene, manda sobre la de origen y no se cambia aquí. */
  empresaContratista: z.string().nullable(),
  empresaOrigenId: z.uuid().nullable(),
  empresaOrigenOtro: z.string().nullable(),
  /** Las activas, más la de la persona aunque ya no lo esté. */
  empresas: z.array(z.object({ id: z.uuid(), nombre: z.string() })),
});
export type PreregistroPersona = z.infer<typeof PreregistroPersona>;

export const RegistrarAsistenciaPayload = z
  .object({ respuestas: RespuestaAsistencia, preregistro: PreregistroPayload.optional() })
  .strict();
export type RegistrarAsistenciaPayload = z.infer<typeof RegistrarAsistenciaPayload>;

/** Respuesta del POST. `registrada: false`: no aprobó un formulario bloqueante o quedó `bloqueada`; puede intentar de nuevo. */
export const RegistroAsistencia = ResultadoAsistencia.extend({ registrada: z.boolean() });
export type RegistroAsistencia = z.infer<typeof RegistroAsistencia>;

// ── API del panel ────────────────────────────────────────────────────────────────────────────────────────────

/** El formulario llega sin validar: el servidor responde con todos sus errores, no solo el primero. */
export const FormularioModuloPayload = z.object({ formulario: z.unknown() }).strict();

export const AsistenciaRegistrada = z.object({
  id: z.uuid(),
  moduloId: z.uuid(),
  moduloTitulo: z.string(),
  /** Versión del programa que respondió. */
  version: z.number().int(),
  ciclo: z.number().int(),
  intento: z.number().int(),
  fecha: z.string(),
  datosPrecargados: DatosPrecargados,
  respuestas: z.array(z.object({ campoId: z.string(), etiqueta: z.string(), valor: z.string() })),
  calificacion: z.object({ puntaje: z.number(), aprobado: z.boolean(), notaMinima: z.number(), bloqueante: z.boolean() }).nullable(),
  alertas: z.array(z.string()),
  /** Contó como asistencia (`false`: intento sin aprobar de un formulario bloqueante). */
  valida: z.boolean(),
});
export type AsistenciaRegistrada = z.infer<typeof AsistenciaRegistrada>;

/** `GET /api/admin/personas/:id/asistencias` (solo rol sst; de la más reciente a la más antigua). */
export const AsistenciasPersona = z.object({ personaId: z.uuid(), asistencias: z.array(AsistenciaRegistrada) });
export type AsistenciasPersona = z.infer<typeof AsistenciasPersona>;

/** `?desde&hasta` del CSV: días de Bogotá, los dos incluidos. */
export const RangoAsistencias = z
  .object({ desde: z.iso.date('Elige la fecha inicial.'), hasta: z.iso.date('Elige la fecha final.') })
  .refine((r) => r.desde <= r.hasta, 'La fecha inicial debe ser anterior a la final.');
export type RangoAsistencias = z.infer<typeof RangoAsistencias>;
