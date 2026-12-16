import { AvisoTrabajadorSchema, type AvisoTrabajador } from '@volador/shared';
import { errores } from '../../dominio/errores.ts';
import { log } from '../../lib/log.ts';
import type { AvisosRepository } from '../../puertos/avisos.ts';
import type { Db } from './cliente.ts';
import type { Tables } from './database.types.ts';
import { fallo, lotes } from './comun.ts';

const COLUMNAS = 'id, evento, titulo, mensaje, enlace, leido_en, creado_en' as const;

type Fila = Pick<Tables<'avisos_trabajador'>, 'id' | 'evento' | 'titulo' | 'mensaje' | 'enlace' | 'leido_en' | 'creado_en'>;

function aAviso(fila: Fila): AvisoTrabajador {
  const { leido_en, creado_en, ...resto } = fila;
  const aviso = AvisoTrabajadorSchema.safeParse({ ...resto, leidoEn: leido_en, creadoEn: creado_en });
  if (!aviso.success) {
    log.error('aviso_invalido', { avisoId: fila.id });
    throw errores.baseDeDatos();
  }
  return aviso.data;
}

export function avisosRepository(db: Db): AvisosRepository {
  return {
    async crear(avisos) {
      const creados: string[] = [];
      for (const lote of lotes(avisos)) {
        const { data, error } = await db
          .from('avisos_trabajador')
          .upsert(
            lote.map((a) => ({
              empresa_id: a.empresaId,
              trabajador_id: a.trabajadorId,
              evento: a.evento,
              clave: a.clave,
              dia: a.dia,
              titulo: a.titulo,
              mensaje: a.mensaje,
              enlace: a.enlace,
            })),
            { onConflict: 'trabajador_id,clave', ignoreDuplicates: true },
          )
          .select('trabajador_id');
        if (error) fallo('avisos.crear', error);
        creados.push(...data.map((a) => a.trabajador_id));
      }
      return creados;
    },
    async listar(trabajadorId, limite) {
      const { data, error } = await db
        .from('avisos_trabajador')
        .select(COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .order('creado_en', { ascending: false })
        .order('id', { ascending: false })
        .limit(limite);
      if (error) fallo('avisos.listar', error);
      return data.map(aAviso);
    },
    async contarNoLeidos(trabajadorId) {
      const { count, error } = await db
        .from('avisos_trabajador')
        .select('id', { count: 'exact', head: true })
        .eq('trabajador_id', trabajadorId)
        .is('leido_en', null);
      if (error) fallo('avisos.contarNoLeidos', error);
      return count ?? 0;
    },
    async marcarLeido(trabajadorId, id, momento) {
      const { data, error } = await db
        .from('avisos_trabajador')
        .select('id, leido_en')
        .eq('id', id)
        .eq('trabajador_id', trabajadorId)
        .maybeSingle();
      if (error) fallo('avisos.marcarLeido', error);
      if (!data) return false;
      if (data.leido_en !== null) return true;
      const marcado = await db
        .from('avisos_trabajador')
        .update({ leido_en: momento })
        .eq('id', id)
        .eq('trabajador_id', trabajadorId)
        .is('leido_en', null);
      if (marcado.error) fallo('avisos.marcarLeido', marcado.error);
      return true;
    },
    async marcarTodos(trabajadorId, momento) {
      const { error } = await db
        .from('avisos_trabajador')
        .update({ leido_en: momento })
        .eq('trabajador_id', trabajadorId)
        .is('leido_en', null);
      if (error) fallo('avisos.marcarTodos', error);
    },
  };
}
