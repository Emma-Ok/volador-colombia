/**
 * Formatos digitales (0010): tipos del esquema y validación de las respuestas, SIN zod (la usan el navegador, para
 * validar paso a paso, y el backend, que es quien decide). La forma del esquema la valida zod en el backend
 * (`formatos.ts`); aquí solo las reglas de cada campo.
 */

export const TIPOS_CAMPO = [
  'texto',
  'numero',
  'fecha',
  'seleccion',
  'casillas',
  'si_no',
  'si_no_cual',
  'textarea',
  'texto_legal',
  /** Lista de fechas (hasta `max`), p. ej. la fecha de nacimiento de cada hijo. */
  'fechas',
  /** Lo calcula la app (edad, IMC, antigüedad…): no se pregunta y el servidor lo reescribe. */
  'calculado',
] as const;
export type TipoCampo = (typeof TIPOS_CAMPO)[number];

/** Datos que el servidor prellena (y bloquea) desde el perfil del trabajador. */
export const PRELLENAR_DESDE = [
  'nombre',
  'cedula',
  'empresa',
  'cargo',
  'fecha_hoy',
  'modalidad_vinculacion',
  // Perfil laboral (0011): se bloquean si el perfil los tiene; si no, el trabajador los diligencia y quedan en él.
  'tipo_documento',
  'nombres',
  'apellidos',
  'relacion_laboral',
  'forma_vinculacion',
  'fecha_ingreso',
  'sede',
  'area',
  // Contratistas (0013): su empresa contratista (nombre y NIT); si no la tiene, la diligencia.
  'empresa_contratista',
  'nit_contratista',
] as const;
export type PrellenarDesde = (typeof PRELLENAR_DESDE)[number];

/** Modalidad de vinculación del trabajador (se guarda en su perfil la primera vez que la diligencia). */
export const MODALIDADES_VINCULACION = ['directo', 'en_mision', 'contratista', 'subcontratista', 'visitante', 'proveedor', 'otro'] as const;
export type ModalidadVinculacion = (typeof MODALIDADES_VINCULACION)[number];

/** Respuesta válida en cualquier campo sensible: "Prefiero no responder". */
export const NO_RESPONDE = 'prefiero_no_responder';

/** Límites de texto y de la firma (PNG en data URL). */
export const LIMITES_FORMATO = {
  texto: 200,
  textarea: 1000,
  cual: 500,
  /** Bytes del PNG de la firma (decodificado). */
  firmaBytes: 300_000,
} as const;

/** Cálculos de los campos `calculado` (desde otros campos del mismo formato y la fecha de hoy). */
export const TIPOS_CALCULO = ['edad', 'antiguedad', 'imc', 'imc_redondeado', 'clasificacion_oms'] as const;
export type TipoCalculo = (typeof TIPOS_CALCULO)[number];

export interface CalculoCampo {
  readonly tipo: TipoCalculo;
  /** `edad` y `antiguedad`: campo `fecha` de origen. */
  readonly desde?: string | undefined;
  /** IMC: campos de peso (kg) y talla (m). */
  readonly peso?: string | undefined;
  readonly talla?: string | undefined;
}

/**
 * Respuesta equivalente en otro formato del trabajador: si ya lo envió, prellena este campo (editable). `mapa`
 * traduce valores (`{"si": "Sí"}`); sin él, se copia el valor (si/no ↔ Sí/No y opciones por texto).
 */
export interface EquivalenteCampo {
  readonly formato: string;
  readonly campo: string;
  readonly mapa?: Readonly<Record<string, string>> | undefined;
}

export interface OpcionCampo {
  readonly valor: string;
  readonly etiqueta: string;
  /** Al elegirla se pide "¿cuál?" (p. ej. "Otro"). */
  readonly pideCual?: boolean | undefined;
}

export interface CampoFormato {
  readonly id: string;
  readonly etiqueta: string;
  readonly tipo: TipoCampo;
  readonly obligatorio: boolean;
  readonly opciones?: readonly OpcionCampo[] | undefined;
  /** Dato sensible (salud): admite "Prefiero no responder" y solo lo ve el rol SST. */
  readonly sensible?: boolean | undefined;
  readonly prellenarDesde?: PrellenarDesde | undefined;
  readonly ayuda?: string | undefined;
  /** `texto_legal`: el texto (párrafos por línea; `## ` título, `- ` viñeta). */
  readonly texto?: string | undefined;
  /** `si_no_cual`: etiqueta del detalle que se pide al responder SÍ. */
  readonly etiquetaCual?: string | undefined;
  /** `numero`: rango. `fechas`: `max` = cuántas como máximo. */
  readonly min?: number | undefined;
  readonly max?: number | undefined;
  /** `numero`: decimales admitidos (sin él, solo enteros). */
  readonly decimales?: number | undefined;
  /** `calculado`: cómo se obtiene. */
  readonly calculo?: CalculoCampo | undefined;
  /** Unidad que acompaña al valor al mostrarlo (`años`, `kg/m²`). */
  readonly unidad?: string | undefined;
  readonly equivalente?: EquivalenteCampo | undefined;
  /** Columna de la matriz de Excel (`A`…`BS`); en `fechas`, la primera de `max` consecutivas. */
  readonly columna?: string | undefined;
}

