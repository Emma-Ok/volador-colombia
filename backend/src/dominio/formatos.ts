import {
  LIMITES_FORMATO,
  MODALIDADES_VINCULACION,
  NO_RESPONDE,
  calcularCampos,
  camposConValor,
  validarCampo,
  validarDatosFormato,
  type CampoFormato,
  type DatosFormato,
  type EsquemaFormato,
  type ModalidadVinculacion,
  type ValorCampo,
  type ValorConCual,
} from '@volador/shared';
import { errores } from '../lib/errors.ts';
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
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, '');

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
export function convertirValor(origen: ValorCampo | null | undefined, destino: CampoFormato, mapa?: Readonly<Record<string, string>>): ValorCampo | null {
  if (origen === null || origen === undefined) return null;
  if (origen === NO_RESPONDE) return destino.sensible ? NO_RESPONDE : null;
  let texto: string | null =
    typeof origen === 'string' ? origen : typeof origen === 'number' ? String(origen) : Array.isArray(origen) ? null : (origen as ValorConCual).valor;
  if (texto === null) return null;
  if (mapa) texto = mapa[texto] ?? null;
  if (texto === null || texto.trim() === '') return null;
  const clave = normalizar(texto);
  let candidato: unknown;
  switch (destino.tipo) {
    case 'texto':
    case 'textarea':
      candidato = clave === 'si' ? 'Sí' : clave === 'no' ? 'No' : texto;
      break;
    case 'si_no':
      candidato = clave === 'si' ? 'si' : clave === 'no' ? 'no' : null;
      break;
    case 'seleccion': {
      const opcion =
        destino.opciones?.find((o) => o.valor === texto) ??
        destino.opciones?.find((o) => normalizar(o.valor) === clave || normalizar(o.etiqueta) === clave);
      candidato = opcion && !opcion.pideCual ? { valor: opcion.valor } : null;
      break;
    }
    case 'numero':
    case 'fecha':
      candidato = texto;
      break;
    default:
      candidato = null;
  }
  if (candidato === null) return null;
  const r = validarCampo(destino, candidato);
  return r.error || r.valor === undefined ? null : r.valor;
}

