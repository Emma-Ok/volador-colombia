import type { HeartbeatPayload, ProgresoVideo, SesionTrabajador } from '@volador/shared';
import { ErrorConflicto, ErrorValidacion, errores } from '../dominio/errores.ts';
import type { Curso, CursosRepository, ProgresoRepository, RegistroProgreso } from '../puertos/cursos.ts';
import type { ProgramaService } from './programa.ts';
import { calcularHeartbeat, toProgresoVideo } from '../dominio/progreso.ts';
import type { MotivoRechazo } from '../dominio/progreso.ts';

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
      // A la vez (el latido llega cada 10 s): el curso, que sea de su programa y su registro. Los dos rechazos son el mismo 404.
      const [curso, , existente] = await Promise.all([
        cursos.findActivoDeEmpresa(payload.cursoId, sesion.empresaId),
        programa.asegurarCurso(sesion, payload.cursoId),
        progreso.find(sesion.trabajadorId, payload.cursoId),
      ]);
      if (!curso) throw errores.cursoNoEncontrado();
      const duracionSeg = curso.duracionSeg;
      if (duracionSeg === null) throw errores.videoNoConfigurado();

      const registro = existente ?? (await progreso.ensure(sesion.trabajadorId, curso.id));
      // Primer avance: el video no puede empezar si su actividad está bloqueada (`depende_de`). Sin avance
      // aceptado no hay progreso posible, así que basta con revisarlo aquí (y no en cada heartbeat).
      if (registro.segundosVistos === 0) await programa.verificarDisponible(sesion, 'video', curso.id);
      const momento = ahora();
      const resultado = calcularHeartbeat(registro, { duracionSeg, porcentajeMinimo: curso.porcentajeMinimo }, payload, momento);
      if (!resultado.ok) throw new ErrorValidacion(resultado.motivo, MENSAJES_RECHAZO[resultado.motivo]);

      const actualizado = await progreso.updateSiNoCambio(registro.id, registro.updatedAt, {
        ...resultado.cambios,
        updatedAt: momento.toISOString(),
      });
      // Otro heartbeat del mismo trabajador ganó la carrera: no se suma dos veces el mismo tiempo.
      if (!actualizado) throw new ErrorConflicto('progreso_concurrente', 'Hubo otro reporte al mismo tiempo. Reintenta.');
      // Acaba de completarse: la actividad del video (y su registro de asistencia) quedan completas.
      if (registro.completadoAt === null && actualizado.completadoAt !== null) {
        await programa.sincronizar(sesion);
      }
      return toProgresoVideo(actualizado);
    },
  };
}
