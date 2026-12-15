import { DatosPrecargados, FormularioAsistencia, RespuestaAsistencia } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import type { TablesUpdate } from './database.types.ts';
import type { AsistenciaGuardada, AsistenciaRepository, EmpresasOrigenRepository } from '../../puertos/asistencia.ts';
import type { CicloDe } from './ciclos.ts';
import { UNIQUE_VIOLATION, aJson, fallo, todasLasPaginas } from './comun.ts';
import { errores } from '../../dominio/errores.ts';
import { describirZod, log } from '../../lib/log.ts';

const CalificacionSchema = z
  .object({ puntaje: z.number(), aprobado: z.boolean(), nota_minima: z.number(), bloqueante: z.boolean() })
  .nullable();

const FilaSchema = z.object({
  id: z.string(),
  curso_id: z.string(),
  actividad_id: z.string(),
  ciclo: z.number().int(),
  intento: z.number().int(),
  datos_precargados: DatosPrecargados.extend({ modalidad: z.string().nullable() }),
  respuestas: RespuestaAsistencia,
  calificacion: CalificacionSchema,
  alertas: z.array(z.string()),
  valida: z.boolean(),
  creado_en: z.string(),
  cursos: z.object({ titulo: z.string() }),
  actividades: z.object({
    formulario_asistencia: FormularioAsistencia.nullable(),
    secciones: z.object({ programas: z.object({ version: z.number().int() }) }),
  }),
});

const COLUMNAS =
  'id, curso_id, actividad_id, ciclo, intento, datos_precargados, respuestas, calificacion, alertas, valida, creado_en, cursos(titulo), actividades(formulario_asistencia, secciones(programas(version)))' as const;

function aGuardadas(filas: readonly unknown[], origen: string): AsistenciaGuardada[] {
  const r = z.array(FilaSchema).safeParse(filas);
  if (!r.success) {
    log.error('db_forma_inesperada', { origen, ...describirZod(r.error) });
    throw errores.baseDeDatos();
  }
  return r.data.map((f) => ({
    id: f.id,
    cursoId: f.curso_id,
    actividadId: f.actividad_id,
    ciclo: f.ciclo,
    intento: f.intento,
    datosPrecargados: f.datos_precargados,
    respuestas: f.respuestas,
    calificacion: f.calificacion && {
      puntaje: f.calificacion.puntaje,
      aprobado: f.calificacion.aprobado,
      notaMinima: f.calificacion.nota_minima,
      bloqueante: f.calificacion.bloqueante,
    },
    alertas: f.alertas,
    valida: f.valida,
    creadoEn: f.creado_en,
    moduloTitulo: f.cursos.titulo,
    programaVersion: f.actividades.secciones.programas.version,
    campos: f.actividades.formulario_asistencia?.campos ?? [],
  }));
}

/** AsistenciaRepository: la ficha de la persona (pre-registro). */
function fichaRepository(db: Db): Pick<AsistenciaRepository, 'findFicha' | 'completarFicha' | 'corregirFicha'> {
  return {
    async findFicha(trabajadorId) {
      const { data, error } = await db
        .from('trabajadores')
        .select(
          'id, empresa_id, nombre, cedula, cargo, correo, modalidad_vinculacion, ciclo, empresa_origen_id, empresa_origen_otro, empresas(proyecto_nombre), empresas_contratistas(nombre), empresas_origen(nombre)',
        )
        .eq('id', trabajadorId)
        .maybeSingle();
      if (error) fallo('asistencia.findFicha', error);
      return (
        data && {
          trabajadorId: data.id,
          empresaId: data.empresa_id,
          nombre: data.nombre,
          documento: data.cedula,
          empresa: data.empresas_contratistas?.nombre ?? data.empresas_origen?.nombre ?? data.empresa_origen_otro,
          empresaContratista: data.empresas_contratistas?.nombre ?? null,
          empresaOrigenId: data.empresa_origen_id,
          empresaOrigenOtro: data.empresa_origen_otro,
          cargo: data.cargo,
          correo: data.correo,
          modalidad: data.modalidad_vinculacion,
          ciclo: data.ciclo,
          proyecto: data.empresas.proyecto_nombre,
        }
      );
    },
    async completarFicha(trabajadorId, { empresaOrigenId, empresaOrigenOtro, cargo, correo }) {
      const fila: TablesUpdate<'trabajadores'> = {
        ...(empresaOrigenId === undefined ? {} : { empresa_origen_id: empresaOrigenId }),
        ...(empresaOrigenOtro === undefined ? {} : { empresa_origen_otro: empresaOrigenOtro }),
        ...(cargo === undefined ? {} : { cargo }),
        ...(correo === undefined ? {} : { correo }),
      };
      let consulta = db.from('trabajadores').update(fila).eq('id', trabajadorId);
      // Solo si sigue vacío: si SST lo llenó entre la lectura y este envío, manda lo de SST.
      if (empresaOrigenId !== undefined || empresaOrigenOtro !== undefined) {
        consulta = consulta.is('empresa_origen_id', null).is('empresa_origen_otro', null).is('empresa_contratista_id', null);
      }
      if (cargo !== undefined) consulta = consulta.or('cargo.is.null,cargo.eq.');
      if (correo !== undefined) consulta = consulta.is('correo', null);
      const { data, error } = await consulta.select('id');
      if (error) fallo('asistencia.completarFicha', error);
      return data.length > 0;
    },
    async corregirFicha(trabajadorId, empresaId, { empresaOrigenId, empresaOrigenOtro, cargo, correo }) {
      const cambiaEmpresa = empresaOrigenId !== undefined || empresaOrigenOtro !== undefined;
      const { error } = await db
        .from('trabajadores')
        .update({
          ...(cambiaEmpresa ? { empresa_origen_id: empresaOrigenId ?? null, empresa_origen_otro: empresaOrigenOtro ?? null } : {}),
          ...(cargo === undefined ? {} : { cargo }),
          ...(correo === undefined ? {} : { correo }),
        })
        .eq('id', trabajadorId)
        .eq('empresa_id', empresaId);
      if (error) fallo('asistencia.corregirFicha', error);
    },
  };
}

