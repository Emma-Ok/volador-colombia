import { MODOS_NOTA, TIPOS_PREGUNTA } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import type {
  IntentoGuardado,
  PreguntaGuardada,
  RespuestaGuardada,
  RespuestasEvaluacionRepository,
} from '../../puertos/respuestasEvaluacion.ts';
import { fallo, lotes, todasLasPaginas } from './comun.ts';
import { errores } from '../../dominio/errores.ts';
import { describirZod, log } from '../../lib/log.ts';

const IntentoRowSchema = z.object({
  id: z.string(),
  curso_id: z.string(),
  preguntas_ids: z.array(z.string()),
  iniciado_at: z.string(),
  finalizado_at: z.string(),
  puntaje: z.number(),
  total: z.number(),
  aprobado: z.boolean(),
  archivado: z.boolean(),
  cursos: z.object({ titulo: z.string() }),
  evaluacion_versiones: z.object({ version: z.number().int(), modo_nota: z.enum(MODOS_NOTA) }),
});

/** `respuestas.detalle`: lo que marcó o escribió la persona (null en las filas anteriores a 0009). */
const DetalleSchema = z
  .object({
    opcionIds: z.array(z.string()).optional(),
    grupos: z.record(z.string(), z.array(z.string())).optional(),
    texto: z.string().nullable().optional(),
  })
  .nullable();

const RespuestaRowSchema = z.object({
  intento_id: z.string(),
  pregunta_id: z.string(),
  opcion_id: z.string().nullable(),
  detalle: DetalleSchema,
  correcta: z.boolean().nullable(),
});

const PreguntaRowSchema = z.object({
  id: z.string(),
  tipo: z.enum(TIPOS_PREGUNTA),
  enunciado: z.string(),
  califica: z.boolean(),
  puntos: z.number().int(),
  grupos: z.array(z.object({ id: z.string(), titulo: z.string().optional() })).nullable(),
  opciones: z.array(
    z.object({
      id: z.string(),
      texto: z.string(),
      es_correcta: z.boolean(),
      grupo: z.string().nullable(),
      orden: z.number().int().nullable(),
      fija: z.boolean(),
    }),
  ),
});

function leer<S extends z.ZodType>(schema: S, filas: readonly unknown[], origen: string): z.output<S>[] {
  const r = z.array(schema).safeParse(filas);
  if (!r.success) {
    log.error('db_forma_inesperada', { origen, ...describirZod(r.error) });
    throw errores.baseDeDatos();
  }
  return r.data;
}

function aIntento(f: z.output<typeof IntentoRowSchema>): IntentoGuardado {
  return {
    id: f.id,
    cursoId: f.curso_id,
    cursoTitulo: f.cursos.titulo,
    versionEvaluacion: f.evaluacion_versiones.version,
    modoNota: f.evaluacion_versiones.modo_nota,
    preguntasIds: f.preguntas_ids,
    iniciadoAt: f.iniciado_at,
    finalizadoAt: f.finalizado_at,
    puntaje: f.puntaje,
    total: f.total,
    aprobado: f.aprobado,
    archivado: f.archivado,
  };
}

function aRespuesta(f: z.output<typeof RespuestaRowSchema>): RespuestaGuardada {
  return {
    intentoId: f.intento_id,
    preguntaId: f.pregunta_id,
    opcionId: f.opcion_id,
    opcionIds: f.detalle?.opcionIds ?? [],
    texto: f.detalle?.texto ?? null,
    grupos: f.detalle?.grupos ?? null,
    correcta: f.correcta,
  };
}

/** Opciones en su orden de referencia (las fijas al final), no en el barajado del intento. */
function aPregunta(f: z.output<typeof PreguntaRowSchema>): PreguntaGuardada {
  const opciones = [...f.opciones].sort(
    (a, b) => Number(a.fija) - Number(b.fija) || (a.orden ?? 0) - (b.orden ?? 0) || a.texto.localeCompare(b.texto),
  );
  return {
    id: f.id,
    tipo: f.tipo,
    enunciado: f.enunciado,
    califica: f.califica,
    puntos: f.puntos,
    grupos: f.grupos?.map((g) => ({ id: g.id, titulo: g.titulo ?? '' })) ?? null,
    opciones: opciones.map((o) => ({ id: o.id, texto: o.texto, esCorrecta: o.es_correcta, grupo: o.grupo })),
  };
}

export function respuestasEvaluacionRepository(db: Db): RespuestasEvaluacionRepository {
  async function intentos(trabajadorId: string): Promise<IntentoGuardado[]> {
    const filas = await todasLasPaginas(async (desde, hasta) => {
      const { data, error } = await db
        .from('intentos')
        .select(
          'id, curso_id, preguntas_ids, iniciado_at, finalizado_at, puntaje, total, aprobado, archivado, cursos(titulo), evaluacion_versiones!intentos_version_fk(version, modo_nota)',
        )
        .eq('trabajador_id', trabajadorId)
        .not('finalizado_at', 'is', null)
        .order('iniciado_at')
        .order('id')
        .range(desde, hasta);
      if (error) fallo('respuestasEvaluacion.intentos', error);
      return data;
    });
    return leer(IntentoRowSchema, filas, 'respuestasEvaluacion.intentos').map(aIntento);
  }

  async function respuestas(intentoIds: readonly string[]): Promise<RespuestaGuardada[]> {
    const filas: unknown[] = [];
    for (const lote of lotes(intentoIds, 100)) {
      filas.push(
        ...(await todasLasPaginas(async (desde, hasta) => {
          const { data, error } = await db
            .from('respuestas')
            .select('intento_id, pregunta_id, opcion_id, detalle, correcta')
            .in('intento_id', lote)
            .order('id')
            .range(desde, hasta);
          if (error) fallo('respuestasEvaluacion.respuestas', error);
          return data;
        })),
      );
    }
    return leer(RespuestaRowSchema, filas, 'respuestasEvaluacion.respuestas').map(aRespuesta);
  }

  async function preguntas(ids: readonly string[]): Promise<PreguntaGuardada[]> {
    const filas: unknown[] = [];
    for (const lote of lotes(ids, 100)) {
      const { data, error } = await db
        .from('preguntas')
        .select('id, tipo, enunciado, califica, puntos, grupos, opciones(id, texto, es_correcta, grupo, orden, fija)')
        .in('id', lote);
      if (error) fallo('respuestasEvaluacion.preguntas', error);
      filas.push(...data);
    }
    return leer(PreguntaRowSchema, filas, 'respuestasEvaluacion.preguntas').map(aPregunta);
  }

  return {
    async dePersona(trabajadorId) {
      const lista = await intentos(trabajadorId);
      if (lista.length === 0) return { intentos: [], respuestas: [], preguntas: [] };
      const ids = [...new Set(lista.flatMap((i) => i.preguntasIds))];
      const [filas, pregs] = await Promise.all([respuestas(lista.map((i) => i.id)), preguntas(ids)]);
      return { intentos: lista, respuestas: filas, preguntas: pregs };
    },
  };
}
