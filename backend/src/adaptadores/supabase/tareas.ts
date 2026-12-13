import type { TareasRepository } from '../../puertos/tareas.ts';
import type { Db } from './cliente.ts';
import { fallo, todasLasPaginas } from './comun.ts';

/** Tarea diaria (0032). Las funciones SQL ya filtran por `vigente` y por los avisos enviados. */
export function tareasRepository(db: Db): TareasRepository {
  return {
    async listEmpresas() {
      const { data, error } = await db.from('empresas').select('id').order('id');
      if (error) fallo('tareas.listEmpresas', error);
      return data.map((e) => e.id);
    },
    async fijarVencimientos() {
      const { error } = await db.rpc('certificados_fijar_vencimiento');
      if (error) fallo('tareas.fijarVencimientos', error);
    },
    async vencimientos(empresaId, hoy, diasAviso) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .rpc('tareas_vencimientos', { p_empresa_id: empresaId, p_hoy: hoy, p_dias_aviso: diasAviso })
          .range(desde, hasta);
        if (error) fallo('tareas.vencimientos', error);
        return data;
      });
      return filas.map((f) => ({
        trabajadorId: f.trabajador_id,
        nombre: f.nombre,
        sede: f.sede,
        tipo: f.tipo,
        certificadoId: f.certificado_id,
        programa: f.programa,
        venceEl: f.vence_el,
        vencido: f.vencido,
      }));
    },
    async recordatorios(empresaId, hoy, dias, cadaDias) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .rpc('tareas_recordatorios', { p_empresa_id: empresaId, p_hoy: hoy, p_dias: dias, p_cada: cadaDias })
          .range(desde, hasta);
        if (error) fallo('tareas.recordatorios', error);
        return data;
      });
      return filas.map((f) => ({
        trabajadorId: f.trabajador_id,
        nombre: f.nombre,
        sede: f.sede,
        tipo: f.tipo,
        programa: f.programa,
        dias: f.dias,
      }));
    },
    async plazos(empresaId, hoy) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db.rpc('tareas_plazos', { p_empresa_id: empresaId, p_hoy: hoy }).range(desde, hasta);
        if (error) fallo('tareas.plazos', error);
        return data;
      });
      return filas.map((f) => ({
        trabajadorId: f.trabajador_id,
        nombre: f.nombre,
        sede: f.sede,
        tipo: f.tipo,
        audiencia: f.audiencia,
        ciclo: f.ciclo,
        programa: f.programa,
        fechaLimite: f.fecha_limite,
        diasRestantes: f.dias_restantes,
        vencido: f.vencido,
      }));
    },
    async abrirReinducciones(empresaId, hoy) {
      const { data, error } = await db.rpc('reinducciones_abrir', { p_empresa_id: empresaId, p_hoy: hoy });
      if (error) fallo('tareas.abrirReinducciones', error);
      return data.length;
    },
  };
}
