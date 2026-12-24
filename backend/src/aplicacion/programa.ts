import { CERTIFICADO_INDUCCION } from '@volador/shared';
import type {
  Actividad,
  ActividadModulo,
  Audiencia,
  EstadoActividad,
  FormularioAsistencia,
  InduccionResumen,
  ProgramaTrabajador,
  SesionTrabajador,
} from '@volador/shared';
import type { AsistenciaRepository } from '../puertos/asistencia.ts';
import { AppError, errores } from '../dominio/errores.ts';
import type { ContratistasRepository } from '../puertos/contratistas.ts';
import type { FormatosRepository } from '../puertos/formatos.ts';
import type { ProgramaEmpresa, ProgramasRepository } from '../puertos/programa.ts';
import type { PeligrosRepository } from '../puertos/peligros.ts';
import type { Certificado, CertificadosRepository } from '../puertos/certificados.ts';
import type { EvaluacionRepository } from '../puertos/evaluacion.ts';
import type { ProgresoRepository } from '../puertos/cursos.ts';
import type { CertificadoService } from './certificados.ts';
import {
  actividadesEnOrden,
  esFormatoDigital,
  esManual,
  actividadDeEvaluacion,
  programaConPeligros,
  intentoAprobado,
  calcularEstados,
  programaCompleto,
  calcularProgreso,
  cambiosPorPersistir,
  cursosCon,
  cursosDelPrograma,
  reglasDeDocumentos,
} from '../dominio/programa.ts';
import type { FuentesLogros, TipoAutomatico } from '../dominio/programa.ts';
import type { VacunasRepository } from '../puertos/vacunas.ts';
import { log } from '../lib/log.ts';
import { resumenInduccion } from './programaInduccion.ts';
import { requisitosCalculados } from './vacunas.ts';

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ProgramaServiceDeps {
  readonly programas: ProgramasRepository;
  readonly progreso: ProgresoRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly peligros: PeligrosRepository;
  readonly formatos: FormatosRepository;
  /** Requisitos documentales de los contratistas (actividades `documento`). */
  readonly contratistas: Pick<ContratistasRepository, 'listRequisitos'>;
  readonly vacunas: Pick<VacunasRepository, 'config' | 'listDosis'>;
  /** Formularios de asistencia respondidos (módulos que lo llevan). */
  readonly asistencias: Pick<AsistenciaRepository, 'listIntentos'>;
  readonly certificados: CertificadosRepository;
  readonly certificado: CertificadoService;
  readonly ahora: () => Date;
}

/** Programa del trabajador ya calculado (para el trabajador y el panel admin). */
export interface CalculoPrograma {
  readonly programa: ProgramaEmpresa;
  readonly actividades: readonly Actividad[];
  readonly estados: readonly EstadoActividad[];
  readonly certificado: Certificado | null;
}

/** Quién recorre el programa: la sesión del trabajador o del contratista (o el trabajador visto desde el panel). */
export type Persona = Pick<SesionTrabajador, 'trabajadorId' | 'empresaId' | 'audiencia'>;

/** Módulo de la versión de la persona con su formulario de asistencia. */
export interface ModuloConFormulario {
  readonly modulo: ActividadModulo;
  readonly formulario: FormularioAsistencia;
  readonly videoCompleto: boolean;
  readonly registrada: boolean;
}

