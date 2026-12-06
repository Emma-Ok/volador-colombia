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
] as const;
export type TipoCampo = (typeof TIPOS_CAMPO)[number];

/** Datos que el servidor prellena (y bloquea) desde el perfil del trabajador. */
export const PRELLENAR_DESDE = ['nombre', 'cedula', 'empresa', 'cargo', 'fecha_hoy', 'modalidad_vinculacion'] as const;
export type PrellenarDesde = (typeof PRELLENAR_DESDE)[number];

/** Modalidad de vinculación del trabajador (se guarda en su perfil la primera vez que la diligencia). */
export const MODALIDADES_VINCULACION = [
  'directo',
  'en_mision',
  'contratista',
  'subcontratista',
  'visitante',
  'proveedor',
  'otro',
] as const;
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
  /** `numero`: rango. */
  readonly min?: number | undefined;
  readonly max?: number | undefined;
}

export interface SeccionFormato {
  readonly id: string;
  readonly titulo: string;
  readonly descripcion?: string | undefined;
  readonly campos: readonly CampoFormato[];
}

export interface EsquemaFormato {
  readonly secciones: readonly SeccionFormato[];
  readonly firma: { readonly etiqueta: string };
}

/** `seleccion` y `si_no_cual`: la opción y, si la pide, el detalle. */
export interface ValorConCual {
  readonly valor: string;
  readonly cual?: string | undefined;
}

/**
 * Valor de un campo: texto/textarea/fecha (`aaaa-mm-dd`) y si_no (`si` | `no`) → string; numero → number;
 * casillas → string[]; seleccion y si_no_cual → {valor, cual}. En un campo sensible, también `NO_RESPONDE`.
 */
export type ValorCampo = string | number | readonly string[] | ValorConCual;
export type DatosFormato = Readonly<Record<string, ValorCampo>>;

/** Motivo por el que un campo no es válido (la UI tiene el texto de cada uno). */
export type ErrorCampo = 'obligatorio' | 'invalido' | 'cual_obligatorio' | 'muy_largo' | 'fuera_de_rango';

export type ResultadoValidacion =
  | { readonly ok: true; readonly datos: DatosFormato }
  | { readonly ok: false; readonly errores: Readonly<Record<string, ErrorCampo>> };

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

/** Valida un campo y devuelve su valor normalizado (`undefined` = opcional sin responder). */
export function validarCampo(campo: CampoFormato, valor: unknown): { readonly valor?: ValorCampo; readonly error?: ErrorCampo } {
  if (campo.tipo === 'texto_legal') return {};
  if (campo.sensible && valor === NO_RESPONDE) return { valor: NO_RESPONDE };
  if (vacio(valor) || (esValorConCual(valor) && valor.valor === '')) {
    return campo.obligatorio ? { error: 'obligatorio' } : {};
  }
  const valores = new Set((campo.opciones ?? []).map((o) => o.valor));
  switch (campo.tipo) {
    case 'texto':
    case 'textarea': {
      if (typeof valor !== 'string') return { error: 'invalido' };
      const texto = valor.trim();
      return texto.length > (campo.tipo === 'texto' ? LIMITES_FORMATO.texto : LIMITES_FORMATO.textarea)
        ? { error: 'muy_largo' }
        : { valor: texto };
    }
    case 'numero': {
      const n = typeof valor === 'number' ? valor : typeof valor === 'string' ? Number(valor.trim()) : Number.NaN;
      if (!Number.isFinite(n) || !Number.isInteger(n)) return { error: 'invalido' };
      if ((campo.min !== undefined && n < campo.min) || (campo.max !== undefined && n > campo.max)) {
        return { error: 'fuera_de_rango' };
      }
      return { valor: n };
    }
    case 'fecha': {
      if (typeof valor !== 'string' || !FECHA.test(valor)) return { error: 'invalido' };
      const d = new Date(`${valor}T00:00:00Z`);
      return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== valor ? { error: 'invalido' } : { valor };
    }
    case 'si_no':
      return valor === 'si' || valor === 'no' ? { valor } : { error: 'invalido' };
    case 'casillas': {
      if (!Array.isArray(valor) || !valor.every((v): v is string => typeof v === 'string')) return { error: 'invalido' };
      const unicos = [...new Set(valor)];
      return unicos.every((v) => valores.has(v)) ? { valor: unicos } : { error: 'invalido' };
    }
    case 'seleccion':
    case 'si_no_cual': {
      if (!esValorConCual(valor)) return { error: 'invalido' };
      const permitido = campo.tipo === 'si_no_cual' ? valor.valor === 'si' || valor.valor === 'no' : valores.has(valor.valor);
      if (!permitido) return { error: 'invalido' };
      // Campo condicional: el detalle solo existe (y es obligatorio) con SÍ o con la opción que lo pide.
      const pide =
        campo.tipo === 'si_no_cual'
          ? valor.valor === 'si'
          : (campo.opciones ?? []).some((o) => o.valor === valor.valor && o.pideCual === true);
      if (!pide) return { valor: { valor: valor.valor } };
      const cual = valor.cual?.trim() ?? '';
      if (cual === '') return { error: 'cual_obligatorio' };
      if (cual.length > LIMITES_FORMATO.cual) return { error: 'muy_largo' };
      return { valor: { valor: valor.valor, cual } };
    }
  }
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
export function textoValor(campo: CampoFormato, valor: ValorCampo | undefined, textos: { readonly si: string; readonly no: string; readonly noResponde: string; readonly vacio: string }): string {
  if (valor === undefined) return textos.vacio;
  if (valor === NO_RESPONDE) return textos.noResponde;
  const etiqueta = (v: string) => campo.opciones?.find((o) => o.valor === v)?.etiqueta ?? v;
  if (typeof valor === 'number') return String(valor);
  if (typeof valor === 'string') {
    if (campo.tipo === 'si_no') return valor === 'si' ? textos.si : textos.no;
    return valor;
  }
  if (Array.isArray(valor)) return valor.map(etiqueta).join(', ');
  const conCual = valor as ValorConCual;
  const base = campo.tipo === 'si_no_cual' ? (conCual.valor === 'si' ? textos.si : textos.no) : etiqueta(conCual.valor);
  return conCual.cual ? `${base}: ${conCual.cual}` : base;
}
