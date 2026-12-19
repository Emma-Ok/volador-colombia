import {
  LIMITES_FORMATO,
  MODALIDADES_VINCULACION,
  NO_RESPONDE,
  calcularCampos,
  camposConValor,
  nombreCoincide,
  validarCampo,
  validarDatosFormato,
  type CampoFormato,
  type DatosFormato,
  type EsquemaFormato,
  type Firma,
  type ModalidadVinculacion,
  type PrellenarDesde,
  type ValorCampo,
  type ValorConCual,
} from '@volador/shared';
import { ErrorValidacion, errores } from './errores.ts';
import { err, ok, type Result } from './resultado.ts';
import type { PerfilLaboral } from '../puertos/formatos.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Datos del perfil que pueden prellenar un formato. */
export interface PerfilFormato extends PerfilLaboral {
  readonly nombre: string;
  readonly cedula: string;
  readonly empresa: string;
  /** Contratistas: su empresa contratista (0012), o `null`. */
  readonly empresaContratista?: { readonly nombre: string; readonly nit: string } | null;
  readonly cargo: string | null;
  /** `aaaa-mm-dd` (Colombia). */
  readonly hoy: string;
}

export interface Prellenado {
  readonly valores: Readonly<Record<string, ValorCampo>>;
  /** Campos que el trabajador no puede cambiar: el servidor los reescribe al validar. */
  readonly bloqueados: readonly string[];
}