export interface ProgramaService {
  /** `GET /api/sst/programa`: calcula, guarda los cambios y emite el certificado si ya completó todo. */
  obtener(sesion: SesionTrabajador): Promise<ProgramaTrabajador>;
  /** Marca como hecho un formato o un enlace (idempotente). 409 si está bloqueado o se completa solo. */
  completar(sesion: SesionTrabajador, actividadId: string): Promise<ProgramaTrabajador>;
  /**
   * Tras un logro automático (video completo, evaluación aprobada, peligros registrados) o un reinicio: guarda el
   * estado y emite el certificado si corresponde. Devuelve el código vigente (o `null`). Sin programa no hace nada.
   */
  sincronizar(persona: Persona): Promise<string | null>;
  /**
   * El curso es del programa de la audiencia de la persona (o, para un trabajador, de ningún programa de
   * contratistas). Si no, 404 `curso_no_encontrado`: un contratista no ve los cursos del programa SST ni al revés.
   */
  asegurarCurso(persona: Persona, cursoId: string): Promise<void>;
  /**
   * Actividad de ese tipo y curso en el programa (o `null` si no está). 409 `actividad_bloqueada` si su
   * dependencia no está completa.
   */
  verificarDisponible(sesion: SesionTrabajador, tipo: TipoAutomatico, cursoId: string): Promise<Actividad | null>;
  /**
   * Formato digital del programa del trabajador por id de actividad. 404 si no existe en su programa (u otra
   * empresa) o no es digital; 409 `actividad_bloqueada` si su dependencia no está completa.
   */
  formatoDisponible(
    sesion: SesionTrabajador,
    actividadId: string,
  ): Promise<{ readonly actividadId: string; readonly formatoId: string; readonly programaId: string }>;
  /**
   * Módulo del programa de la persona con su formulario de asistencia; `null` si el módulo no lleva. 404 si no es de
   * su programa; 409 `actividad_bloqueada`.
   */
  moduloConFormulario(sesion: SesionTrabajador, actividadId: string): Promise<ModuloConFormulario | null>;
  /** Solo lectura (panel admin). `null` si la empresa no tiene programa activo para esa audiencia. */
  consultar(persona: Persona): Promise<CalculoPrograma | null>;
}

/** Emite el certificado del programa completo con el puntaje de su evaluación (idempotente). */
async function emitir(
  { evaluacion, certificado }: Pick<ProgramaServiceDeps, 'evaluacion' | 'certificado'>,
  trabajadorId: string,
  programa: ProgramaEmpresa,
  actividades: readonly Actividad[],
  fuentes: FuentesLogros,
): Promise<Certificado | null> {
  // El snapshot lleva el puntaje de la evaluación del programa (la primera, suelta o dentro de un módulo).
  const evaluacionDelPrograma = actividadDeEvaluacion(actividades);
  const aprobado = evaluacionDelPrograma && intentoAprobado(fuentes.intentos.get(evaluacionDelPrograma.cursoId));
  if (!evaluacionDelPrograma || !aprobado || aprobado.puntaje === null || aprobado.total === null) {
    log.error('programa_sin_evaluacion_aprobada', { programaId: programa.id });
    return null;
  }
  const versionEvaluacion = await evaluacion.findVersion(aprobado.versionId);
  return certificado.emitir({
    trabajadorId,
    programa: { id: programa.id, nombre: programa.nombre, proyecto: programa.proyecto, version: programa.version },
    // Programa de inducción de trabajadores y contratistas (0040): consecutivo IND- y la intensidad de su versión.
    ...(programa.audiencia === 'induccion'
      ? { induccion: { intensidadHoras: programa.intensidadHoras ?? CERTIFICADO_INDUCCION.intensidadInicialHoras } }
      : {}),
    evaluacionVersion: versionEvaluacion?.version ?? null,
    cursoId: evaluacionDelPrograma.cursoId,
    intento: { id: aprobado.id, puntaje: aprobado.puntaje, total: aprobado.total },
    requierePeligros: programaConPeligros(actividades),
  });
}

/** Fecha de la asistencia válida de cada módulo con formulario (0034). Sin formularios no consulta nada. */
async function asistenciasValidas(
  { asistencias }: Pick<ProgramaServiceDeps, 'asistencias'>,
  trabajadorId: string,
  actividades: readonly Actividad[],
): Promise<ReadonlyMap<string, string>> {
  const modulos = actividades.filter((a) => a.tipo === 'modulo' && a.config.formularioAsistencia).map((a) => a.id);
  const intentos = modulos.length > 0 ? await asistencias.listIntentos(trabajadorId, modulos) : [];
  return new Map(intentos.filter((i) => i.valida).map((i) => [i.actividadId, i.creadoEn]));
}

/** Documentos del contratista, con el estado de las vacunas calculado. Sin actividades de documento no consulta nada. */
async function requisitosDe(
  deps: ProgramaServiceDeps,
  persona: { readonly empresaId: string; readonly trabajadorId: string },
  actividades: readonly Actividad[],
) {
  const reglas = reglasDeDocumentos(actividades);
  if (reglas.length === 0) return [];
  return (await requisitosCalculados(deps, persona, reglas, deps.contratistas.listRequisitos(persona.trabajadorId))).registros;
}

