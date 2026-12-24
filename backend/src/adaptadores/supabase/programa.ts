import { ActividadSchema, AUDIENCIAS, ESTADOS_VERSION, ESTADOS_ACTIVIDAD, FormularioAsistencia, type Actividad } from '@volador/shared';
import { z } from 'zod';
import type { Db } from './cliente.ts';
import { errores } from '../../dominio/errores.ts';
import type { ProgramaEmpresa, ProgramasRepository, RegistroActividad } from '../../puertos/programa.ts';
import type { CicloDe } from './ciclos.ts';
import { fallo, todasLasPaginas } from './comun.ts';
import { describirZod, log } from '../../lib/log.ts';

// ── Programa unificado (/sst) ────────────────────────────────────────────────────────────────────────────────

/** Programa con secciones y actividades embebidas (relaciones uno-a-muchos de PostgREST). */
const ProgramaRowSchema = z.object({
  id: z.string(),
  empresa_id: z.string(),
  audiencia: z.enum(AUDIENCIAS),
  nombre: z.string(),
  proyecto: z.string().nullable(),
  version: z.number().int(),
  estado: z.enum(ESTADOS_VERSION),
  intensidad_horas: z.number().int().nullable(),
  publicado_at: z.string().nullable(),
  secciones: z.array(
    z.object({
      id: z.string(),
      nombre: z.string(),
      descripcion: z.string().nullable(),
      orden: z.number().int(),
      actividades: z.array(
        z.object({
          id: z.string(),
          seccion_id: z.string(),
          codigo: z.string().nullable(),
          titulo: z.string(),
          descripcion: z.string().nullable(),
          tipo: z.string(),
          orden: z.number().int(),
          obligatoria: z.boolean(),
          config: z.record(z.string(), z.unknown()),
          curso_id: z.string().nullable(),
          depende_de: z.string().nullable(),
          formato_id: z.string().nullable(),
          clave: z.string(),
          formulario_asistencia: FormularioAsistencia.nullable(),
        }),
      ),
    }),
  ),
});
type ActividadRow = z.infer<typeof ProgramaRowSchema>['secciones'][number]['actividades'][number];

type Config = ActividadRow['config'];

/** Campos propios de cada tipo de actividad (`config` en camelCase y las FK que usa); los valida `ActividadSchema`. */
const CAMPOS_POR_TIPO: Readonly<Partial<Record<string, (row: ActividadRow, c: Config) => object>>> = {
  formato: (row, c) => ({
    config: {
      archivoUrl: c['archivo_url'],
      formato: c['formato'],
      peso: c['peso'],
      requiereFirma: c['requiere_firma'] ?? false,
      modalidad: c['modalidad'] ?? null,
      duracion: c['duracion'] ?? null,
      nombreArchivo: c['nombre_archivo'] ?? null,
    },
    formatoId: row.formato_id,
  }),
  asistencia: (_row, c) => ({ config: { actividadOrigenId: c['actividad_origen_id'] } }),
  enlace: (_row, c) => ({ config: { url: c['url'] } }),
  modulo: (row, c) => ({
    cursoId: row.curso_id,
    config: {
      evaluacion: c['evaluacion'] ?? false,
      peligros: c['peligros'] ?? false,
      ...(c['peligros_modo'] === 'abierta' ? { peligrosModo: 'abierta' } : {}),
      ...(row.formulario_asistencia ? { formularioAsistencia: true } : {}),
    },
  }),
  documento: (_row, c) => ({
    config: {
      requisito: c['requisito'],
      vigenciaDias: c['vigencia_dias'] ?? null,
      permiteNoPosee: c['permite_no_posee'] ?? true,
      dosis: c['dosis'] ?? null,
    },
  }),
};

/** Video, evaluación y peligros: solo su curso. */
const conCurso = (row: ActividadRow) => ({ cursoId: row.curso_id });

/** `config` (jsonb en snake_case) → contrato de `shared` (camelCase), validado por tipo. */
function toActividad(row: ActividadRow): Actividad {
  const base = {
    id: row.id,
    seccionId: row.seccion_id,
    codigo: row.codigo,
    titulo: row.titulo,
    descripcion: row.descripcion,
    orden: row.orden,
    obligatoria: row.obligatoria,
    dependeDe: row.depende_de,
    tipo: row.tipo,
  };
  const campos = CAMPOS_POR_TIPO[row.tipo] ?? conCurso;
  const candidata = { ...base, ...campos(row, row.config) };
  const actividad = ActividadSchema.safeParse(candidata);
  if (!actividad.success) {
    log.error('db_forma_inesperada', { origen: 'actividades.config', actividadId: row.id, ...describirZod(actividad.error) });
    throw errores.baseDeDatos();
  }
  return actividad.data;
}

const RegistroActividadRowSchema = z.object({
  trabajador_id: z.string(),
  actividad_id: z.string(),
  estado: z.enum(ESTADOS_ACTIVIDAD),
  completada_at: z.string().nullable(),
});

function toRegistroActividad(row: z.infer<typeof RegistroActividadRowSchema>): RegistroActividad {
  return { trabajadorId: row.trabajador_id, actividadId: row.actividad_id, estado: row.estado, completadaAt: row.completada_at };
}

