import { sinBarraFinal } from '@volador/shared/utilidades';
import {
  CERTIFICADO_INDUCCION,
  FechaExpedicionSchema,
  REGLAS_ADMIN,
  TIPOS_TRABAJADOR,
  TrabajadorPayloadSchema,
  type Audiencia,
  type EstadoTrabajador,
  type ImportacionResultado,
  type TipoTrabajador,
  RUTA_CONFIRMAR_ENLACE_ADMIN,
} from '@volador/shared';
import { leerCsv, escribirCsv } from '../lib/csv.ts';
import { ErrorValidacion } from './errores.ts';
import type { FilaImportacion } from '../puertos/admin.ts';
import type { IdentificacionConTrabajador } from '../puertos/peligros.ts';
import type { Certificado } from '../puertos/certificados.ts';
import type { Intento } from '../puertos/evaluacion.ts';
import type { RegistroProgreso } from '../puertos/cursos.ts';
import { fechaBogota } from './certificados.ts';
import { err, ok, type Result } from './resultado.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Certificado vigente: no revocado, no archivado (renovado) y sin vencer (`hoy` en Bogotá, `aaaa-mm-dd`). Misma regla
 * que la función SQL `admin_personas_ciclo` (0032).
 */
export function certificadoVigente(c: Certificado | null, hoy: string): boolean {
  return c !== null && !c.revocado && c.archivadoAt === null && (c.venceEl === null || c.venceEl >= hoy);
}

/** Fue válido y ya pasó su último día de vigencia (uno revocado no cuenta como vencido). */
function certificadoVencido(c: Certificado | null, hoy: string): boolean {
  return c !== null && !c.revocado && c.venceEl !== null && c.venceEl < hoy;
}

/**
 * El certificado con el que se mide a la persona: el del ciclo actual o, mientras no lo tenga, el último de los
 * anteriores (de su misma audiencia). `todos` viene del más reciente al más antiguo.
 */
export function certificadoDeReferencia(
  actual: Certificado | null,
  todos: readonly Certificado[],
  audiencia: Audiencia,
): Certificado | null {
  if (actual) return actual;
  // El certificado de inducción (IND-) es de su propio programa: no se mezcla con el del trabajador ni con el de ingreso.
  const claseEsperada = { trabajador: undefined, contratista: 'ingreso_contratista', induccion: CERTIFICADO_INDUCCION.clase }[audiencia];
  const previo = todos.find((c) => c.archivadoAt === null && c.programaId !== null && c.datos.clase === claseEsperada);
  return previo ?? null;
}

/**
 * Misma regla que la función SQL `admin_personas_ciclo` (0032): completado = certificado del ciclo actual vigente;
 * vencido = su último certificado venció y aún no tiene el de la reinducción.
 */
export function estadoTrabajador(input: {
  /** Alguna actividad del programa con registro (o un video con avance). */
  readonly actividadIniciada: boolean;
  readonly progreso: RegistroProgreso | null;
  readonly intentos: readonly Intento[];
  readonly identificacion: boolean;
  /** El del ciclo actual o el último de los anteriores (`certificadoDeReferencia`). */
  readonly certificado: Certificado | null;
  /** Ciclo actual de la persona: con un certificado anterior nunca está completado. */
  readonly delCicloActual: boolean;
  /** `aaaa-mm-dd` en Bogotá. */
  readonly hoy: string;
}): EstadoTrabajador {
  const { certificado, hoy } = input;
  if (input.delCicloActual && certificadoVigente(certificado, hoy)) return 'completado';
  if (certificadoVencido(certificado, hoy)) return 'vencido';
  const sinActividad =
    !input.actividadIniciada &&
    (input.progreso?.segundosVistos ?? 0) === 0 &&
    input.intentos.length === 0 &&
    !input.identificacion &&
    !certificado;
  return sinActividad ? 'sin_iniciar' : 'en_progreso';
}

export function porcentajeCumplimiento(completados: number, total: number): number {
  return total === 0 ? 0 : Math.round((completados / total) * 1000) / 10;
}

export function tipoValido(valor: string | null): TipoTrabajador | null {
  return (TIPOS_TRABAJADOR as readonly (string | null)[]).includes(valor) ? (valor as TipoTrabajador) : null;
}

/** Encabezados aceptados (sin tildes ni mayúsculas): `cedula,nombre,cargo,tipo`. */
const COLUMNAS_IMPORTACION = [
  'cedula',
  'nombre',
  'cargo',
  'tipo',
  'fecha_expedicion',
  // Perfil laboral (opcional): prellena y bloquea la encuesta sociodemográfica.
  'tipo_documento',
  'area',
  'sede',
  'fecha_ingreso',
  'relacion_laboral',
  'forma_vinculacion',
  // Contratistas (0012): su empresa contratista (nombre y NIT; se crea si no existe).
  'empresa_contratista',
  'nit',
] as const;