/** Dependencias y ayudantes compartidos por los casos de uso de ProgramaService. */
function contextoPrograma(deps: ProgramaServiceDeps) {
  const { programas, progreso, evaluacion, peligros, formatos, contratistas, certificados, certificado, ahora } = deps;

  async function leerFuentes(trabajadorId: string, empresaId: string, actividades: readonly Actividad[]): Promise<FuentesLogros> {
    const cursosDe = (tipo: TipoAutomatico) => cursosCon(actividades, tipo);
    const digitales = actividades.some(esFormatoDigital);
    const ids = actividades.map((a) => a.id);
    const [registros, videos, intentos, identificaciones, enviados, requisitos, asistencias] = await Promise.all([
      programas.listProgreso(trabajadorId, ids),
      cursosDe('video').length > 0 ? progreso.listDeTrabajador(trabajadorId, cursosDe('video')) : Promise.resolve([]),
      Promise.all(cursosDe('evaluacion').map(async (c) => [c, await evaluacion.listIntentosVigentes(trabajadorId, c)] as const)),
      Promise.all(cursosDe('peligros').map(async (c) => [c, await peligros.findIdentificacion(trabajadorId, c)] as const)),
      digitales ? formatos.listEnviados(trabajadorId) : Promise.resolve([]),
      requisitosDe(deps, { empresaId, trabajadorId }, actividades),
      asistenciasValidas(deps, trabajadorId, actividades),
    ]);
    return {
      registros: new Map(registros.map((r) => [r.actividadId, r])),
      videos: new Map(
        videos.map((v) => [v.cursoId, { segundosVistos: v.segundosVistos, completadoAt: v.completadoAt, porcentaje: v.porcentaje }]),
      ),
      intentos: new Map(intentos),
      peligros: new Map(identificaciones.flatMap(([c, i]) => (i ? [[c, i.createdAt] as const] : []))),
      formatos: new Map(enviados.map((e) => [e.formatoId, e.enviadoAt])),
      requisitos: new Map(requisitos.map((r) => [r.requisito, r])),
      asistencias,
    };
  }

  async function calcular(trabajadorId: string, programa: ProgramaEmpresa) {
    const actividades = actividadesEnOrden(programa);
    const [fuentes, emitido] = await Promise.all([
      leerFuentes(trabajadorId, programa.empresaId, actividades),
      certificados.findByTrabajadorPrograma(trabajadorId, programa.id),
    ]);
    return { actividades, fuentes, estados: calcularEstados(actividades, fuentes), certificado: emitido };
  }

  /**
   * Versión del programa de la persona (0016): la de su inscripción (quien ya empezó termina con la suya) o la
   * publicada. Con `inscribir`, la primera vez que entra al recorrido queda inscrito en la publicada.
   */
  async function versionDe(persona: Persona, inscribir: boolean): Promise<ProgramaEmpresa | null> {
    const inscrito = await programas.findInscripcion(persona.trabajadorId, persona.audiencia);
    if (inscrito) {
      const suyo = await programas.findPorId(inscrito);
      if (suyo && suyo.empresaId === persona.empresaId) return suyo;
    }
    const publicada = await programas.findActivoDeEmpresa(persona.empresaId, persona.audiencia);
    if (!publicada || !inscribir || inscrito) return publicada;
    const final = await programas.inscribir(persona.trabajadorId, persona.audiencia, publicada.id);
    return final === publicada.id ? publicada : programas.findPorId(final);
  }

  async function programaDe(persona: Persona): Promise<ProgramaEmpresa> {
    const programa = await versionDe(persona, true);
    if (!programa) throw errores.programaNoEncontrado();
    return programa;
  }

  /** Persiste los logros automáticos y emite el certificado al completar todas las obligatorias. */
  async function sincronizarPrograma(trabajadorId: string, programa: ProgramaEmpresa): Promise<ProgramaTrabajador> {
    const { actividades, fuentes, estados, certificado: emitido } = await calcular(trabajadorId, programa);
    const cambios = cambiosPorPersistir(trabajadorId, actividades, estados, fuentes.registros);
    if (cambios.length > 0) await programas.guardarProgreso(cambios);

    let vigente = emitido;
    // El certificado del trabajador sale solo al completar; el de ingreso del contratista lo genera el admin
    // después de revisar sus documentos.
    if (!emitido && programa.audiencia !== 'contratista' && programaCompleto(actividades, estados)) {
      vigente = await emitir(deps, trabajadorId, programa, actividades, fuentes);
    }
    const publico = { id: programa.id, nombre: programa.nombre, proyecto: programa.proyecto, secciones: programa.secciones };
    return { programa: publico, estados, progreso: calcularProgreso(actividades, estados, vigente) };
  }

  return {
    deps,
    programas,
    progreso,
    evaluacion,
    peligros,
    formatos,
    contratistas,
    certificados,
    certificado,
    ahora,
    leerFuentes,
    calcular,
    versionDe,
    programaDe,
    sincronizarPrograma,
  };
}