export interface SeccionFormato {
  readonly id: string;
  readonly titulo: string;
  readonly descripcion?: string | undefined;
  readonly campos: readonly CampoFormato[];
}

export interface EsquemaFormato {
  readonly secciones: readonly SeccionFormato[];
  /** Sin firma, el formato se envía sin firmar (p. ej. la encuesta sociodemográfica). */
  readonly firma?: { readonly etiqueta: string } | undefined;
}

/** `seleccion` y `si_no_cual`: la opción y, si la pide, el detalle. */
export interface ValorConCual {
  readonly valor: string;
  readonly cual?: string | undefined;
}

/**
 * Valor de un campo: texto/textarea/fecha (`aaaa-mm-dd`) y si_no (`si` | `no`) → string; numero → number;
 * casillas y fechas → string[]; calculado → number | string; seleccion y si_no_cual → {valor, cual}. En un campo sensible, también `NO_RESPONDE`.
 */
export type ValorCampo = string | number | readonly string[] | ValorConCual;
export type DatosFormato = Readonly<Record<string, ValorCampo>>;

/** Motivo por el que un campo no es válido (la UI tiene el texto de cada uno). */
export type ErrorCampo = 'obligatorio' | 'invalido' | 'cual_obligatorio' | 'muy_largo' | 'fuera_de_rango';

export type ResultadoValidacion =
  { readonly ok: true; readonly datos: DatosFormato } | { readonly ok: false; readonly errores: Readonly<Record<string, ErrorCampo>> };

/** Campos que llevan respuesta (todos menos `texto_legal`). */
export function camposConValor(esquema: EsquemaFormato): CampoFormato[] {
  return esquema.secciones.flatMap((s) => s.campos.filter((c) => c.tipo !== 'texto_legal'));
}

/** ¿El formato tiene datos sensibles? (solo el rol SST ve sus respuestas). */
export function tieneDatosSensibles(esquema: EsquemaFormato): boolean {
  return camposConValor(esquema).some((c) => c.sensible === true);
}

function esValorConCual(v: unknown): v is ValorConCual {
  return (
    typeof v === 'object' &&
    v !== null &&
    !Array.isArray(v) &&
    'valor' in v &&
    typeof v.valor === 'string' &&
    (!('cual' in v) || v.cual === undefined || typeof v.cual === 'string')
  );
}

const vacio = (v: unknown) =>
  v === undefined || v === null || (typeof v === 'string' && v.trim() === '') || (Array.isArray(v) && v.length === 0);

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

