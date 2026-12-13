/**
 * Respuestas de las evaluaciones de una persona en el panel: solo lectura y solo el rol `sst` (dato personal
 * sensible, Ley 1581). Cada consulta exitosa queda en `audit_log` sin las respuestas. Personas retiradas o de prueba
 * se ven igual: es historial.
 */
import type { RespuestasPersona } from '@volador/shared';
import { errores } from '../dominio/errores.ts';
import { armarRespuestasPersona } from '../dominio/respuestasEvaluacion.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { RespuestasEvaluacionRepository } from '../puertos/respuestasEvaluacion.ts';
import type { SituacionesRepository } from '../puertos/situacion.ts';
import { json } from './contenidoComun.ts';

export interface RespuestasEvaluacionServiceDeps {
  readonly respuestasEvaluacion: RespuestasEvaluacionRepository;
  readonly situaciones: Pick<SituacionesRepository, 'find'>;
  readonly auditoria: AuditoriaRepository;
}

export interface RespuestasEvaluacionService {
  /** `consulta` → 403 (sin consultar ni auditar); persona de otra empresa o inexistente → 404. */
  dePersona(admin: AdminSesionActiva, personaId: string): Promise<RespuestasPersona>;
}

export function createRespuestasEvaluacionService(deps: RespuestasEvaluacionServiceDeps): RespuestasEvaluacionService {
  const { respuestasEvaluacion, situaciones, auditoria } = deps;
  return {
    async dePersona(admin, personaId) {
      if (admin.rol !== 'sst') throw errores.soloSstRespuestas();
      if (!(await situaciones.find(personaId, admin.empresaId))) throw errores.trabajadorNoEncontrado();
      const resultado = armarRespuestasPersona(personaId, await respuestasEvaluacion.dePersona(personaId));
      await auditoria.registrar({
        adminId: admin.adminId,
        empresaId: admin.empresaId,
        accion: 'ver_respuestas_evaluacion',
        entidad: 'persona',
        entidadId: personaId,
        detalle: { antes: null, despues: json({ intentos: resultado.intentos.length }) },
      });
      return resultado;
    },
  };
}
