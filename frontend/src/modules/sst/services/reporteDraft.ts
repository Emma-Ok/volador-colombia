import type { CamposReporte } from '@modules/sst/services/reporteReducer';
import { esTipoReporte } from '@volador/shared/reportes-reglas';

/**
 * Borrador del reporte en `sessionStorage` (sobrevive a una recarga, a perder la señal o a que venza la sesión; no
 * al cierre de la pestaña). Por persona: en un celular compartido nadie hereda el de otro. La foto no se guarda. La
 * clave de idempotencia sí: si el envío llegó y la respuesta se perdió, reenviarlo no crea otro reporte.
 */
export interface BorradorReporte {
  readonly campos: CamposReporte;
  readonly clave: string | null;
}

const PREFIJO = 'volador:sst:reporte:v1:';

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

const esRegistro = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function esCampos(v: unknown): v is CamposReporte {
  return (
    esRegistro(v) &&
    (v['tipo'] === '' || esTipoReporte(v['tipo'])) &&
    ['categoriaId', 'lugar', 'sede', 'descripcion'].every((k) => typeof v[k] === 'string')
  );
}

export function leerBorradorReporte(personaId: string): BorradorReporte | null {
  try {
    const value: unknown = JSON.parse(storage()?.getItem(PREFIJO + personaId) ?? 'null');
    if (!esRegistro(value) || !esCampos(value['campos'])) return null;
    return { campos: value['campos'], clave: typeof value['clave'] === 'string' ? value['clave'] : null };
  } catch {
    return null;
  }
}

export function guardarBorradorReporte(personaId: string, borrador: BorradorReporte): void {
  try {
    storage()?.setItem(PREFIJO + personaId, JSON.stringify(borrador));
  } catch {
    // Sin espacio o modo privado: el borrador es una ayuda, no un requisito.
  }
}

export function borrarBorradorReporte(personaId: string): void {
  try {
    storage()?.removeItem(PREFIJO + personaId);
  } catch {
    // Sin storage disponible: nada que borrar.
  }
}
