import { SITUACIONES_PERSONA, type SituacionPersona } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import type { SituacionesRepository } from '../../puertos/situacion.ts';
import { fallo, todasLasPaginas } from './comun.ts';
import { errores } from '../../dominio/errores.ts';
import { describirZod, log } from '../../lib/log.ts';

const FilaSchema = z.object({
  estado: z.enum(SITUACIONES_PERSONA),
  fecha_retiro: z.string().nullable(),
  motivo_retiro: z.string().nullable(),
  es_prueba: z.boolean(),
  admins: z.object({ nombre: z.string().nullable(), email: z.string() }).nullable(),
});

function aSituacion(raw: unknown): SituacionPersona {
  const fila = FilaSchema.safeParse(raw);
  if (!fila.success) {
    log.error('db_forma_inesperada', { origen: 'trabajadores.situacion', ...describirZod(fila.error) });
    throw errores.baseDeDatos();
  }
  const { estado, fecha_retiro, motivo_retiro, es_prueba, admins } = fila.data;
  return {
    situacion: estado,
    fechaRetiro: fecha_retiro,
    motivoRetiro: motivo_retiro,
    retiradoPor: admins && (admins.nombre ?? admins.email),
    esPrueba: es_prueba,
  };
}

export function situacionesRepository(db: Db): SituacionesRepository {
  return {
    async find(id, empresaId) {
      const { data, error } = await db
        .from('trabajadores')
        .select('estado, fecha_retiro, motivo_retiro, es_prueba, admins!trabajadores_retirado_por_fkey(nombre, email)')
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .maybeSingle();
      if (error) fallo('situaciones.find', error);
      return data && aSituacion(data);
    },
    async retirar(id, empresaId, { fecha, motivo, adminId }) {
      const { data, error } = await db
        .from('trabajadores')
        .update({ estado: 'retirado', fecha_retiro: fecha, motivo_retiro: motivo, retirado_por: adminId })
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .eq('estado', 'activo')
        .select('id');
      if (error) fallo('situaciones.retirar', error);
      return data.length > 0;
    },
    async reactivar(id, empresaId) {
      const { data, error } = await db
        .from('trabajadores')
        .update({ estado: 'activo', fecha_retiro: null, motivo_retiro: null, retirado_por: null })
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .eq('estado', 'retirado')
        .select('id');
      if (error) fallo('situaciones.reactivar', error);
      return data.length > 0;
    },
    async marcarPrueba(id, empresaId, esPrueba) {
      const { data, error } = await db
        .from('trabajadores')
        .update({ es_prueba: esPrueba })
        .eq('id', id)
        .eq('empresa_id', empresaId)
        .eq('es_prueba', !esPrueba)
        .select('id');
      if (error) fallo('situaciones.marcarPrueba', error);
      return data.length > 0;
    },
    async listCedulasRetiradas(empresaId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('trabajadores')
          .select('cedula')
          .eq('empresa_id', empresaId)
          .eq('estado', 'retirado')
          .order('cedula')
          .range(desde, hasta);
        if (error) fallo('situaciones.listCedulasRetiradas', error);
        return data;
      });
      return new Set(filas.map((f) => f.cedula));
    },
  };
}
