import type { IntentoEvaluacionDetalle, RespuestasPersona } from '@volador/shared';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/** Forma mínima (el backend la arma con el esquema compartido). */
export function isRespuestasPersona(value: unknown): value is RespuestasPersona {
  return isRecord(value) && typeof value['personaId'] === 'string' && Array.isArray(value['intentos']);
}

export interface ModuloRespuestas {
  readonly moduloId: string;
  readonly moduloTitulo: string;
  readonly intentos: readonly IntentoEvaluacionDetalle[];
}

/** Agrupa por módulo conservando el orden recibido (el intento más reciente primero en cada módulo). */
export function agruparPorModulo(intentos: readonly IntentoEvaluacionDetalle[]): ModuloRespuestas[] {
  const grupos = new Map<string, { moduloTitulo: string; intentos: IntentoEvaluacionDetalle[] }>();
  for (const intento of intentos) {
    const grupo = grupos.get(intento.moduloId) ?? { moduloTitulo: intento.moduloTitulo, intentos: [] };
    grupo.intentos.push(intento);
    grupos.set(intento.moduloId, grupo);
  }
  return [...grupos].map(([moduloId, g]) => ({ moduloId, moduloTitulo: g.moduloTitulo, intentos: g.intentos }));
}