/** Columnas de texto del perfil laboral → clave de `FilaImportacion.perfil`. */
const PERFIL_CSV = {
  tipo_documento: 'tipoDocumento',
  area: 'area',
  sede: 'sede',
  relacion_laboral: 'relacionLaboral',
  forma_vinculacion: 'formaVinculacion',
} as const;

const fechaCalendarioValida = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
type ColumnaImportacion = (typeof COLUMNAS_IMPORTACION)[number];

/** `Fecha de expedición` / `fecha_expedicion` / `FECHA EXPEDICION` → `fecha_expedicion`. */
function normalizarEncabezado(valor: string): string {
  const base = valor
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replaceAll(/[̀-ͯ]/g, '')
    .replaceAll(/[\s-]+/g, '_');
  const alias: Record<string, string> = {
    fecha_de_expedicion: 'fecha_expedicion',
    tipo_de_documento: 'tipo_documento',
    tipo_de_identificacion: 'tipo_documento',
    fecha_de_ingreso: 'fecha_ingreso',
    fecha_inicio_contrato: 'fecha_ingreso',
    forma_de_vinculacion: 'forma_vinculacion',
    sede_de_trabajo: 'sede',
    // Sin `empresa` ni `nit_empresa`: en las nóminas suelen ser la empresa propia (no la contratista).
    empresa_contratista_nombre: 'empresa_contratista',
    nit_contratista: 'nit',
    nit_empresa_contratista: 'nit',
  };
  return alias[base] ?? base;
}

/** `aaaa-mm-dd` o `dd/mm/aaaa` (como la muestra Excel en español) → `aaaa-mm-dd`; otro formato queda igual. */
export function normalizarFechaCsv(valor: string): string {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(valor.trim());
  return m ? `${m[3]}-${(m[2] ?? '').padStart(2, '0')}-${(m[1] ?? '').padStart(2, '0')}` : valor.trim();
}

const FilaImportacionSchema = TrabajadorPayloadSchema.omit({ fechaExpedicion: true });

/** Fila válida con su empresa contratista aún por resolver (nombre + NIT → id). */
export type FilaImportacionPreparada = FilaImportacion & {
  readonly empresaContratista?: { readonly nombre: string; readonly nit: string } | undefined;
  /** Línea del archivo (para reportar un error posterior a la validación, p. ej. sin programa de contratistas). */
  readonly linea: number;
};

/** NIT con dígitos, puntos y guion ("900.123.456-7"); los espacios se quitan. */
export function normalizarNit(valor: string): string | null {
  const nit = valor.replaceAll(/\s+/g, '');
  return /^\d[\d.-]{4,19}$/.test(nit) ? nit : null;
}

export interface ImportacionPreparada {
  readonly validas: readonly FilaImportacionPreparada[];
  readonly errores: ImportacionResultado['errores'];
}

/** Lee una columna de la fila actual (vacía si el archivo no la trae). */
type Leer = (columna: ColumnaImportacion) => string;

/** Resultado de una parte de la fila: su dato o el mensaje de error de la fila. */
type Parte<T> = { readonly ok: true; readonly dato: T } | { readonly ok: false; readonly mensaje: string };

type PerfilImportado = { -readonly [K in keyof NonNullable<FilaImportacion['perfil']>]?: string };

/** Columnas del encabezado reconocidas (con alias) → su posición. Exige cedula, nombre y tipo. */
function indicesDeEncabezado(campos: readonly string[]): Map<ColumnaImportacion, number> | null {
  const indices = new Map<ColumnaImportacion, number>();
  campos.forEach((campo, i) => {
    const nombre = normalizarEncabezado(campo);
    if ((COLUMNAS_IMPORTACION as readonly string[]).includes(nombre)) indices.set(nombre as ColumnaImportacion, i);
  });
  return indices.has('cedula') && indices.has('nombre') && indices.has('tipo') ? indices : null;
}

/** Cédula, nombre, cargo y tipo (el tipo acepta mayúsculas/minúsculas). */
function filaBase(leer: Leer) {
  const tipoTexto = leer('tipo');
  const tipo = TIPOS_TRABAJADOR.find((t) => t.toLowerCase() === tipoTexto.toLowerCase()) ?? tipoTexto;
  return FilaImportacionSchema.safeParse({ cedula: leer('cedula'), nombre: leer('nombre'), cargo: leer('cargo'), tipo });
}

