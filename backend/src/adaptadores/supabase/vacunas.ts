import { VACUNAS, type ConfigVacunas, type VacunaId } from '@volador/shared';
import { z } from 'zod';
import { CONFIG_VACUNAS_POR_DEFECTO } from '../../dominio/vacunas.ts';
import type { DosisRegistrada, VacunasRepository } from '../../puertos/vacunas.ts';
import type { Db } from './cliente.ts';
import { aJson, fallo, todasLasPaginas } from './comun.ts';
import { filas } from './contratistas.ts';

const DOSIS_COLUMNAS = 'id, trabajador_id, requisito, dosis, fecha_dosis, created_at, contratista_dosis_revision(estado, motivo)' as const;

const DosisRowSchema = z.object({
  id: z.string(),
  trabajador_id: z.string(),
  requisito: z.enum(VACUNAS),
  dosis: z.number(),
  fecha_dosis: z.string().nullable(),
  created_at: z.string(),
  contratista_dosis_revision: z.object({ estado: z.enum(['aprobada', 'rechazada']), motivo: z.string().nullable() }).nullable(),
});

function toDosis(f: z.infer<typeof DosisRowSchema>): DosisRegistrada {
  return {
    trabajadorId: f.trabajador_id,
    vacuna: f.requisito,
    archivoId: f.id,
    dosis: f.dosis,
    fechaAplicacion: f.fecha_dosis,
    subidoAt: f.created_at,
    revision: f.contratista_dosis_revision,
  };
}

/** P0002 de `contratista_revisar_dosis`: la dosis ya no está como la vio quien revisa. */
const DOSIS_CAMBIO = 'P0002';

export function vacunasRepository(db: Db): VacunasRepository {
  return {
    async config(empresaId) {
      const [esquema, ajustes] = await Promise.all([
        db.from('vacunas_esquema').select('vacuna, dias_desde_anterior').eq('empresa_id', empresaId).order('vacuna').order('dosis'),
        db.from('empresa_ajustes').select('margen_atraso_vacuna_dias').eq('empresa_id', empresaId).maybeSingle(),
      ]);
      if (esquema.error) fallo('vacunas.config', esquema.error);
      if (ajustes.error) fallo('vacunas.config', ajustes.error);
      const diasDe = (vacuna: VacunaId): ConfigVacunas['esquema'][VacunaId] => {
        const dias = esquema.data.filter((f) => f.vacuna === vacuna).map((f) => f.dias_desde_anterior);
        return dias.length > 0 ? dias : CONFIG_VACUNAS_POR_DEFECTO.esquema[vacuna];
      };
      return {
        esquema: {
          vacuna_tetano: diasDe('vacuna_tetano'),
          vacuna_fiebre_amarilla: diasDe('vacuna_fiebre_amarilla'),
        },
        margenDias: ajustes.data?.margen_atraso_vacuna_dias ?? CONFIG_VACUNAS_POR_DEFECTO.margenDias,
      };
    },
    async guardarConfig(empresaId, adminId, { esquema, margenDias }, detalle) {
      const { error } = await db.rpc('vacunas_guardar_esquema', {
        p_empresa_id: empresaId,
        p_admin_id: adminId,
        p_esquema: aJson(VACUNAS.flatMap((vacuna) => esquema[vacuna].map((dias, i) => ({ vacuna, dosis: i + 1, dias })))),
        p_margen: margenDias,
        p_detalle: aJson(detalle),
      });
      if (error) fallo('vacunas.guardarConfig', error);
    },
    async listDosis(trabajadorId) {
      const { data, error } = await db
        .from('contratista_archivos')
        .select(DOSIS_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .in('requisito', [...VACUNAS])
        .order('created_at', { ascending: false })
        .order('id', { ascending: false });
      if (error) fallo('vacunas.listDosis', error);
      return filas('vacunas.listDosis', DosisRowSchema, data).map(toDosis);
    },
    async listDosisEmpresa(empresaId) {
      const leidas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('contratista_archivos')
          .select(`${DOSIS_COLUMNAS}, trabajadores!inner(empresa_id, vigente, tipo)`)
          .eq('trabajadores.empresa_id', empresaId)
          .eq('trabajadores.vigente', true)
          .eq('trabajadores.tipo', 'Contratista')
          .in('requisito', [...VACUNAS])
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(desde, hasta);
        if (error) fallo('vacunas.listDosisEmpresa', error);
        return data;
      });
      return filas('vacunas.listDosisEmpresa', DosisRowSchema, leidas).map(toDosis);
    },
    async revisar({ archivoId, empresaId, adminId, antes, estado, motivo, detalle }) {
      const { error } = await db.rpc('contratista_revisar_dosis', {
        p_archivo_id: archivoId,
        p_empresa_id: empresaId,
        p_admin_id: adminId,
        p_antes: antes,
        p_estado: estado,
        // El generador de tipos no marca los argumentos que admiten null.
        p_motivo: motivo as string,
        p_detalle: aJson(detalle),
      });
      if (error?.code === DOSIS_CAMBIO) return false;
      if (error) fallo('vacunas.revisar', error);
      return true;
    },
  };
}
