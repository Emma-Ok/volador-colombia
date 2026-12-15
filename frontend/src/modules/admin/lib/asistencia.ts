import type { AsistenciaRegistrada, AsistenciasPersona, EmpresaOrigen, EmpresasOrigen } from '@volador/shared';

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