/** Fecha de expedición opcional: vacía no cambia la registrada; con valor, debe ser válida. */
function fechaExpedicionDe(leer: Leer): Parte<string | null> {
  const texto = leer('fecha_expedicion');
  if (!texto) return { ok: true, dato: null };
  const fecha = FechaExpedicionSchema.safeParse(normalizarFechaCsv(texto));
  if (fecha.success) return { ok: true, dato: fecha.data };
  return {
    ok: false,
    mensaje: `Fecha de expedición inválida (usa aaaa-mm-dd o dd/mm/aaaa). ${fecha.error.issues[0]?.message ?? ''}`.trim(),
  };
}

/** Perfil laboral (opcional): texto de hasta 120 caracteres; la fecha de ingreso, una fecha válida. */
function perfilDe(leer: Leer): Parte<PerfilImportado> {
  const perfil: PerfilImportado = {};
  let error: string | null = null;
  for (const [columna, clave] of Object.entries(PERFIL_CSV) as [keyof typeof PERFIL_CSV, (typeof PERFIL_CSV)[keyof typeof PERFIL_CSV]][]) {
    const texto = leer(columna);
    if (texto.length > 120) error = `El campo ${columna} es muy largo (máx. 120 caracteres).`;
    else if (texto) perfil[clave] = texto;
  }
  const ingresoTexto = leer('fecha_ingreso');
  if (ingresoTexto) {
    const ingreso = normalizarFechaCsv(ingresoTexto);
    if (fechaCalendarioValida(ingreso)) perfil.fechaIngreso = ingreso;
    else error = 'Fecha de ingreso inválida (usa aaaa-mm-dd o dd/mm/aaaa).';
  }
  return error ? { ok: false, mensaje: error } : { ok: true, dato: perfil };
}

/**
 * Empresa contratista (solo contratistas): nombre y NIT juntos. En una fila de tipo Trabajador se ignoran (no se
 * rechaza la fila: la columna puede venir llena para toda la nómina).
 */
function empresaContratistaDe(leer: Leer, esContratista: boolean): Parte<FilaImportacionPreparada['empresaContratista']> {
  const nombre = esContratista ? leer('empresa_contratista') : '';
  const nitTexto = esContratista ? leer('nit') : '';
  if (!nombre && !nitTexto) return { ok: true, dato: undefined };
  if (!nombre || !nitTexto) return { ok: false, mensaje: 'La empresa contratista necesita nombre y NIT.' };
  if (nombre.length > 160) return { ok: false, mensaje: 'El nombre de la empresa contratista es muy largo (máx. 160 caracteres).' };
  const nit = normalizarNit(nitTexto);
  if (!nit) return { ok: false, mensaje: 'NIT inválido (solo números, puntos y guion; p. ej. 900.123.456-7).' };
  return { ok: true, dato: { nombre, nit } };
}

/** Una fila del archivo ya validada (sin mirar repetidas) o el mensaje de su primer error. */
function prepararFila(linea: number, leer: Leer): Parte<FilaImportacionPreparada> {
  const parsed = filaBase(leer);
  if (!parsed.success) return { ok: false, mensaje: parsed.error.issues[0]?.message ?? 'Fila inválida.' };
  const fecha = fechaExpedicionDe(leer);
  if (!fecha.ok) return fecha;
  const perfil = perfilDe(leer);
  if (!perfil.ok) return perfil;
  const empresa = empresaContratistaDe(leer, parsed.data.tipo === 'Contratista');
  if (!empresa.ok) return empresa;
  return {
    ok: true,
    dato: {
      linea,
      ...parsed.data,
      ...(empresa.dato ? { empresaContratista: empresa.dato } : {}),
      ...(fecha.dato !== null ? { fechaExpedicion: fecha.dato } : {}),
      ...(Object.keys(perfil.dato).length > 0 ? { perfil: perfil.dato } : {}),
    },
  };
}

/**
 * Valida un CSV `cedula,nombre,cargo,tipo` fila por fila (el número de fila es la línea del archivo). Una cédula
 * repetida dentro del archivo es error en la segunda aparición. El tipo acepta mayúsculas/minúsculas.
 */
