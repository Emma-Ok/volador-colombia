import { REGLAS_PROGRESO, type HeartbeatPayload, type ProgresoVideo, type SesionTrabajador } from '@volador/shared';
import { AppError, errores } from '../lib/errors.ts';
import type { CambiosProgreso, Curso, CursosRepository, ProgresoRepository, RegistroProgreso } from '../repositories/types.ts';
import type { ProgramaService } from './programaService.ts';

// ── Lógica pura (sin E/S): el servidor es la única fuente de verdad del % visto ──────────────────────────────

export type MotivoRechazo = 'delta_no_positivo' | 'delta_excede_maximo' | 'delta_excede_tiempo_transcurrido';

export type ResultadoHeartbeat =
  | { readonly ok: true; readonly cambios: Omit<CambiosProgreso, 'updatedAt'> }
  | { readonly ok: false; readonly motivo: MotivoRechazo };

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

  if (!(delta > 0)) return { ok: false, motivo: 'delta_no_positivo' };
  if (delta > deltaMaximoSeg) return { ok: false, motivo: 'delta_excede_maximo' };

  const transcurridoSeg = (ahora.getTime() - Date.parse(estado.updatedAt)) / 1000;
  if (delta > transcurridoSeg * (1 + toleranciaTiempoPct)) return { ok: false, motivo: 'delta_excede_tiempo_transcurrido' };

  const segundosVistos = Math.min(estado.segundosVistos + delta, curso.duracionSeg);
  const posicionReportada = Math.min(Math.floor(heartbeat.posicion), curso.duracionSeg);
  const maxPosicion = Math.max(estado.maxPosicion, Math.min(posicionReportada, segundosVistos + toleranciaSeg));
  const porcentaje = porcentajeDe(segundosVistos, curso.duracionSeg);
  const completadoAt =
    estado.completadoAt ?? (porcentaje >= curso.porcentajeMinimo ? ahora.toISOString() : null);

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

const MENSAJES_RECHAZO: Record<MotivoRechazo, string> = {
  delta_no_positivo: 'El avance enviado no es válido.',
  delta_excede_maximo: 'El avance enviado supera el máximo permitido por reporte.',
  delta_excede_tiempo_transcurrido: 'El avance enviado es mayor que el tiempo transcurrido.',
};

// ── Servicio (orquesta repositorios) ─────────────────────────────────────────────────────────────────────────

export interface ProgresoServiceDeps {
  readonly cursos: CursosRepository;
  readonly progreso: ProgresoRepository;
  /** Programa del trabajador: dependencias (`depende_de`) y actividad del video al completarlo. */
  readonly programa: Pick<ProgramaService, 'sincronizar' | 'verificarDisponible' | 'asegurarCurso'>;
  readonly ahora: () => Date;
}

export interface ProgresoService {
  /** Registro del trabajador para el curso (lo crea en cero la primera vez: ancla del primer heartbeat). */
  obtenerOIniciar(trabajadorId: string, curso: Curso): Promise<RegistroProgreso>;
  registrarHeartbeat(sesion: SesionTrabajador, payload: HeartbeatPayload): Promise<ProgresoVideo>;
}

export function createProgresoService({ cursos, progreso, programa, ahora }: ProgresoServiceDeps): ProgresoService {
  return {
    obtenerOIniciar(trabajadorId, curso) {
      return progreso.ensure(trabajadorId, curso.id);
    },

    async registrarHeartbeat(sesion, payload) {
      const curso = await cursos.findActivoDeEmpresa(payload.cursoId, sesion.empresaId);
      if (!curso) throw errores.cursoNoEncontrado();
      await programa.asegurarCurso(sesion, curso.id);
      const duracionSeg = curso.duracionSeg;
      if (duracionSeg === null) throw errores.videoNoConfigurado();

      const registro = await progreso.ensure(sesion.trabajadorId, curso.id);
      // Primer avance: el video no puede empezar si su actividad está bloqueada (`depende_de`). Sin avance
      // aceptado no hay progreso posible, así que basta con revisarlo aquí (y no en cada heartbeat).
      if (registro.segundosVistos === 0) await programa.verificarDisponible(sesion, 'video', curso.id);
      const momento = ahora();
      const resultado = calcularHeartbeat(registro, { duracionSeg, porcentajeMinimo: curso.porcentajeMinimo }, payload, momento);
      if (!resultado.ok) throw new AppError(400, resultado.motivo, MENSAJES_RECHAZO[resultado.motivo]);

      const actualizado = await progreso.updateSiNoCambio(registro.id, registro.updatedAt, {
        ...resultado.cambios,
        updatedAt: momento.toISOString(),
      });
      // Otro heartbeat del mismo trabajador ganó la carrera: no se suma dos veces el mismo tiempo.
      if (!actualizado) throw new AppError(409, 'progreso_concurrente', 'Hubo otro reporte al mismo tiempo. Reintenta.');
      // Acaba de completarse: la actividad del video (y su registro de asistencia) quedan completas.
      if (registro.completadoAt === null && actualizado.completadoAt !== null) {
        await programa.sincronizar(sesion);
      }
      return toProgresoVideo(actualizado);
    },
  };
}