function registrosActividad(operacion: string, data: unknown): RegistroActividad[] {
  const filas = z.array(RegistroActividadRowSchema).safeParse(data);
  if (!filas.success) {
    log.error('db_forma_inesperada', { origen: operacion, ...describirZod(filas.error) });
    throw errores.baseDeDatos();
  }
  return filas.data.map(toRegistroActividad);
}

const REGISTRO_ACTIVIDAD_COLUMNAS = 'trabajador_id, actividad_id, estado, completada_at' as const;
/** `.in()` viaja en la URL: los ids se piden por lotes para no superar su largo máximo. */
const LOTE_IDS = 100;

const PROGRAMA_COLUMNAS =
  'id, empresa_id, audiencia, nombre, proyecto, version, estado, intensidad_horas, publicado_at, secciones(id, nombre, descripcion, orden, actividades(id, seccion_id, codigo, titulo, descripcion, tipo, orden, obligatoria, config, curso_id, depende_de, formato_id, clave, formulario_asistencia))' as const;

/** Fila de `programas` con sus secciones y actividades → programa validado (actividades en su orden). */
export function toProgramaEmpresa(data: unknown): ProgramaEmpresa {
  const row = ProgramaRowSchema.safeParse(data);
  if (!row.success) {
    log.error('db_forma_inesperada', { origen: 'programas', ...describirZod(row.error) });
    throw errores.baseDeDatos();
  }
  const secciones = [...row.data.secciones].sort((a, b) => a.orden - b.orden);
  return {
    id: row.data.id,
    empresaId: row.data.empresa_id,
    audiencia: row.data.audiencia,
    nombre: row.data.nombre,
    proyecto: row.data.proyecto,
    version: row.data.version,
    estado: row.data.estado,
    intensidadHoras: row.data.intensidad_horas,
    publicadoAt: row.data.publicado_at,
    claves: Object.fromEntries(secciones.flatMap((s) => s.actividades.map((a) => [a.id, a.clave] as const))),
    formularios: Object.fromEntries(
      secciones.flatMap((s) => s.actividades.flatMap((a) => (a.formulario_asistencia ? [[a.id, a.formulario_asistencia] as const] : []))),
    ),
    secciones: secciones.map((s) => ({
      id: s.id,
      nombre: s.nombre,
      descripcion: s.descripcion,
      orden: s.orden,
      actividades: [...s.actividades].sort((a, b) => a.orden - b.orden).map(toActividad),
    })),
  };
}

const AUDIENCIA_ROW = z.object({
  trabajador_id: z.string(),
  programa_id: z.string(),
  ciclo: z.number().int(),
  trabajadores: z.object({ ciclo: z.number().int() }),
});

/** ProgramasRepository: findActivoDeEmpresa, findPorId, findInscripcion, inscribir, listInscripciones. */
function programasRepositoryGrupo1(
  db: Db,
  cicloDe: CicloDe,
): Pick<ProgramasRepository, 'findActivoDeEmpresa' | 'findPorId' | 'findInscripcion' | 'inscribir' | 'listInscripciones'> {
  // Repositorios por petición: la inscripción de un ciclo no cambia de versión, así que se lee una vez. Que no haya no se
  // recuerda (la misma petición puede inscribir).
  const inscritos = new Map<string, string>();
  return {
    async findActivoDeEmpresa(empresaId, audiencia) {
      const { data, error } = await db
        .from('programas')
        .select(PROGRAMA_COLUMNAS)
        .eq('empresa_id', empresaId)
        .eq('audiencia', audiencia)
        .eq('estado', 'publicado')
        .maybeSingle();
      if (error) fallo('programas.findActivoDeEmpresa', error);
      return data ? toProgramaEmpresa(data) : null;
    },
    async findPorId(programaId) {
      const { data, error } = await db.from('programas').select(PROGRAMA_COLUMNAS).eq('id', programaId).maybeSingle();
      if (error) fallo('programas.findPorId', error);
      return data ? toProgramaEmpresa(data) : null;
    },
    async findInscripcion(trabajadorId, audiencia) {
      const { ciclo } = await cicloDe(trabajadorId);
      const clave = `${trabajadorId}:${audiencia}:${ciclo}`;
      const leida = inscritos.get(clave);
      if (leida) return leida;
      const { data, error } = await db
        .from('programa_inscripciones')
        .select('programa_id')
        .eq('trabajador_id', trabajadorId)
        .eq('audiencia', audiencia)
        .eq('ciclo', ciclo)
        .maybeSingle();
      if (error) fallo('programas.findInscripcion', error);
      if (data) inscritos.set(clave, data.programa_id);
      return data?.programa_id ?? null;
    },
    async inscribir(trabajadorId, audiencia, programaId) {
      const { ciclo } = await cicloDe(trabajadorId);
      // Idempotente: si ya estaba inscrito (o lo inscribió otra petición a la vez), conserva su versión.
      const { error } = await db.from('programa_inscripciones').upsert(
        { trabajador_id: trabajadorId, audiencia, ciclo, programa_id: programaId },
        {
          onConflict: 'trabajador_id,audiencia,ciclo',
          ignoreDuplicates: true,
        },
      );
      if (error) fallo('programas.inscribir', error);
      const inscrito = await this.findInscripcion(trabajadorId, audiencia);
      if (!inscrito) {
        log.error('db_no_guardado', { operacion: 'programas.inscribir' });
        throw errores.baseDeDatos();
      }
      return inscrito;
    },
    async listInscripciones(empresaId, audiencia) {
      const filas = await todasLasPaginas(async (desde, hasta) => {
        const { data, error } = await db
          .from('programa_inscripciones')
          .select('trabajador_id, programa_id, ciclo, trabajadores!inner(empresa_id, ciclo)')
          .eq('audiencia', audiencia)
          .eq('trabajadores.empresa_id', empresaId)
          .order('trabajador_id')
          .order('ciclo')
          .range(desde, hasta);
        if (error) fallo('programas.listInscripciones', error);
        const parsed = z.array(AUDIENCIA_ROW).safeParse(data);
        if (!parsed.success) {
          log.error('db_forma_inesperada', { origen: 'programas.listInscripciones', ...describirZod(parsed.error) });
          throw errores.baseDeDatos();
        }
        return parsed.data;
      });
      return filas
        .filter((f) => f.ciclo === f.trabajadores.ciclo)
        .map((f) => ({ trabajadorId: f.trabajador_id, programaId: f.programa_id }));
    },
  };
}

