import {
  DestinatariosNotificacionSchema,
  EventoNotificacionSchema,
  NotificacionSchema,
  ParametrosNotificacionSchema,
  PrioridadNotificacionSchema,
  ROLES_ADMIN,
  type Notificacion,
} from '@volador/shared';
import { z } from 'zod';
import { EVENTOS_CLASIFICADOS, eventosDeCategoria } from '@volador/shared/notificaciones/categorias-reglas';
import type { Db } from './cliente.ts';
import type { Tables } from './database.types.ts';
import { aJson, fallo, lotes } from './comun.ts';
import { errores } from '../../dominio/errores.ts';
import { log } from '../../lib/log.ts';
import type { AdminActivo, NotificacionesRepository, ReglaRegistro } from '../../puertos/notificaciones.ts';

const COLUMNAS_REGLA =
  'id, empresa_id, evento, activa, prioridad, titulo_plantilla, mensaje_plantilla, parametros, destinatarios, admins_destino, updated_at';
const COLUMNAS_NOTIFICACION = 'id, evento, prioridad, titulo, mensaje, enlace, entidad_tipo, entidad_id, leida_en, creada_en';

type FilaRegla = Pick<
  Tables<'notificacion_reglas'>,
  | 'id'
  | 'empresa_id'
  | 'evento'
  | 'activa'
  | 'prioridad'
  | 'titulo_plantilla'
  | 'mensaje_plantilla'
  | 'parametros'
  | 'destinatarios'
  | 'admins_destino'
  | 'updated_at'
>;

const ReglaFilaSchema = z.object({
  evento: EventoNotificacionSchema,
  prioridad: PrioridadNotificacionSchema,
  destinatarios: DestinatariosNotificacionSchema,
  parametros: ParametrosNotificacionSchema,
});

/** Fila → regla; los textos de la base se validan (una fila inesperada es un error de datos, no del usuario). */
function aRegla(fila: FilaRegla): ReglaRegistro {
  const r = ReglaFilaSchema.safeParse(fila);
  if (!r.success) {
    log.error('notificacion_regla_invalida', { reglaId: fila.id });
    throw errores.baseDeDatos();
  }
  return {
    id: fila.id,
    empresaId: fila.empresa_id,
    evento: r.data.evento,
    activa: fila.activa,
    prioridad: r.data.prioridad,
    tituloPlantilla: fila.titulo_plantilla,
    mensajePlantilla: fila.mensaje_plantilla,
    parametros: r.data.parametros,
    destinatarios: r.data.destinatarios,
    adminsDestino: fila.admins_destino,
    updatedAt: fila.updated_at,
  };
}

type FilaNotificacion = Pick<
  Tables<'notificaciones'>,
  'id' | 'evento' | 'prioridad' | 'titulo' | 'mensaje' | 'enlace' | 'entidad_tipo' | 'entidad_id' | 'leida_en' | 'creada_en'
>;

function aNotificacion(fila: FilaNotificacion): Notificacion {
  const r = NotificacionSchema.safeParse({
    id: fila.id,
    evento: fila.evento,
    prioridad: fila.prioridad,
    titulo: fila.titulo,
    mensaje: fila.mensaje,
    enlace: fila.enlace,
    entidadTipo: fila.entidad_tipo,
    entidadId: fila.entidad_id,
    leidaEn: fila.leida_en,
    creadaEn: fila.creada_en,
  });
  if (!r.success) {
    log.error('notificacion_invalida', { notificacionId: fila.id });
    throw errores.baseDeDatos();
  }
  return r.data;
}

const RolSchema = z.enum(ROLES_ADMIN);

function aAdmin(fila: Pick<Tables<'admins'>, 'id' | 'nombre' | 'email' | 'rol'>): AdminActivo | null {
  const rol = RolSchema.safeParse(fila.rol);
  return rol.success ? { id: fila.id, nombre: fila.nombre, email: fila.email, rol: rol.data } : null;
}

type ReglasRepo = Pick<
  NotificacionesRepository,
  'findRegla' | 'listReglas' | 'actualizarRegla' | 'asegurarReglas' | 'listAdminsActivos' | 'findPersona'
>;
type BandejaRepo = Omit<NotificacionesRepository, keyof ReglasRepo>;

export function notificacionesRepository(db: Db): NotificacionesRepository {
  return { ...reglasRepository(db), ...bandejaRepository(db) };
}