/** Valor del perfil para `prellenarDesde` y si se puede bloquear. */
function desdePerfil(campo: CampoFormato, perfil: PerfilFormato): { readonly valor: ValorCampo | null; readonly bloquear: boolean } {
  const nombre = dividirNombre(perfil.nombre);
  switch (campo.prellenarDesde) {
    case 'nombre':
      return { valor: perfil.nombre, bloquear: true };
    case 'cedula':
      return { valor: perfil.cedula, bloquear: true };
    case 'empresa':
      return { valor: perfil.empresa, bloquear: true };
    case 'cargo':
      return { valor: convertirValor(perfil.cargo, campo), bloquear: true };
    case 'fecha_hoy':
      return { valor: perfil.hoy, bloquear: true };
    case 'nombres':
      return { valor: nombre?.nombres ?? null, bloquear: nombre?.seguro === true };
    case 'apellidos':
      return { valor: nombre?.apellidos ?? null, bloquear: nombre?.seguro === true };
    case 'modalidad_vinculacion': {
      // Solo si es una opción del campo que no pide "¿cuál?"; si no, el trabajador la elige.
      const opcion = campo.opciones?.find((o) => o.valor === perfil.modalidad);
      return { valor: campo.tipo === 'seleccion' && opcion && !opcion.pideCual ? { valor: opcion.valor } : null, bloquear: true };
    }
    case 'tipo_documento':
      return { valor: convertirValor(perfil.tipoDocumento, campo), bloquear: true };
    case 'relacion_laboral':
      return { valor: convertirValor(perfil.relacionLaboral, campo), bloquear: true };
    case 'forma_vinculacion':
      return { valor: convertirValor(perfil.formaVinculacion, campo), bloquear: true };
    case 'fecha_ingreso':
      return { valor: convertirValor(perfil.fechaIngreso, campo), bloquear: true };
    case 'sede':
      return { valor: convertirValor(perfil.sede, campo), bloquear: true };
    case 'area':
      return { valor: convertirValor(perfil.area, campo), bloquear: true };
    case 'empresa_contratista':
      return { valor: perfil.empresaContratista?.nombre ?? null, bloquear: true };
    case 'nit_contratista':
      return { valor: perfil.empresaContratista?.nit ?? null, bloquear: true };
    case undefined:
      return { valor: null, bloquear: false };
  }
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
export function prepararDatos(esquema: EsquemaFormato, datos: Readonly<Record<string, unknown>>, prellenado: Prellenado, hoy: string): DatosFormato {
  const combinados: Record<string, unknown> = { ...datos };
  for (const id of prellenado.bloqueados) combinados[id] = prellenado.valores[id];
  const resultado = validarDatosFormato(esquema, combinados);
  if (resultado.ok) return { ...resultado.datos, ...calcularCampos(esquema, resultado.datos, hoy) };
  const [primero] = Object.keys(resultado.errores);
  const campo = camposConValor(esquema).find((c) => c.id === primero);
  throw errores.formatoInvalido(campo?.etiqueta ?? primero ?? '');
}

const opcionElegida = (valor: ValorCampo | undefined): string | null =>
  typeof valor === 'object' && valor !== null && !Array.isArray(valor) && 'valor' in valor ? valor.valor : null;

/** Datos del perfil laboral diligenciados en el formato (se guardan solo si el perfil no los tenía). */
export function perfilDiligenciado(esquema: EsquemaFormato, datos: DatosFormato): Partial<PerfilLaboral> {
  const perfil: { -readonly [K in keyof PerfilLaboral]?: PerfilLaboral[K] } = {};
  for (const campo of camposConValor(esquema)) {
    const valor = datos[campo.id];
    if (valor === undefined || valor === NO_RESPONDE) continue;
    const texto = typeof valor === 'string' ? valor : opcionElegida(valor);
    if (!texto) continue;
    switch (campo.prellenarDesde) {
      case 'modalidad_vinculacion':
      {
        const modalidad = MODALIDADES_VINCULACION.find((m) => m === texto);
        if (modalidad) perfil.modalidad = modalidad;
        break;
      }
      case 'tipo_documento':
        perfil.tipoDocumento = texto;
        break;
      case 'relacion_laboral':
        perfil.relacionLaboral = texto;
        break;
      case 'forma_vinculacion':
        perfil.formaVinculacion = texto;
        break;
      case 'fecha_ingreso':
        perfil.fechaIngreso = texto;
        break;
      case 'sede':
        perfil.sede = texto;
        break;
      case 'area':
        perfil.area = texto;
        break;
      default:
        break;
    }
  }
  return perfil;
}

/** Modalidad diligenciada en el formato (para guardarla en el perfil la primera vez). */
export function modalidadDiligenciada(esquema: EsquemaFormato, datos: DatosFormato): ModalidadVinculacion | null {
  return perfilDiligenciado(esquema, datos).modalidad ?? null;
}

const PNG_FIRMA = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

/** Firma en data URL → bytes PNG (firma PNG válida, tamaño acotado, dimensiones razonables). */
export function decodificarFirma(dataUrl: string): Uint8Array {
  const prefijo = 'data:image/png;base64,';
  if (!dataUrl.startsWith(prefijo)) throw errores.firmaInvalida();
  let binario: string;
  try {
    binario = atob(dataUrl.slice(prefijo.length));
  } catch {
    throw errores.firmaInvalida();
  }
  if (binario.length < 64 || binario.length > LIMITES_FORMATO.firmaBytes) throw errores.firmaInvalida();
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  if (!PNG_FIRMA.every((b, i) => bytes[i] === b)) throw errores.firmaInvalida();
  // IHDR: ancho y alto (big-endian) en los bytes 16–23.
  const vista = new DataView(bytes.buffer);
  const ancho = vista.getUint32(16);
  const alto = vista.getUint32(20);
  if (ancho < 50 || alto < 20 || ancho > 2000 || alto > 1000) throw errores.firmaInvalida();
  return bytes;
}

/** JSON con las claves ordenadas (la huella no depende del orden en que llegaron los campos). */
export function canonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(canonico).join(',')}]`;
  if (typeof valor === 'object' && valor !== null) {
    const entradas = Object.entries(valor)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entradas.map(([k, v]) => `${JSON.stringify(k)}:${canonico(v)}`).join(',')}}`;
  }
  return JSON.stringify(valor);
}

export function nombreArchivoFormato(codigo: string, cedula: string): string {
  return `${codigo}-${cedula}.pdf`.replace(/[^A-Za-z0-9._-]/g, '');
}