/** ProgramasRepository: listProgresoDeClaves, listProgreso, guardarProgreso. */
function programasRepositoryGrupo2(
  db: Db,
  cicloDe: CicloDe,
  ahora: () => Date,
): Pick<ProgramasRepository, 'listProgresoDeClaves' | 'listProgreso' | 'guardarProgreso' | 'asignarMasivo'> {
  return {
    async asignarMasivo(empresaId, programaId) {
      const { data, error } = await db.rpc('programa_asignar_masivo', { p_empresa_id: empresaId, p_programa_id: programaId });
      if (error) fallo('programas.asignarMasivo', error);
      return data;
    },

    async listProgresoDeClaves(claves) {
      const registros: (RegistroActividad & { clave: string })[] = [];
      const Fila = RegistroActividadRowSchema.extend({
        ciclo: z.number().int(),
        actividades: z.object({ clave: z.string() }),
        trabajadores: z.object({ ciclo: z.number().int() }),
      });
      for (let i = 0; i < claves.length; i += LOTE_IDS) {
        const lote = claves.slice(i, i + LOTE_IDS);
        const filas = await todasLasPaginas(async (desde, hasta) => {
          const { data, error } = await db
            .from('progreso_actividad')
            .select(`${REGISTRO_ACTIVIDAD_COLUMNAS}, ciclo, actividades!inner(clave), trabajadores!inner(ciclo)`)
            .in('actividades.clave', [...lote])
            .order('id')
            .range(desde, hasta);
          if (error) fallo('programas.listProgresoDeClaves', error);
          const parsed = z.array(Fila).safeParse(data);
          if (!parsed.success) {
            log.error('db_forma_inesperada', { origen: 'programas.listProgresoDeClaves', ...describirZod(parsed.error) });
            throw errores.baseDeDatos();
          }
          return parsed.data;
        });
        // Solo el avance del ciclo actual de cada persona.
        const actuales = filas.filter((f) => f.ciclo === f.trabajadores.ciclo);
        registros.push(...actuales.map((f) => ({ ...toRegistroActividad(f), clave: f.actividades.clave })));
      }
      return registros;
    },
    async listProgreso(trabajadorId, actividadIds) {
      if (actividadIds.length === 0) return [];
      const { ciclo } = await cicloDe(trabajadorId);
      const { data, error } = await db
        .from('progreso_actividad')
        .select(REGISTRO_ACTIVIDAD_COLUMNAS)
        .eq('trabajador_id', trabajadorId)
        .eq('ciclo', ciclo)
        .in('actividad_id', [...actividadIds]);
      if (error) fallo('programas.listProgreso', error);
      return registrosActividad('programas.listProgreso', data);
    },
    async guardarProgreso(registros) {
      if (registros.length === 0) return;
      const filas = await Promise.all(
        registros.map(async (r) => ({
          trabajador_id: r.trabajadorId,
          actividad_id: r.actividadId,
          ciclo: (await cicloDe(r.trabajadorId)).ciclo,
          estado: r.estado,
          completada_at: r.completadaAt,
          updated_at: ahora().toISOString(),
        })),
      );
      const { error } = await db.from('progreso_actividad').upsert(filas, { onConflict: 'trabajador_id,actividad_id,ciclo' });
      if (error) fallo('programas.guardarProgreso', error);
    },
  };
}

export function programasRepository(db: Db, cicloDe: CicloDe, ahora: () => Date = () => new Date()): ProgramasRepository {
  return { ...programasRepositoryGrupo1(db, cicloDe), ...programasRepositoryGrupo2(db, cicloDe, ahora) };
}