type ContextoPrograma = ReturnType<typeof contextoPrograma>;

async function obtener(ctx: ContextoPrograma, ...[sesion]: Parameters<ProgramaService['obtener']>): ReturnType<ProgramaService['obtener']> {
  const { programaDe, sincronizarPrograma } = ctx;
  const propio = async () => sincronizarPrograma(sesion.trabajadorId, await programaDe(sesion));
  if (sesion.audiencia === 'induccion') return propio();
  // A la vez: son programas distintos y el resumen es solo lectura.
  const [calculado, induccion] = await Promise.all([propio(), induccionDelSidebar(ctx, sesion)]);
  return induccion ? { ...calculado, induccion } : calculado;
}

/** Sección «Inducción general» del sidebar: solo si la audiencia está publicada para la empresa (si no, `null`). */
async function induccionDelSidebar(ctx: ContextoPrograma, sesion: SesionTrabajador): Promise<InduccionResumen | null> {
  const { programas } = ctx;
  const [publicada, inscrito] = await Promise.all([
    programas.findActivoDeEmpresa(sesion.empresaId, 'induccion'),
    programas.findInscripcion(sesion.trabajadorId, 'induccion'),
  ]);
  if (!publicada) return null;
  const inscrita = inscrito && inscrito !== publicada.id ? await programas.findPorId(inscrito) : null;
  const suya = inscrita?.empresaId === sesion.empresaId ? inscrita : publicada;
  const { estados, certificado, fuentes } = await ctx.calcular(sesion.trabajadorId, suya);
  return resumenInduccion(suya, { estados, certificado, videos: fuentes.videos });
}

async function completar(
  ctx: ContextoPrograma,
  ...[sesion, actividadId]: Parameters<ProgramaService['completar']>
): ReturnType<ProgramaService['completar']> {
  const { programas, ahora, calcular, programaDe, sincronizarPrograma } = ctx;
  const programa = await programaDe(sesion);
  const { actividades, estados } = await calcular(sesion.trabajadorId, programa);
  const actividad = actividades.find((a) => a.id === actividadId);
  // Una actividad de otro programa (u otra empresa) responde igual que una inexistente.
  if (!actividad) throw errores.actividadNoEncontrada();
  // Un formato digital se completa al enviarlo firmado (la descarga en blanco no cuenta).
  if (!esManual(actividad)) throw errores.actividadAutomatica();
  const estado = estados.find((e) => e.actividadId === actividad.id);
  if (estado?.bloqueada) throw bloqueada(actividades, actividad);
  if (estado?.estado !== 'completada') {
    await programas.guardarProgreso([
      { trabajadorId: sesion.trabajadorId, actividadId: actividad.id, estado: 'completada', completadaAt: ahora().toISOString() },
    ]);
  }
  return sincronizarPrograma(sesion.trabajadorId, programa);
}

async function sincronizar(
  ctx: ContextoPrograma,
  ...[persona]: Parameters<ProgramaService['sincronizar']>
): ReturnType<ProgramaService['sincronizar']> {
  const { versionDe, sincronizarPrograma } = ctx;
  const programa = await versionDe(persona, false);
  if (!programa) return null;
  return (await sincronizarPrograma(persona.trabajadorId, programa)).progreso.certificado.codigo;
}

async function asegurarCurso(
  ctx: ContextoPrograma,
  ...[persona, cursoId]: Parameters<ProgramaService['asegurarCurso']>
): ReturnType<ProgramaService['asegurarCurso']> {
  const { programas, versionDe } = ctx;
  const propio = await versionDe(persona, true);
  if (propio && cursosDelPrograma(propio).has(cursoId)) return;
  // El contratista y el recorrido de inducción solo ven los cursos de su programa; el trabajador, cualquiera que no sea
  // de los contratistas ni de la inducción (esa se hace por `/induccion`).
  if (persona.audiencia !== 'trabajador') throw errores.cursoNoEncontrado();
  const ajenos: readonly Audiencia[] = ['contratista', 'induccion'];
  const programasAjenos = await Promise.all(ajenos.map((a) => programas.findActivoDeEmpresa(persona.empresaId, a)));
  if (programasAjenos.some((p) => p && cursosDelPrograma(p).has(cursoId))) throw errores.cursoNoEncontrado();
}

