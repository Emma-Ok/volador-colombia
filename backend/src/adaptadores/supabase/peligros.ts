import { CATEGORIAS_PELIGRO, DatosPersonaPeligrosSchema, NIVELES_PELIGRO } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import { errores } from '../../dominio/errores.ts';
import type { IdentificacionConTrabajador, IdentificacionGuardada, PeligroCatalogo, PeligrosRepository } from '../../puertos/peligros.ts';
import type { CicloDe } from './ciclos.ts';
import { aJson, fallo, UNIQUE_VIOLATION, todasLasPaginas } from './comun.ts';
import { describirZod, log } from '../../lib/log.ts';

// ── Fase 3: identificación de peligros ──────────────────────────────────────────────────────────────────────

const ordenCategoria = (categoria: string): number => (CATEGORIAS_PELIGRO as readonly string[]).indexOf(categoria);

const PeligroRowSchema = z.object({
  id: z.string(),
  categoria: z.enum(CATEGORIAS_PELIGRO),
  nombre: z.string(),
  orden: z.number().nullable(),
});

/** Ítems con el peligro del catálogo embebido (relación muchos-a-uno de PostgREST). */
const IdentificacionRowSchema = z.object({
  id: z.string(),
  trabajador_id: z.string(),
  curso_id: z.string(),
  area: z.string(),
  actividad: z.string(),
  observaciones: z.string().nullable(),
  created_at: z.string(),
  respuestas: z.record(z.string(), z.string()).nullable(),
  datos_persona: DatosPersonaPeligrosSchema.nullable(),
  identificacion_items: z.array(
    z.object({
      peligro_id: z.string(),
      descripcion: z.string().nullable(),
      nivel_percibido: z.enum(NIVELES_PELIGRO),
      control_sugerido: z.string().nullable(),
      peligros_catalogo: z.object({ categoria: z.enum(CATEGORIAS_PELIGRO), nombre: z.string(), orden: z.number().nullable() }),
    }),
  ),
});

const IdentificacionConTrabajadorRowSchema = IdentificacionRowSchema.extend({
  trabajadores: z.object({ nombre: z.string(), cedula: z.string(), cargo: z.string().nullable() }),
});

const IDENTIFICACION_COLUMNAS =
  'id, trabajador_id, curso_id, area, actividad, observaciones, created_at, respuestas, datos_persona, identificacion_items(peligro_id, descripcion, nivel_percibido, control_sugerido, peligros_catalogo(categoria, nombre, orden))' as const;

function toIdentificacion(raw: unknown): IdentificacionGuardada {
  const row = IdentificacionRowSchema.safeParse(raw);
  if (!row.success) {
    log.error('db_forma_inesperada', { origen: 'identificaciones_peligros', ...describirZod(row.error) });
    throw errores.baseDeDatos();
  }
  const r = row.data;
  const items = [...r.identificacion_items].sort(
    (a, b) =>
      ordenCategoria(a.peligros_catalogo.categoria) - ordenCategoria(b.peligros_catalogo.categoria) ||
      (a.peligros_catalogo.orden ?? 999) - (b.peligros_catalogo.orden ?? 999),
  );
  return {
    id: r.id,
    trabajadorId: r.trabajador_id,
    cursoId: r.curso_id,
    area: r.area,
    actividad: r.actividad,
    observaciones: r.observaciones,
    createdAt: r.created_at,
    respuestas: r.respuestas,
    datosPersona: r.datos_persona,
    items: items.map((i) => ({
      peligroId: i.peligro_id,
      categoria: i.peligros_catalogo.categoria,
      peligro: i.peligros_catalogo.nombre,
      descripcion: i.descripcion,
      nivelPercibido: i.nivel_percibido,
      controlSugerido: i.control_sugerido,
    })),
  };
}

async function buscarIdentificacion(db: Db, ciclo: number, trabajadorId: string, cursoId: string): Promise<IdentificacionGuardada | null> {
  const { data, error } = await db
    .from('identificaciones_peligros')
    .select(IDENTIFICACION_COLUMNAS)
    .eq('trabajador_id', trabajadorId)
    .eq('curso_id', cursoId)
    .eq('ciclo', ciclo)
    .maybeSingle();
  if (error) fallo('peligros.findIdentificacion', error);
  return data && toIdentificacion(data);
}

