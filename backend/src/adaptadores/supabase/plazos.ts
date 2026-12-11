import type { PlazosRepository } from '../../puertos/plazos.ts';
import type { Db } from './cliente.ts';
import { fallo } from './comun.ts';

export function plazosRepository(db: Db): PlazosRepository {
  return {
    async find(empresaId) {
      const { data, error } = await db
        .from('empresa_ajustes')
        .select('recordatorio_cada_dias, certificado_vigencia_meses, aviso_vencimiento_dias, reinduccion_refirma_formatos, updated_at')
        .eq('empresa_id', empresaId)
        .maybeSingle();
      if (error) fallo('plazos.find', error);
      return (
        data && {
          repetirCadaDias: data.recordatorio_cada_dias,
          vigenciaMeses: data.certificado_vigencia_meses,
          avisoVencimientoDias: data.aviso_vencimiento_dias,
          refirmarFormatos: data.reinduccion_refirma_formatos,
          actualizadoEn: data.updated_at,
        }
      );
    },
    async guardar(empresaId, ajustes, adminId, updatedAt) {
      // Solo las columnas de plazos: el canal de reportes (misma fila) no cambia.
      const { error } = await db.from('empresa_ajustes').upsert(
        {
          empresa_id: empresaId,
          recordatorio_cada_dias: ajustes.repetirCadaDias,
          certificado_vigencia_meses: ajustes.vigenciaMeses,
          aviso_vencimiento_dias: ajustes.avisoVencimientoDias,
          reinduccion_refirma_formatos: ajustes.refirmarFormatos,
          updated_by: adminId,
          updated_at: updatedAt,
        },
        { onConflict: 'empresa_id' },
      );
      if (error) fallo('plazos.guardar', error);
    },
  };
}
