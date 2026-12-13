import { AUDIENCIAS } from '@volador/shared';
import type { Db } from './cliente.ts';
import type { PlazoCapacitacionRepository } from '../../puertos/plazoCapacitacion.ts';
import { fallo } from './comun.ts';
import { errores } from '../../dominio/errores.ts';
import { log } from '../../lib/log.ts';

const esAudiencia = (valor: string): valor is (typeof AUDIENCIAS)[number] => (AUDIENCIAS as readonly string[]).includes(valor);

/** Plazo de la capacitación (0033). El estado lo calcula `plazo_personas` (una sola definición en SQL). */
export function plazoCapacitacionRepository(db: Db): PlazoCapacitacionRepository {
  return {
    async findConfig(empresaId) {
      const { data, error } = await db
        .from('empresa_ajustes')
        .select('dias_para_completar, aviso_dias_antes, updated_at')
        .eq('empresa_id', empresaId)
        .maybeSingle();
      if (error) fallo('plazoCapacitacion.findConfig', error);
      return data && { diasParaCompletar: data.dias_para_completar, avisoDiasAntes: data.aviso_dias_antes, actualizadoEn: data.updated_at };
    },
    async guardarConfig(empresaId, config, adminId, updatedAt) {
      // Solo estas columnas: los demás plazos y el canal de reportes (misma fila) no cambian.
      const { error } = await db.from('empresa_ajustes').upsert(
        {
          empresa_id: empresaId,
          dias_para_completar: config.diasParaCompletar,
          aviso_dias_antes: config.avisoDiasAntes,
          updated_by: adminId,
          updated_at: updatedAt,
        },
        { onConflict: 'empresa_id' },
      );
      if (error) fallo('plazoCapacitacion.guardarConfig', error);
    },
    async contarPendientesSinFecha(empresaId) {
      const { data, error } = await db.rpc('plazo_pendientes_sin_fecha', { p_empresa_id: empresaId });
      if (error) fallo('plazoCapacitacion.contarPendientesSinFecha', error);
      return data;
    },
    async aplicarPendientes(empresaId, fechaLimite) {
      const { data, error } = await db.rpc('plazo_aplicar_pendientes', { p_empresa_id: empresaId, p_fecha: fechaLimite });
      if (error) fallo('plazoCapacitacion.aplicarPendientes', error);
      return data;
    },
    async dePersona(empresaId, trabajadorId, hoy) {
      const { data, error } = await db
        .rpc('plazo_personas', { p_empresa_id: empresaId, p_hoy: hoy, p_trabajador_id: trabajadorId })
        .maybeSingle();
      if (error) fallo('plazoCapacitacion.dePersona', error);
      if (!data) return null;
      if (!esAudiencia(data.audiencia)) {
        log.error('db_forma_inesperada', { origen: 'plazoCapacitacion.dePersona' });
        throw errores.baseDeDatos();
      }
      return { audiencia: data.audiencia, ciclo: data.ciclo, fechaLimite: data.fecha_limite, completado: data.completado };
    },
    async ampliar(trabajadorId, { audiencia, ciclo }, fechaLimite) {
      const { data, error } = await db
        .from('programa_inscripciones')
        .update({ fecha_limite: fechaLimite })
        .eq('trabajador_id', trabajadorId)
        .eq('audiencia', audiencia)
        .eq('ciclo', ciclo)
        .select('trabajador_id');
      if (error) fallo('plazoCapacitacion.ampliar', error);
      return data.length > 0;
    },
    async resumen(empresaId) {
      const { data, error } = await db.rpc('admin_resumen_plazos', { p_empresa_id: empresaId }).single();
      if (error) fallo('plazoCapacitacion.resumen', error);
      return { porVencer: data.por_vencer, vencidos: data.vencidos };
    },
  };
}