/** Orden del catálogo: categoría GTC 45, luego `orden` (sin orden al final) y nombre. */
function compararPeligros(a: PeligroCatalogo, b: PeligroCatalogo): number {
  return (
    ordenCategoria(a.categoria) - ordenCategoria(b.categoria) ||
    (a.orden ?? 999) - (b.orden ?? 999) ||
    a.nombre.localeCompare(b.nombre, 'es')
  );
}

export function peligrosRepository(db: Db, cicloDe: CicloDe): PeligrosRepository {
  const findIdentificacion = async (trabajadorId: string, cursoId: string) =>
    buscarIdentificacion(db, (await cicloDe(trabajadorId)).ciclo, trabajadorId, cursoId);

  return {
    async listCatalogoActivo() {
      const { data, error } = await db.from('peligros_catalogo').select('id, categoria, nombre, orden').eq('activo', true);
      if (error) fallo('peligros.listCatalogoActivo', error);
      const filas = z.array(PeligroRowSchema).safeParse(data);
      if (!filas.success) {
        log.error('db_forma_inesperada', { origen: 'peligros', ...describirZod(filas.error) });
        throw errores.baseDeDatos();
      }
      return filas.data
        .map((f): PeligroCatalogo => ({ id: f.id, categoria: f.categoria, nombre: f.nombre, orden: f.orden }))
        .sort(compararPeligros);
    },
    findIdentificacion,
    async crearIdentificacion(nueva) {
      const { ciclo } = await cicloDe(nueva.trabajadorId);
      const { data, error } = await db
        .from('identificaciones_peligros')
        .insert({
          trabajador_id: nueva.trabajadorId,
          curso_id: nueva.cursoId,
          ciclo,
          area: nueva.area,
          actividad: nueva.actividad,
          observaciones: nueva.observaciones,
          respuestas: nueva.respuestas ?? null,
          datos_persona: nueva.datosPersona ? aJson(nueva.datosPersona) : null,
        })
        .select('id')
        .single();
      // Ya registrada (doble clic u otra pestaña): `unique (trabajador_id, curso_id, ciclo)`.
      if (error?.code === UNIQUE_VIOLATION) return null;
      if (error) fallo('peligros.crearIdentificacion', error);

      const items = await (nueva.items.length === 0
        ? Promise.resolve({ error: null })
        : db.from('identificacion_items').insert(
            nueva.items.map((i) => ({
              identificacion_id: data.id,
              peligro_id: i.peligroId,
              descripcion: i.descripcion,
              nivel_percibido: i.nivelPercibido,
              control_sugerido: i.controlSugerido,
            })),
          ));
      if (items.error) {
        // Sin transacciones en PostgREST: se deshace la cabecera para que el trabajador pueda reintentar.
        const borrado = await db.from('identificaciones_peligros').delete().eq('id', data.id);
        if (borrado.error) log.error('db_error', { operacion: 'peligros.crearIdentificacion.deshacer', identificacionId: data.id });
        fallo('peligros.crearIdentificacion.items', items.error);
      }
      const guardada = await findIdentificacion(nueva.trabajadorId, nueva.cursoId);
      if (!guardada) throw errores.baseDeDatos();
      return guardada;
    },
    async listIdentificaciones(empresaId, cursoId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('identificaciones_peligros')
          .select(`${IDENTIFICACION_COLUMNAS}, trabajadores!inner(nombre, cedula, cargo)`)
          .eq('curso_id', cursoId)
          .eq('trabajadores.empresa_id', empresaId)
          // Las de una persona retirada siguen contando (el peligro sigue en la obra); las de prueba no.
          .eq('trabajadores.es_prueba', false)
          .order('created_at', { ascending: false })
          .order('id')
          .range(desde, hasta);
        if (error) fallo('peligros.listIdentificaciones', error);
        return data;
      });
      return filas.map((raw): IdentificacionConTrabajador => {
        const row = IdentificacionConTrabajadorRowSchema.safeParse(raw);
        if (!row.success) {
          log.error('db_forma_inesperada', { origen: 'identificaciones_peligros', ...describirZod(row.error) });
          throw errores.baseDeDatos();
        }
        return { ...toIdentificacion(raw), trabajador: row.data.trabajadores };
      });
    },
  };
}