export function prepararImportacion(csv: string): Result<ImportacionPreparada, ErrorValidacion> {
  const [encabezado, ...datos] = leerCsv(csv);
  if (!encabezado) return err(new ErrorValidacion('csv_vacio', 'El archivo no tiene filas.'));
  const indices = indicesDeEncabezado(encabezado.campos);
  if (!indices) {
    return err(
      new ErrorValidacion('csv_encabezado', 'La primera fila debe ser el encabezado cedula,nombre,cargo,tipo (descarga la plantilla).'),
    );
  }
  if (datos.length === 0) return err(new ErrorValidacion('csv_vacio', 'El archivo no tiene trabajadores (solo el encabezado).'));
  if (datos.length > REGLAS_ADMIN.maxFilasCsv) {
    return err(new ErrorValidacion('csv_grande', `Máximo ${REGLAS_ADMIN.maxFilasCsv} trabajadores por archivo.`));
  }

  const validas: FilaImportacionPreparada[] = [];
  const erroresFila: { fila: number; cedula: string | null; mensaje: string }[] = [];
  const vistas = new Map<string, number>();
  for (const { linea, campos } of datos) {
    const leer: Leer = (columna) => {
      const i = indices.get(columna);
      return i === undefined ? '' : (campos[i] ?? '').trim();
    };
    const fila = prepararFila(linea, leer);
    if (!fila.ok) {
      erroresFila.push({ fila: linea, cedula: leer('cedula') || null, mensaje: fila.mensaje });
      continue;
    }
    const repetida = vistas.get(fila.dato.cedula);
    if (repetida !== undefined) {
      erroresFila.push({ fila: linea, cedula: fila.dato.cedula, mensaje: `Cédula repetida (ya está en la fila ${repetida}).` });
      continue;
    }
    vistas.set(fila.dato.cedula, linea);
    validas.push(fila.dato);
  }
  return ok({ validas, errores: erroresFila });
}

/**
 * Exportación de peligros: una fila por peligro reportado del catálogo GTC 45 (insumo de la matriz) y, para la
 * inducción (0041), una fila por persona con sus tres respuestas abiertas. La columna «Programa» las distingue.
 */
export function csvPeligros(identificaciones: readonly IdentificacionConTrabajador[]): string {
  return escribirCsv(
    [
      'Fecha',
      'Cédula',
      'Nombre',
      'Cargo',
      'Área',
      'Actividad',
      'Categoría (GTC 45)',
      'Peligro',
      'Descripción',
      'Nivel percibido',
      'Control sugerido',
      'Observaciones',
      'Programa',
      'Tipo de vinculación',
      'Empresa de origen',
      'Peligros del puesto',
      'Peligros más urgentes',
      'Recomendaciones',
    ],
    identificaciones.flatMap((i) => (i.respuestas ? [filaAbierta(i)] : i.items.map((item) => filaCatalogo(i, item)))),
  );
}

const PROGRAMA_CATALOGO = 'Catálogo GTC 45';
const PROGRAMA_INDUCCION = 'Inducción de trabajadores y contratistas';

function filaCatalogo(i: IdentificacionConTrabajador, item: IdentificacionConTrabajador['items'][number]) {
  return [
    fechaBogota(new Date(i.createdAt)),
    i.trabajador.cedula,
    i.trabajador.nombre,
    i.trabajador.cargo,
    i.area,
    i.actividad,
    item.categoria,
    item.peligro,
    item.descripcion,
    item.nivelPercibido,
    item.controlSugerido,
    i.observaciones,
    PROGRAMA_CATALOGO,
    null,
    null,
    null,
    null,
    null,
  ];
}

/** Datos de la persona al enviar (snapshot); si faltan, los de la ficha. */
function personaDeIdentificacion(i: IdentificacionConTrabajador) {
  const p = i.datosPersona;
  const { cedula, nombre, cargo } = i.trabajador;
  return [p?.documento ?? cedula, p?.nombre ?? nombre, p?.cargo ?? cargo] as const;
}

function filaAbierta(i: IdentificacionConTrabajador) {
  const r = i.respuestas ?? {};
  const [documento, nombre, cargo] = personaDeIdentificacion(i);
  const vacias = Array.from({ length: 8 }, () => null);
  return [
    fechaBogota(new Date(i.createdAt)),
    documento,
    nombre,
    cargo,
    ...vacias,
    PROGRAMA_INDUCCION,
    i.datosPersona?.tipoVinculacion ?? null,
    i.datosPersona?.empresaOrigen ?? null,
    r['peligros_puesto'] ?? null,
    r['peligros_urgentes'] ?? null,
    r['recomendaciones'] ?? null,
  ];
}

/**
 * URL de retorno del enlace: SIEMPRE la ruta fija del portal más el id de la solicitud. Nada que llegue del
 * cliente entra aquí (sin redirecciones abiertas); el destino final tras ingresar también es fijo (`/admin`).
 */
export function urlRetornoEnlace(publicSiteUrl: string, solicitud: string): string {
  return `${sinBarraFinal(publicSiteUrl)}${RUTA_CONFIRMAR_ENLACE_ADMIN}?solicitud=${encodeURIComponent(solicitud)}`;
}
