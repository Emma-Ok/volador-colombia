import type {
  AsistenciaRegistrada,
  AsistenciasPersona,
  EditarPreregistroPayload,
  EmpresaOrigen,
  EmpresasOrigen,
  PreregistroPersona,
} from '@volador/shared';
import { pareceCorreo } from '@volador/shared/utilidades';

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

/** Forma mínima (el backend la arma con el esquema compartido). */
export function isAsistenciasPersona(v: unknown): v is AsistenciasPersona {
  return esObjeto(v) && typeof v['personaId'] === 'string' && Array.isArray(v['asistencias']);
}

export function isEmpresasOrigen(v: unknown): v is EmpresasOrigen {
  return esObjeto(v) && Array.isArray(v['empresas']);
}

export interface ModuloAsistencias {
  readonly moduloId: string;
  readonly moduloTitulo: string;
  readonly asistencias: readonly AsistenciaRegistrada[];
}

/** Agrupa por módulo conservando el orden recibido (la más reciente primero). */
export function asistenciasPorModulo(asistencias: readonly AsistenciaRegistrada[]): ModuloAsistencias[] {
  const grupos = new Map<string, AsistenciaRegistrada[]>();
  for (const a of asistencias) grupos.set(a.moduloId, [...(grupos.get(a.moduloId) ?? []), a]);
  return [...grupos].map(([moduloId, lista]) => ({ moduloId, moduloTitulo: lista[0]?.moduloTitulo ?? '', asistencias: lista }));
}

/** Problema del rango antes de pedir el CSV (el servidor aplica lo mismo). */
export function problemaRango(desde: string, hasta: string): 'faltan' | 'alReves' | null {
  if (!desde || !hasta) return 'faltan';
  return desde <= hasta ? null : 'alReves';
}

/** Del día 1 del mes a hoy (`aaaa-mm-dd`). */
export function rangoDelMes(hoy: string): { readonly desde: string; readonly hasta: string } {
  return { desde: `${hoy.slice(0, 8)}01`, hasta: hoy };
}

export type FormularioEscrito =
  { readonly ok: true; readonly formulario: unknown } | { readonly ok: false; readonly motivo: 'vacio' | 'jsonInvalido' };

/** Texto del editor → JSON. Si es un formulario válido lo dice el servidor, con todos sus errores. */
export function leerFormularioEscrito(texto: string): FormularioEscrito {
  if (!texto.trim()) return { ok: false, motivo: 'vacio' };
  try {
    const formulario: unknown = JSON.parse(texto);
    // `null` significa "quitar" en la API: solo se envía con su botón.
    return formulario === null ? { ok: false, motivo: 'vacio' } : { ok: true, formulario };
  } catch {
    return { ok: false, motivo: 'jsonInvalido' };
  }
}

/** Posición (desde 1) de una empresa tras subirla o bajarla, como la pide la API. */
export function nuevoOrden(empresas: readonly EmpresaOrigen[], id: string, paso: -1 | 1): number {
  return empresas.findIndex((e) => e.id === id) + 1 + paso;
}

export function isPreregistroPersona(v: unknown): v is PreregistroPersona {
  return esObjeto(v) && typeof v['personaId'] === 'string' && Array.isArray(v['empresas']) && 'correo' in v;
}

/** Valor del selector de empresa cuando no está en la lista (se escribe a mano). */
export const OTRA_EMPRESA = 'otro';

/** Pre-registro tal como se edita. `empresa`: id del catálogo, `OTRA_EMPRESA` o vacío (sin empresa). */
export interface BorradorFicha {
  readonly empresa: string;
  readonly otraEmpresa: string;
  readonly cargo: string;
  readonly correo: string;
}
export type ErroresFicha = Readonly<Partial<Record<keyof BorradorFicha, true>>>;

export function borradorDeFicha(p: PreregistroPersona): BorradorFicha {
  return {
    empresa: p.empresaOrigenId ?? (p.empresaOrigenOtro === null ? '' : OTRA_EMPRESA),
    otraEmpresa: p.empresaOrigenOtro ?? '',
    cargo: p.cargo ?? '',
    correo: p.correo ?? '',
  };
}

type Cambio = { readonly error: ErroresFicha } | { readonly cambio: EditarPreregistroPayload } | null;

function cambioDeEmpresa(antes: BorradorFicha, { empresa, otraEmpresa }: BorradorFicha): Cambio {
  const otro = otraEmpresa.trim();
  if (empresa === antes.empresa && (empresa !== OTRA_EMPRESA || otro === antes.otraEmpresa)) return null;
  if (!empresa) return { error: { empresa: true } };
  if (empresa !== OTRA_EMPRESA) return { cambio: { empresa: { empresaOrigenId: empresa } } };
  return otro.length < 2 ? { error: { otraEmpresa: true } } : { cambio: { empresa: { otro } } };
}

function cambioDeTexto(clave: 'cargo' | 'correo', antes: BorradorFicha, b: BorradorFicha): Cambio {
  const valor = b[clave].trim();
  if (valor === antes[clave]) return null;
  const valido = clave === 'correo' ? pareceCorreo(valor) : valor.length >= 2;
  return valido ? { cambio: { [clave]: valor } } : { error: { [clave]: true } };
}

/**
 * Solo lo que cambió (`null`: nada), o los campos por corregir. Un dato que ya existe no se puede dejar vacío: se
 * le volvería a pedir a la persona.
 */
export function cambiosDeFicha(
  p: PreregistroPersona,
  b: BorradorFicha,
): { readonly errores: ErroresFicha } | { readonly cambios: EditarPreregistroPayload | null } {
  const antes = borradorDeFicha(p);
  const lista = [cambioDeEmpresa(antes, b), cambioDeTexto('cargo', antes, b), cambioDeTexto('correo', antes, b)].filter((c) => c !== null);
  const errores = lista.flatMap((c) => ('error' in c ? [c.error] : []));
  if (errores.length > 0) return { errores: Object.assign({}, ...errores) as ErroresFicha };
  const cambios = lista.flatMap((c) => ('cambio' in c ? [c.cambio] : []));
  return { cambios: cambios.length > 0 ? (Object.assign({}, ...cambios) as EditarPreregistroPayload) : null };
}