async function verificarDisponible(
  ctx: ContextoPrograma,
  ...[sesion, tipo, cursoId]: Parameters<ProgramaService['verificarDisponible']>
): ReturnType<ProgramaService['verificarDisponible']> {
  const { calcular, versionDe } = ctx;
  const programa = await versionDe(sesion, true);
  if (!programa) return null;
  const { actividades, estados } = await calcular(sesion.trabajadorId, programa);
  // La actividad suelta de ese tipo, o el módulo del curso (sus pasos los ordenan los servicios del curso).
  const actividad =
    actividades.find((a) => a.tipo === tipo && a.cursoId === cursoId) ??
    actividades.find((a) => a.tipo === 'modulo' && a.cursoId === cursoId && cursosCon([a], tipo).length > 0);
  if (!actividad) return null;
  if (estados.find((e) => e.actividadId === actividad.id)?.bloqueada) throw bloqueada(actividades, actividad);
  return actividad;
}

async function formatoDisponible(
  ctx: ContextoPrograma,
  ...[sesion, actividadId]: Parameters<ProgramaService['formatoDisponible']>
): ReturnType<ProgramaService['formatoDisponible']> {
  const { calcular, programaDe } = ctx;
  const programa = await programaDe(sesion);
  const { actividades, estados } = await calcular(sesion.trabajadorId, programa);
  const actividad = actividades.find((a) => a.id === actividadId);
  if (!actividad || actividad.tipo !== 'formato' || actividad.formatoId === null) throw errores.actividadNoEncontrada();
  if (estados.find((e) => e.actividadId === actividad.id)?.bloqueada) throw bloqueada(actividades, actividad);
  return { actividadId: actividad.id, formatoId: actividad.formatoId, programaId: programa.id };
}

async function moduloConFormulario(
  ctx: ContextoPrograma,
  ...[sesion, actividadId]: Parameters<ProgramaService['moduloConFormulario']>
): ReturnType<ProgramaService['moduloConFormulario']> {
  const programa = await ctx.programaDe(sesion);
  const { actividades, estados } = await ctx.calcular(sesion.trabajadorId, programa);
  const modulo = actividades.find((a) => a.id === actividadId);
  if (modulo?.tipo !== 'modulo') throw errores.actividadNoEncontrada();
  const estado = estados.find((e) => e.actividadId === modulo.id);
  if (estado?.bloqueada) throw bloqueada(actividades, modulo);
  const formulario = programa.formularios[modulo.id];
  if (!formulario) return null;
  const completo = (paso: 'video' | 'asistencia') => estado?.pasos?.find((p) => p.paso === paso)?.estado === 'completada';
  return { modulo, formulario, videoCompleto: completo('video'), registrada: completo('asistencia') };
}

async function consultar(
  ctx: ContextoPrograma,
  ...[persona]: Parameters<ProgramaService['consultar']>
): ReturnType<ProgramaService['consultar']> {
  const { calcular, versionDe } = ctx;
  const programa = await versionDe(persona, false);
  if (!programa) return null;
  const { actividades, estados, certificado: emitido } = await calcular(persona.trabajadorId, programa);
  return { programa, actividades, estados, certificado: emitido };
}

export function createProgramaService(deps: ProgramaServiceDeps): ProgramaService {
  const ctx = contextoPrograma(deps);
  return {
    obtener: (...args) => obtener(ctx, ...args),
    completar: (...args) => completar(ctx, ...args),
    sincronizar: (...args) => sincronizar(ctx, ...args),
    asegurarCurso: (...args) => asegurarCurso(ctx, ...args),
    verificarDisponible: (...args) => verificarDisponible(ctx, ...args),
    formatoDisponible: (...args) => formatoDisponible(ctx, ...args),
    moduloConFormulario: (...args) => moduloConFormulario(ctx, ...args),
    consultar: (...args) => consultar(ctx, ...args),
  };
}

/** 409 con el nombre de lo que falta: "Primero completa «Evaluación de conocimientos SG-SST»." */
export function bloqueada(actividades: readonly Actividad[], actividad: Actividad): AppError {
  const dependencia = actividades.find((a) => a.id === actividad.dependeDe);
  return errores.actividadBloqueada(dependencia?.titulo ?? null);
}
