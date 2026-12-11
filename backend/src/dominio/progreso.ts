import { REGLAS_PROGRESO, type HeartbeatPayload, type ProgresoVideo } from '@volador/shared';
import type { CambiosProgreso, RegistroProgreso } from '../puertos/cursos.ts';

// ── Lógica pura (sin E/S): el servidor es la única fuente de verdad del % visto ──────────────────────────────

export type MotivoRechazo = 'delta_no_positivo' | 'delta_excede_maximo' | 'delta_excede_tiempo_transcurrido';

export type ResultadoHeartbeat =
  { readonly ok: true; readonly cambios: Omit<CambiosProgreso, 'updatedAt'> } | { readonly ok: false; readonly motivo: MotivoRechazo };

interface EstadoAnterior {
  readonly segundosVistos: number;
  readonly maxPosicion: number;
  readonly completadoAt: string | null;
  /** ISO 8601 de la última actualización aceptada. */
  readonly updatedAt: string;
}

interface ReglasCurso {
  readonly duracionSeg: number;
  readonly porcentajeMinimo: number;
}

/** Porcentaje con dos decimales, en [0, 100]. */
export function porcentajeDe(segundosVistos: number, duracionSeg: number): number {
  const exacto = (segundosVistos / duracionSeg) * 100;
  return Math.min(100, Math.round(exacto * 100) / 100);
}

/**
 * Aplica un heartbeat al estado guardado.
 * Rechaza: delta ≤ 0, delta > 15 s, o delta mayor que los segundos reales transcurridos desde la última
 * actualización aceptada + 10 % (no se puede "ver" más rápido que el reloj: ni a 2× ni con latidos inventados).
 * Acepta: suma lo visto (tope: duración), avanza `maxPosicion` como mucho hasta lo visto + 5 s, y marca
 * `completadoAt` la primera vez que el porcentaje alcanza el mínimo del curso.
 */
export function calcularHeartbeat(
  estado: EstadoAnterior,
  curso: ReglasCurso,
  heartbeat: Pick<HeartbeatPayload, 'posicion' | 'delta'>,
  ahora: Date,
): ResultadoHeartbeat {
  const { delta } = heartbeat;
  const { deltaMaximoSeg, toleranciaSeg, toleranciaTiempoPct } = REGLAS_PROGRESO;

  if (Number.isNaN(delta) || delta <= 0) return { ok: false, motivo: 'delta_no_positivo' };
  if (delta > deltaMaximoSeg) return { ok: false, motivo: 'delta_excede_maximo' };

  const transcurridoSeg = (ahora.getTime() - Date.parse(estado.updatedAt)) / 1000;
  if (delta > transcurridoSeg * (1 + toleranciaTiempoPct)) return { ok: false, motivo: 'delta_excede_tiempo_transcurrido' };

  const segundosVistos = Math.min(estado.segundosVistos + delta, curso.duracionSeg);
  const posicionReportada = Math.min(Math.floor(heartbeat.posicion), curso.duracionSeg);
  const maxPosicion = Math.max(estado.maxPosicion, Math.min(posicionReportada, segundosVistos + toleranciaSeg));
  const porcentaje = porcentajeDe(segundosVistos, curso.duracionSeg);
  const completadoAt = estado.completadoAt ?? (porcentaje >= curso.porcentajeMinimo ? ahora.toISOString() : null);

  return { ok: true, cambios: { segundosVistos, maxPosicion, porcentaje, completadoAt } };
}

export function toProgresoVideo(registro: RegistroProgreso): ProgresoVideo {
  return {
    cursoId: registro.cursoId,
    segundosVistos: registro.segundosVistos,
    maxPosicion: registro.maxPosicion,
    porcentaje: registro.porcentaje,
    completado: registro.completadoAt !== null,
  };
}