function fechaValida(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !FECHA.test(valor)) return false;
  const d = new Date(`${valor}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === valor;
}

/** Máximo de fechas de un campo `fechas`. */
export const maxFechas = (campo: CampoFormato) => campo.max ?? 5;

type CampoValidado = { readonly valor?: ValorCampo; readonly error?: ErrorCampo };

/** Número escrito o enviado: acepta coma decimal ("1,70", así se escribe en Colombia); `NaN` si no es número. */
function aNumero(v: unknown): number {
  if (typeof v === 'number') return v;
  if (typeof v === 'string' && v.trim() !== '') return Number(v.trim().replace(',', '.'));
  return Number.NaN;
}

function validarTexto(campo: CampoFormato, valor: unknown): CampoValidado {
  if (typeof valor !== 'string') return { error: 'invalido' };
  const texto = valor.trim();
  const limite = campo.tipo === 'texto' ? LIMITES_FORMATO.texto : LIMITES_FORMATO.textarea;
  return texto.length > limite ? { error: 'muy_largo' } : { valor: texto };
}

/** Número con los decimales permitidos y dentro de `min`–`max`. */
function validarNumero(campo: CampoFormato, valor: unknown): CampoValidado {
  const n = aNumero(valor);
  if (!Number.isFinite(n)) return { error: 'invalido' };
  const factor = 10 ** (campo.decimales ?? 0);
  if (Math.abs(Math.round(n * factor) - n * factor) > 1e-6) return { error: 'invalido' };
  if ((campo.min !== undefined && n < campo.min) || (campo.max !== undefined && n > campo.max)) return { error: 'fuera_de_rango' };
  return { valor: n };
}

/** Lista de fechas: las vacías se ignoran; hasta `maxFechas`. */
function validarFechas(campo: CampoFormato, valor: unknown): CampoValidado {
  if (!Array.isArray(valor)) return { error: 'invalido' };
  const fechas = valor.filter((v) => !(typeof v === 'string' && v.trim() === ''));
  if (fechas.length > maxFechas(campo)) return { error: 'fuera_de_rango' };
  if (!fechas.every(fechaValida)) return { error: 'invalido' };
  if (fechas.length === 0) return campo.obligatorio ? { error: 'obligatorio' } : {};
  return { valor: fechas };
}

function validarCasillas(campo: CampoFormato, valor: unknown): CampoValidado {
  if (!Array.isArray(valor) || !valor.every((v): v is string => typeof v === 'string')) return { error: 'invalido' };
  const valores = new Set((campo.opciones ?? []).map((o) => o.valor));
  const unicos = [...new Set(valor)];
  return unicos.every((v) => valores.has(v)) ? { valor: unicos } : { error: 'invalido' };
}

/** Selección y Sí/No + ¿cuál?: el detalle solo existe (y es obligatorio) con SÍ o con la opción que lo pide. */
function validarConCual(campo: CampoFormato, valor: unknown): CampoValidado {
  if (!esValorConCual(valor)) return { error: 'invalido' };
  const siNo = campo.tipo === 'si_no_cual';
  const opciones = campo.opciones ?? [];
  const permitido = siNo ? valor.valor === 'si' || valor.valor === 'no' : opciones.some((o) => o.valor === valor.valor);
  if (!permitido) return { error: 'invalido' };
  const pide = siNo ? valor.valor === 'si' : opciones.some((o) => o.valor === valor.valor && o.pideCual === true);
  if (!pide) return { valor: { valor: valor.valor } };
  const cual = valor.cual?.trim() ?? '';
  if (cual === '') return { error: 'cual_obligatorio' };
  if (cual.length > LIMITES_FORMATO.cual) return { error: 'muy_largo' };
  return { valor: { valor: valor.valor, cual } };
}

/** Validador por tipo (los que llevan valor; `texto_legal` y `calculado` no se validan). */
const VALIDADORES: Readonly<
  Record<Exclude<TipoCampo, 'texto_legal' | 'calculado'>, (campo: CampoFormato, valor: unknown) => CampoValidado>
> = {
  texto: validarTexto,
  textarea: validarTexto,
  numero: validarNumero,
  fecha: (_campo, valor) => (fechaValida(valor) ? { valor } : { error: 'invalido' }),
  fechas: validarFechas,
  si_no: (_campo, valor) => (valor === 'si' || valor === 'no' ? { valor } : { error: 'invalido' }),
  casillas: validarCasillas,
  seleccion: validarConCual,
  si_no_cual: validarConCual,
};

/** Valida un campo y devuelve su valor normalizado (`undefined` = opcional sin responder). */
export function validarCampo(campo: CampoFormato, valor: unknown): CampoValidado {
  // Los calculados los pone el servidor (lo que mande el navegador se ignora).
  if (campo.tipo === 'texto_legal' || campo.tipo === 'calculado') return {};
  if (campo.sensible && valor === NO_RESPONDE) return { valor: NO_RESPONDE };
  if (vacio(valor) || (esValorConCual(valor) && valor.valor === '')) {
    return campo.obligatorio ? { error: 'obligatorio' } : {};
  }
  return VALIDADORES[campo.tipo](campo, valor);
}

/** Valida las respuestas contra el esquema: solo quedan los campos conocidos, normalizados. */
export function validarDatosFormato(esquema: EsquemaFormato, datos: Readonly<Record<string, unknown>>): ResultadoValidacion {
  const limpios: Record<string, ValorCampo> = {};
  const errores: Record<string, ErrorCampo> = {};
  for (const campo of camposConValor(esquema)) {
    const r = validarCampo(campo, datos[campo.id]);
    if (r.error) errores[campo.id] = r.error;
    else if (r.valor !== undefined) limpios[campo.id] = r.valor;
  }
  return Object.keys(errores).length > 0 ? { ok: false, errores } : { ok: true, datos: limpios };
}

/** Texto legible de una respuesta (PDF, resumen y panel). */
export function textoValor(
  campo: CampoFormato,
  valor: ValorCampo | undefined,
  textos: { readonly si: string; readonly no: string; readonly noResponde: string; readonly vacio: string },
): string {
  if (valor === undefined) return textos.vacio;
  if (valor === NO_RESPONDE) return textos.noResponde;
  const etiqueta = (v: string) => campo.opciones?.find((o) => o.valor === v)?.etiqueta ?? v;
  if (typeof valor === 'string') {
    if (campo.tipo === 'si_no') return valor === 'si' ? textos.si : textos.no;
    return valor;
  }
  if (typeof valor === 'number') return campo.unidad ? `${valor} ${campo.unidad}` : String(valor);
  if (Array.isArray(valor)) return valor.map(etiqueta).join(', ');
  const conCual = valor as ValorConCual;
  const siNo = conCual.valor === 'si' ? textos.si : textos.no;
  const base = campo.tipo === 'si_no_cual' ? siNo : etiqueta(conCual.valor);
  return conCual.cual ? `${base}: ${conCual.cual}` : base;
}

// ── Campos calculados ────────────────────────────────────────────────────────────────────────────────────────

/** Años cumplidos entre dos fechas `aaaa-mm-dd` (`null` si falta una o `desde` es posterior). */
export function aniosCumplidos(desde: string, hasta: string): number | null {
  if (!fechaValida(desde) || !fechaValida(hasta) || desde > hasta) return null;
  const [a1, m1, d1] = desde.split('-').map(Number) as [number, number, number];
  const [a2, m2, d2] = hasta.split('-').map(Number) as [number, number, number];
  return a2 - a1 - (m2 < m1 || (m2 === m1 && d2 < d1) ? 1 : 0);
}

const redondear = (n: number, decimales: number) => Math.round(n * 10 ** decimales) / 10 ** decimales;

/** IMC = peso (kg) / talla² (m), con dos decimales. */
export function calcularImc(peso: number, talla: number): number | null {
  if (Number.isNaN(peso) || Number.isNaN(talla) || peso <= 0 || talla <= 0) return null;
  return redondear(peso / (talla * talla), 2);
}

/** IMC redondeado a un decimal (el que clasifica). */
export const imcRedondeado = (imc: number) => redondear(imc, 1);

/** Clasificación de la OMS para adultos (mismas etiquetas que la matriz SST-FOR-011). */
export function clasificacionOms(imc: number): 'Bajo peso' | 'Normal' | 'Sobrepeso' | 'Obesidad' {
  const r = imcRedondeado(imc);
  if (r < 18.5) return 'Bajo peso';
  if (r < 25) return 'Normal';
  if (r < 30) return 'Sobrepeso';
  return 'Obesidad';
}

/**
 * Valores de los campos `calculado` a partir de las respuestas y la fecha de hoy (`aaaa-mm-dd`, Colombia). Un
 * cálculo sin datos (o con "Prefiero no responder") queda sin valor.
 */
export function calcularCampos(
  esquema: EsquemaFormato,
  datos: Readonly<Record<string, unknown>>,
  hoy: string,
): Record<string, number | string> {
  const salida: Record<string, number | string> = {};
  for (const campo of camposConValor(esquema)) {
    const calculo = campo.calculo;
    if (campo.tipo !== 'calculado' || !calculo) continue;
    const valor = calcular(calculo, datos, hoy);
    if (valor !== null) salida[campo.id] = valor;
  }
  return salida;
}

type Calculo = NonNullable<CampoFormato['calculo']>;

/** Un cálculo: años cumplidos (edad, antigüedad) o IMC (con dos decimales, redondeado o su clasificación). */
// eslint-disable-next-line sonarjs/function-return-type -- según el cálculo, el resultado es un número (edad, IMC) o un texto (clasificación).
function calcular(calculo: Calculo, datos: Readonly<Record<string, unknown>>, hoy: string): number | string | null {
  if (calculo.tipo === 'edad' || calculo.tipo === 'antiguedad') {
    const desde = calculo.desde === undefined ? undefined : datos[calculo.desde];
    return typeof desde === 'string' ? aniosCumplidos(desde, hoy) : null;
  }
  const numero = (id: string | undefined) => {
    const n = aNumero(id === undefined ? undefined : datos[id]);
    return Number.isFinite(n) ? n : null;
  };
  const peso = numero(calculo.peso);
  const talla = numero(calculo.talla);
  const imc = peso === null || talla === null ? null : calcularImc(peso, talla);
  if (imc === null) return null;
  if (calculo.tipo === 'imc') return imc;
  return calculo.tipo === 'imc_redondeado' ? imcRedondeado(imc) : clasificacionOms(imc);
}

/** Nombre para comparar: sin tildes, en minúsculas y con los espacios dobles reducidos a uno. */
export function normalizarNombre(nombre: string): string {
  return nombre.normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase().replaceAll(/\s+/gu, ' ').trim();
}

/** ¿El nombre escrito es el registrado? (firma escrita: sin tildes, mayúsculas ni espacios dobles). */
export function nombreCoincide(escrito: string, registrado: string): boolean {
  const esperado = normalizarNombre(registrado);
  return esperado !== '' && normalizarNombre(escrito) === esperado;
}
