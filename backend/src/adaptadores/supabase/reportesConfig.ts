import { CanalReporteSchema, type AjusteCanal, type CategoriaReporte } from '@volador/shared';
import type { Db } from './cliente.ts';
import type { Tables } from './database.types.ts';
import { UNIQUE_VIOLATION, fallo } from './comun.ts';
import { errores } from '../../dominio/errores.ts';
import type { ReportesConfigRepository } from '../../puertos/reportes.ts';

const COLUMNAS_CATEGORIA = 'id, nombre, descripcion, activa, orden';
const COLUMNAS_CANAL = 'canal_reporte, canal_reporte_url, updated_at';

function aCanal(fila: Pick<Tables<'empresa_ajustes'>, 'canal_reporte' | 'canal_reporte_url' | 'updated_at'>): AjusteCanal {
  const canal = CanalReporteSchema.safeParse(fila.canal_reporte);
  if (!canal.success) throw errores.baseDeDatos();
  return { canal: canal.data, url: fila.canal_reporte_url, actualizadoEn: fila.updated_at };
}

/** Configuración de los reportes: categorías de la empresa, canal de reporte y la empresa del canal público. */
export function reportesConfigRepository(db: Db): ReportesConfigRepository {
  return { ...categoriasRepository(db), ...canalRepository(db) };
}

type Categorias = Pick<ReportesConfigRepository, 'listCategorias' | 'crearCategoria' | 'actualizarCategoria' | 'ordenarCategorias'>;

function categoriasRepository(db: Db): Categorias {
  return {
    async listCategorias(empresaId) {
      const { data, error } = await db
        .from('reporte_categorias')
        .select(COLUMNAS_CATEGORIA)
        .eq('empresa_id', empresaId)
        .order('orden')
        .order('nombre');
      if (error) fallo('reportes.listCategorias', error);
      return (data ?? []) satisfies CategoriaReporte[];
    },
    async crearCategoria(empresaId, datos, orden) {
      const { data, error } = await db
        .from('reporte_categorias')
        .insert({ empresa_id: empresaId, nombre: datos.nombre, descripcion: datos.descripcion, orden })
        .select(COLUMNAS_CATEGORIA)
        .single();
      if (error?.code === UNIQUE_VIOLATION) return 'nombre_duplicado';
      if (error) fallo('reportes.crearCategoria', error);
      return data;
    },
    async actualizarCategoria(empresaId, id, cambios, updatedAt) {
      const { data, error } = await db
        .from('reporte_categorias')
        .update({
          ...(cambios.nombre !== undefined ? { nombre: cambios.nombre } : {}),
          ...(cambios.descripcion !== undefined ? { descripcion: cambios.descripcion } : {}),
          ...(cambios.activa !== undefined ? { activa: cambios.activa } : {}),
          updated_at: updatedAt,
        })
        .eq('empresa_id', empresaId)
        .eq('id', id)
        .select(COLUMNAS_CATEGORIA)
        .maybeSingle();
      if (error?.code === UNIQUE_VIOLATION) return 'nombre_duplicado';
      if (error) fallo('reportes.actualizarCategoria', error);
      return data;
    },
    async ordenarCategorias(empresaId, ids, updatedAt) {
      await Promise.all(
        ids.map(async (id, i) => {
          const { error } = await db
            .from('reporte_categorias')
            .update({ orden: i + 1, updated_at: updatedAt })
            .eq('empresa_id', empresaId)
            .eq('id', id);
          if (error) fallo('reportes.ordenarCategorias', error);
        }),
      );
    },
  };
}

type Canal = Omit<ReportesConfigRepository, keyof Categorias>;

function canalRepository(db: Db): Canal {
  const empresa = (fila: { id: string; codigo_acceso: string } | null) => (fila ? { id: fila.id, codigo: fila.codigo_acceso } : null);
  return {
    async findCanal(empresaId) {
      const { data, error } = await db.from('empresa_ajustes').select(COLUMNAS_CANAL).eq('empresa_id', empresaId).maybeSingle();
      if (error) fallo('reportes.findCanal', error);
      return data ? aCanal(data) : null;
    },
    async guardarCanal(empresaId, canal, url, adminId, updatedAt) {
      const { data, error } = await db
        .from('empresa_ajustes')
        .upsert(
          { empresa_id: empresaId, canal_reporte: canal, canal_reporte_url: url, updated_by: adminId, updated_at: updatedAt },
          { onConflict: 'empresa_id' },
        )
        .select(COLUMNAS_CANAL)
        .single();
      if (error) fallo('reportes.guardarCanal', error);
      return aCanal(data);
    },
    async asegurarPorDefecto(empresaId) {
      const { error } = await db.rpc('reportes_por_defecto', { p_empresa_id: empresaId });
      if (error) fallo('reportes.asegurarPorDefecto', error);
    },
    async findEmpresa(empresaId) {
      const { data, error } = await db.from('empresas').select('id, codigo_acceso').eq('id', empresaId).maybeSingle();
      if (error) fallo('reportes.findEmpresa', error);
      return empresa(data);
    },
    async findEmpresaPorCodigo(codigo) {
      const { data, error } = await db.from('empresas').select('id, codigo_acceso').eq('codigo_acceso', codigo).maybeSingle();
      if (error) fallo('reportes.findEmpresaPorCodigo', error);
      return empresa(data);
    },
    async empresaUnica() {
      const { data, error } = await db.from('empresas').select('id, codigo_acceso').limit(2);
      if (error) fallo('reportes.empresaUnica', error);
      return data?.length === 1 ? empresa(data[0] ?? null) : null;
    },
  };
}