/** Texto comparable: sin tildes, mayúsculas ni espacios. */
const normalizar = (texto: string) =>
  texto
    .normalize('NFD')
    .replaceAll(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replaceAll(/\s+/g, '');

/**
 * Nombre completo → nombres y apellidos. Solo es seguro con 2 palabras (nombre + apellido) o 4 (dos y dos); con
 * otro número se propone la división pero el trabajador puede corregirla.
 */
export function dividirNombre(nombre: string): { readonly nombres: string; readonly apellidos: string; readonly seguro: boolean } | null {
  const partes = nombre.trim().split(/\s+/).filter(Boolean);
  if (partes.length < 2) return null;
  const corte = partes.length >= 4 ? partes.length - 2 : 1;
  return {
    nombres: partes.slice(0, corte).join(' '),
    apellidos: partes.slice(corte).join(' '),
    seguro: partes.length === 2 || partes.length === 4,
  };
}

/**
 * Convierte un valor (del perfil o de otro formato) al tipo del campo destino. `null` si no cabe: una opción que no
 * existe, un "Prefiero no responder" en un campo que no lo admite, una fecha inválida…
 */
// eslint-disable-next-line sonarjs/function-return-type -- devuelve un `ValorCampo`, que es texto, número, lista u objeto según el campo.
export function convertirValor(
  origen: ValorCampo | null | undefined,
  destino: CampoFormato,
  mapa?: Readonly<Record<string, string>>,
): ValorCampo | null {
  if (origen === null || origen === undefined) return null;
  if (origen === NO_RESPONDE) return destino.sensible ? NO_RESPONDE : null;
  const texto = textoDeOrigen(origen, mapa);
  if (texto === null || texto.trim() === '') return null;
  const candidato = candidatoPara(destino, texto);
  if (candidato === null) return null;
  const r = validarCampo(destino, candidato);
  return r.error || r.valor === undefined ? null : r.valor;
}

/** Texto de un valor de origen (una lista no se convierte), pasado por el `mapa` de equivalencias si hay. */
function textoDeOrigen(origen: ValorCampo, mapa: Readonly<Record<string, string>> | undefined): string | null {
  const texto = textoCrudo(origen);
  if (texto === null || !mapa) return texto;
  return mapa[texto] ?? null;
}

function textoCrudo(origen: ValorCampo): string | null {
  if (typeof origen === 'string') return origen;
  if (typeof origen === 'number') return String(origen);
  return Array.isArray(origen) ? null : (origen as ValorConCual).valor;
}

/** "si" / "no" escritos de cualquier forma (Sí, SI, no…). */
function siNoDe(clave: string): 'si' | 'no' | null {
  if (clave === 'si' || clave === 'no') return clave;
  return null;
}

/** En un texto libre, un sí/no se escribe "Sí" / "No"; lo demás, tal cual. */
function textoLegible(texto: string, siNo: 'si' | 'no' | null): string {
  if (siNo === null) return texto;
  return siNo === 'si' ? 'Sí' : 'No';
}

/** Opción del campo por valor exacto o, si no, por valor o etiqueta normalizados (nunca una que pide "¿cuál?"). */
function opcionPara(destino: CampoFormato, texto: string, clave: string): ValorConCual | null {
  const opciones = destino.opciones ?? [];
  const opcion =
    opciones.find((o) => o.valor === texto) ?? opciones.find((o) => normalizar(o.valor) === clave || normalizar(o.etiqueta) === clave);
  return opcion && !opcion.pideCual ? { valor: opcion.valor } : null;
}

/** El valor de origen con la forma del campo destino (sin validar); `null` si ese tipo no se convierte. */
function candidatoPara(destino: CampoFormato, texto: string): unknown {
  const clave = normalizar(texto);
  switch (destino.tipo) {
    case 'texto':
    case 'textarea':
      return textoLegible(texto, siNoDe(clave));
    case 'si_no':
      return siNoDe(clave);
    case 'seleccion':
      return opcionPara(destino, texto, clave);
    case 'numero':
    case 'fecha':
      return texto;
    default:
      return null;
  }
}

type FuenteDirecta = Exclude<PrellenarDesde, 'nombres' | 'apellidos' | 'modalidad_vinculacion'>;

/** Dato del perfil para cada fuente (bloqueado); `convertir` = se ajusta al tipo del campo (opciones, fechas…). */
const DESDE_PERFIL: Readonly<
  Record<FuenteDirecta, { readonly leer: (p: PerfilFormato) => ValorCampo | null; readonly convertir: boolean }>
> = {
  nombre: { leer: (p) => p.nombre, convertir: false },
  cedula: { leer: (p) => p.cedula, convertir: false },
  empresa: { leer: (p) => p.empresa, convertir: false },
  fecha_hoy: { leer: (p) => p.hoy, convertir: false },
  empresa_contratista: { leer: (p) => p.empresaContratista?.nombre ?? null, convertir: false },
  nit_contratista: { leer: (p) => p.empresaContratista?.nit ?? null, convertir: false },
  cargo: { leer: (p) => p.cargo, convertir: true },
  tipo_documento: { leer: (p) => p.tipoDocumento, convertir: true },
  relacion_laboral: { leer: (p) => p.relacionLaboral, convertir: true },
  forma_vinculacion: { leer: (p) => p.formaVinculacion, convertir: true },
  fecha_ingreso: { leer: (p) => p.fechaIngreso, convertir: true },
  sede: { leer: (p) => p.sede, convertir: true },
  area: { leer: (p) => p.area, convertir: true },
};

/** Modalidad del perfil solo si es una opción del campo que no pide "¿cuál?"; si no, el trabajador la elige. */
function modalidadPara(campo: CampoFormato, perfil: PerfilFormato): ValorConCual | null {
  const opcion = campo.opciones?.find((o) => o.valor === perfil.modalidad);
  return campo.tipo === 'seleccion' && opcion && !opcion.pideCual ? { valor: opcion.valor } : null;
}

/** Valor del perfil para `prellenarDesde` y si se puede bloquear. */
function desdePerfil(campo: CampoFormato, perfil: PerfilFormato): { readonly valor: ValorCampo | null; readonly bloquear: boolean } {
  const fuente = campo.prellenarDesde;
  if (fuente === undefined) return { valor: null, bloquear: false };
  if (fuente === 'nombres' || fuente === 'apellidos') {
    const nombre = dividirNombre(perfil.nombre);
    return { valor: nombre?.[fuente] ?? null, bloquear: nombre?.seguro === true };
  }
  if (fuente === 'modalidad_vinculacion') return { valor: modalidadPara(campo, perfil), bloquear: true };
  const { leer, convertir } = DESDE_PERFIL[fuente];
  return { valor: convertir ? convertirValor(leer(perfil), campo) : leer(perfil), bloquear: true };
}

/**
 * Prellenado de un formato: lo que está en el perfil se bloquea (el servidor lo reescribe al validar); lo ya
 * respondido en otro formato (`equivalente`) se propone y el trabajador lo puede corregir.
 */
export function calcularPrellenado(
  esquema: EsquemaFormato,
  perfil: PerfilFormato,
  otrasRespuestas: ReadonlyMap<string, DatosFormato> = new Map(),
): Prellenado {
  const valores: Record<string, ValorCampo> = {};
  const bloqueados: string[] = [];
  for (const campo of camposConValor(esquema)) {
    const { valor, bloquear } = desdePerfil(campo, perfil);
    if (valor !== null && valor !== '') {
      valores[campo.id] = valor;
      if (bloquear) bloqueados.push(campo.id);
      continue;
    }
    const eq = campo.equivalente;
    if (!eq) continue;
    const sugerido = convertirValor(otrasRespuestas.get(eq.formato)?.[eq.campo], campo, eq.mapa);
    if (sugerido !== null) valores[campo.id] = sugerido;
  }
  return { valores, bloqueados };
}

/**
 * Respuestas del trabajador con los campos bloqueados reescritos desde el perfil, validadas contra el esquema y con
 * los campos calculados (edad, IMC, antigüedad…) a la fecha `hoy`.
 */
export function prepararDatos(
  esquema: EsquemaFormato,
  datos: Readonly<Record<string, unknown>>,
  prellenado: Prellenado,
  hoy: string,
): Result<DatosFormato, ErrorValidacion> {
  const combinados: Record<string, unknown> = { ...datos };
  for (const id of prellenado.bloqueados) combinados[id] = prellenado.valores[id];
  const resultado = validarDatosFormato(esquema, combinados);
  if (resultado.ok) return ok({ ...resultado.datos, ...calcularCampos(esquema, resultado.datos, hoy) });
  const [primero] = Object.keys(resultado.errores);
  const campo = camposConValor(esquema).find((c) => c.id === primero);
  return err(errores.formatoInvalido(campo?.etiqueta ?? primero ?? ''));
}

const opcionElegida = (valor: ValorCampo | undefined): string | null =>
  // eslint-disable-next-line sonarjs/different-types-comparison -- el dato viene de un jsonb: un `null` guardado haría fallar el `in`.
  typeof valor === 'object' && valor !== null && !Array.isArray(valor) && 'valor' in valor ? valor.valor : null;

/** Campo del perfil laboral que guarda cada fuente de prellenado (texto tal cual). */
const A_PERFIL: Partial<Record<PrellenarDesde, Exclude<keyof PerfilLaboral, 'modalidad'>>> = {
  tipo_documento: 'tipoDocumento',
  relacion_laboral: 'relacionLaboral',
  forma_vinculacion: 'formaVinculacion',
  fecha_ingreso: 'fechaIngreso',
  sede: 'sede',
  area: 'area',
};

/** Datos del perfil laboral diligenciados en el formato (se guardan solo si el perfil no los tenía). */
export function perfilDiligenciado(esquema: EsquemaFormato, datos: DatosFormato): Partial<PerfilLaboral> {
  const perfil: { -readonly [K in keyof PerfilLaboral]?: PerfilLaboral[K] } = {};
  for (const campo of camposConValor(esquema)) {
    const valor = datos[campo.id];
    const texto = valor === undefined || valor === NO_RESPONDE ? null : textoElegido(valor);
    if (!texto || campo.prellenarDesde === undefined) continue;
    if (campo.prellenarDesde === 'modalidad_vinculacion') {
      const modalidad = MODALIDADES_VINCULACION.find((m) => m === texto);
      if (modalidad) perfil.modalidad = modalidad;
      continue;
    }
    const clave = A_PERFIL[campo.prellenarDesde];
    if (clave) perfil[clave] = texto;
  }
  return perfil;
}

const textoElegido = (valor: ValorCampo): string | null => (typeof valor === 'string' ? valor : opcionElegida(valor));

/** Modalidad diligenciada en el formato (para guardarla en el perfil la primera vez). */
export function modalidadDiligenciada(esquema: EsquemaFormato, datos: DatosFormato): ModalidadVinculacion | null {
  return perfilDiligenciado(esquema, datos).modalidad ?? null;
}

/** Firma ya validada: los bytes del trazo, o el nombre escrito aceptado (el registrado, tal como está guardado). */
export type FirmaResuelta = { readonly tipo: 'trazo'; readonly png: Uint8Array } | { readonly tipo: 'escrita'; readonly nombre: string };

/**
 * Valida la firma del payload. El trazo debe ser un PNG razonable; la escrita, el nombre registrado (sin tildes,
 * mayúsculas ni espacios dobles). Nunca se confía en el cliente: se firma con el nombre registrado, no con lo escrito.
 */
export function resolverFirma(firma: Firma, nombreRegistrado: string): Result<FirmaResuelta, ErrorValidacion> {
  if (firma.tipo === 'trazo') {
    const png = decodificarFirma(firma.imagen);
    return png.ok ? ok({ tipo: 'trazo', png: png.valor }) : png;
  }
  if (!nombreCoincide(firma.nombre, nombreRegistrado)) return err(errores.firmaNombreNoCoincide(nombreRegistrado));
  return ok({ tipo: 'escrita', nombre: nombreRegistrado });
}

const PNG_FIRMA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** Firma en data URL → bytes PNG (firma PNG válida, tamaño acotado, dimensiones razonables). */
export function decodificarFirma(dataUrl: string): Result<Uint8Array, ErrorValidacion> {
  const bytes = pngDeDataUrl(dataUrl);
  if (!bytes || !PNG_FIRMA.every((b, i) => bytes[i] === b)) return err(errores.firmaInvalida());
  // IHDR: ancho y alto (big-endian) en los bytes 16–23.
  const vista = new DataView(bytes.buffer);
  const ancho = vista.getUint32(16);
  const alto = vista.getUint32(20);
  if (ancho < 50 || alto < 20 || ancho > 2000 || alto > 1000) return err(errores.firmaInvalida());
  return ok(bytes);
}

/** Bytes del base64 de una data URL PNG, o `null` si no lo es, no decodifica o su tamaño no es razonable. */
function pngDeDataUrl(dataUrl: string): Uint8Array | null {
  const prefijo = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefijo)) return null;
  let binario: string;
  try {
    binario = atob(dataUrl.slice(prefijo.length));
  } catch {
    return null;
  }
  if (binario.length < 64 || binario.length > LIMITES_FORMATO.firmaBytes) return null;
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.codePointAt(i) ?? 0;
  return bytes;
}

const compararClaves = (a: string, b: string) => {
  if (a === b) return 0;
  return a < b ? -1 : 1;
};

/** JSON con las claves ordenadas (la huella no depende del orden en que llegaron los campos). */
export function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (typeof valor === 'object' && valor !== null) {
    const entradas = Object.entries(valor)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => compararClaves(a, b))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonico(v)}`);
    return `{${entradas.join(',')}}`;
  }
  return JSON.stringify(valor);
}

export function nombreArchivoFormato(codigo: string, cedula: string): string {
  return `${codigo}-${cedula}.pdf`.replaceAll(/[^A-Za-z0-9._-]/g, '');
}