export function asistenciaRepository(db: Db, cicloDe: CicloDe): AsistenciaRepository {
  return {
    ...fichaRepository(db),
    async listIntentos(trabajadorId, actividadIds) {
      if (actividadIds.length === 0) return [];
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('asistencia_respuestas')
        .select('actividad_id, intento, valida, creado_en')
        .eq('trabajador_id', trabajadorId)
        .eq('ciclo', ciclo)
        .in('actividad_id', [...actividadIds]);
      if (error) fallo('asistencia.listIntentos', error);
      return data.map((f) => ({ actividadId: f.actividad_id, intento: f.intento, valida: f.valida, creadoEn: f.creado_en }));
    },
    async guardar(n) {
      const { ciclo } = await cicloDe(n.trabajadorId);
      const c = n.calificacion;
      const { data, error } = await db
        .from('asistencia_respuestas')
        .insert({
          empresa_id: n.empresaId,
          trabajador_id: n.trabajadorId,
          curso_id: n.cursoId,
          actividad_id: n.actividadId,
          ciclo,
          intento: n.intento,
          datos_precargados: aJson(n.datosPrecargados),
          respuestas: aJson(n.respuestas),
          calificacion: c && { puntaje: c.puntaje, aprobado: c.aprobado, nota_minima: c.notaMinima, bloqueante: c.bloqueante },
          alertas: [...n.alertas],
          valida: n.valida,
          creado_en: n.creadoEn,
        })
        .select('id')
        .single();
      if (error?.code === UNIQUE_VIOLATION) return 'duplicada';
      if (error) fallo('asistencia.guardar', error);
      return data;
    },
    async listDePersona(trabajadorId) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('asistencia_respuestas')
          .select(COLUMNAS)
          .eq('trabajador_id', trabajadorId)
          .order('creado_en', { ascending: false })
          .order('id')
          .range(desde, hasta);
        if (error) fallo('asistencia.listDePersona', error);
        return data;
      });
      return aGuardadas(filas, 'asistencia.listDePersona');
    },
    async listDeModulo(empresaId, cursoId, inicio, fin) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('asistencia_respuestas')
          .select(`${COLUMNAS}, trabajadores!inner(es_prueba)`)
          .eq('empresa_id', empresaId)
          .eq('curso_id', cursoId)
          .eq('trabajadores.es_prueba', false)
          .gte('creado_en', inicio)
          .lt('creado_en', fin)
          .order('creado_en')
          .order('id')
          .range(desde, hasta);
        if (error) fallo('asistencia.listDeModulo', error);
        return data;
      });
      return aGuardadas(filas, 'asistencia.listDeModulo');
    },
  };
}

export function empresasOrigenRepository(db: Db): EmpresasOrigenRepository {
  return {
    async listar(empresaId) {
      const { data, error } = await db
        .from('empresas_origen')
        .select('id, nombre, orden, activo')
        .eq('empresa_id', empresaId)
        .order('orden')
        .order('nombre');
      if (error) fallo('empresasOrigen.listar', error);
      return data;
    },
    async crear(empresaId, nombre, orden) {
      const { data, error } = await db
        .from('empresas_origen')
        .insert({ empresa_id: empresaId, nombre, orden })
        .select('id, nombre, orden, activo')
        .single();
      if (error?.code === UNIQUE_VIOLATION) return 'duplicada';
      if (error) fallo('empresasOrigen.crear', error);
      return data;
    },
    async actualizar(id, empresaId, cambios) {
      const { error } = await db
        .from('empresas_origen')
        .update({ ...cambios })
        .eq('id', id)
        .eq('empresa_id', empresaId);
      if (error?.code === UNIQUE_VIOLATION) return 'duplicada';
      if (error) fallo('empresasOrigen.actualizar', error);
      return 'ok';
    },
  };
}
