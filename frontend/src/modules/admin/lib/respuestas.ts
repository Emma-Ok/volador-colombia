import type { IntentoEvaluacionDetalle, RespuestasPersona } from '@volador/shared';
import { formatTemplate } from './admin';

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

/**
 * Aviso del reinicio automático en la ficha: con los intentos configurados en la evaluación de la versión fijada de
 * la persona (`{n}`) o, sin una evaluación concreta, el texto general («recibe sus intentos de nuevo»).
 */
export function textoReinicioAutomatico(
  maxIntentos: number | null | undefined,
  texts: { readonly intentosIntro: string; readonly intentosIntroGeneral: string },
): string {
  return maxIntentos && maxIntentos > 0 ? formatTemplate(texts.intentosIntro, { n: maxIntentos }) : texts.intentosIntroGeneral;
}