/** Reglas por evento y lo que se necesita para llenarlas (admins activos y la persona). */
function reglasRepository(db: Db): ReglasRepo {
  return {
    async findRegla(empresaId, evento) {
      const { data, error } = await db
        .from('notificacion_reglas')
        .select(COLUMNAS_REGLA)
        .eq('empresa_id', empresaId)
        .eq('evento', evento)
        .maybeSingle();
      if (error) fallo('notificaciones.findRegla', error);
      return data ? aRegla(data) : null;
    },

    async listReglas(empresaId) {
      const { data, error } = await db.from('notificacion_reglas').select(COLUMNAS_REGLA).eq('empresa_id', empresaId);
      if (error) fallo('notificaciones.listReglas', error);
      return (data ?? []).map(aRegla);
    },

    async actualizarRegla(empresaId, evento, cambios, updatedAt) {
      const { data, error } = await db
        .from('notificacion_reglas')
        .update({
          activa: cambios.activa,
          prioridad: cambios.prioridad,
          titulo_plantilla: cambios.tituloPlantilla,
          mensaje_plantilla: cambios.mensajePlantilla,
          parametros: aJson(cambios.parametros),
          destinatarios: cambios.destinatarios,
          admins_destino: [...cambios.adminsDestino],
          updated_at: updatedAt,
        })
        .eq('empresa_id', empresaId)
        .eq('evento', evento)
        .select(COLUMNAS_REGLA)
        .maybeSingle();
      if (error) fallo('notificaciones.actualizarRegla', error);
      return data ? aRegla(data) : null;
    },

    async asegurarReglas(empresaId) {
      const { error } = await db.rpc('notificacion_reglas_por_defecto', { p_empresa_id: empresaId });
      if (error) fallo('notificaciones.asegurarReglas', error);
    },

    async listAdminsActivos(empresaId) {
      const { data, error } = await db
        .from('admins')
        .select('id, nombre, email, rol')
        .eq('empresa_id', empresaId)
        .eq('activo', true)
        .order('email');
      if (error) fallo('notificaciones.listAdminsActivos', error);
      return (data ?? []).flatMap((fila) => aAdmin(fila) ?? []);
    },

    async findPersona(trabajadorId) {
      const { data, error } = await db
        .from('trabajadores')
        .select('empresa_id, nombre, sede, tipo')
        .eq('id', trabajadorId)
        .eq('vigente', true)
        .maybeSingle();
      if (error) fallo('notificaciones.findPersona', error);
      return data ? { empresaId: data.empresa_id, nombre: data.nombre, sede: data.sede, tipo: data.tipo } : null;
    },
  };
}

/** Bandeja de cada admin. */
function bandejaRepository(db: Db): BandejaRepo {
  return {
    async crear(filas) {
      for (const lote of lotes(filas)) {
        const { error } = await db.from('notificaciones').upsert(
          lote.map((f) => ({
            empresa_id: f.empresaId,
            admin_id: f.adminId,
            regla_id: f.reglaId,
            evento: f.evento,
            prioridad: f.prioridad,
            titulo: f.titulo,
            mensaje: f.mensaje,
            enlace: f.enlace,
            entidad_tipo: f.entidadTipo,
            entidad_id: f.entidadId,
            clave: f.clave ?? null,
          })),
          // Sin clave no hay conflicto posible; con ella, la repetida se ignora.
          { onConflict: 'admin_id,clave', ignoreDuplicates: true },
        );
        if (error) fallo('notificaciones.crear', error);
      }
    },

    async listar(adminId, filtros) {
      const desde = (filtros.pagina - 1) * filtros.porPagina;
      let consulta = db.from('notificaciones').select(COLUMNAS_NOTIFICACION, { count: 'exact' }).eq('admin_id', adminId);
      if (filtros.noLeidas) consulta = consulta.is('leida_en', null);
      if (filtros.prioridad) consulta = consulta.eq('prioridad', filtros.prioridad);
      if (filtros.categoria === 'otras') consulta = consulta.not('evento', 'in', `(${EVENTOS_CLASIFICADOS.join(',')})`);
      else if (filtros.categoria) consulta = consulta.in('evento', [...eventosDeCategoria(filtros.categoria)]);
      const { data, error, count } = await consulta
        .order('creada_en', { ascending: false })
        .order('id', { ascending: false })
        .range(desde, desde + filtros.porPagina - 1);
      if (error) fallo('notificaciones.listar', error);
      return { items: (data ?? []).map(aNotificacion), total: count ?? 0 };
    },

    async contarNoLeidas(adminId, eventos) {
      let consulta = db.from('notificaciones').select('id', { count: 'exact', head: true }).eq('admin_id', adminId).is('leida_en', null);
      if (eventos) consulta = consulta.in('evento', [...eventos]);
      const { count, error } = await consulta;
      if (error) fallo('notificaciones.contarNoLeidas', error);
      return count ?? 0;
    },

    async marcarLeida(adminId, id, momento) {
      const { data, error } = await db.from('notificaciones').select('id, leida_en').eq('id', id).eq('admin_id', adminId).maybeSingle();
      if (error) fallo('notificaciones.marcarLeida', error);
      if (!data) return false;
      if (data.leida_en !== null) return true;
      const actualizado = await db
        .from('notificaciones')
        .update({ leida_en: momento })
        .eq('id', id)
        .eq('admin_id', adminId)
        .is('leida_en', null);
      if (actualizado.error) fallo('notificaciones.marcarLeida', actualizado.error);
      return true;
    },

    async marcarTodas(adminId, momento) {
      const { data, error } = await db
        .from('notificaciones')
        .update({ leida_en: momento })
        .eq('admin_id', adminId)
        .is('leida_en', null)
        .select('id');
      if (error) fallo('notificaciones.marcarTodas', error);
      return data?.length ?? 0;
    },
  };
}
