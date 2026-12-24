import type { EnviarRespuestasPayload, IntentoActivo, ResultadoIntento, SesionTrabajador } from '@volador/shared';
import { secuenciaDe } from '@volador/shared/asistencia/reglas';
import { ErrorConflicto, errores } from '../dominio/errores.ts';
import type { EvaluacionRepository, EvaluacionVersion, Intento, PreguntaConOpciones } from '../puertos/evaluacion.ts';
import type { Curso, CursosRepository, ProgresoRepository } from '../puertos/cursos.ts';
import type { ProgramaService } from './programa.ts';
import {
  barajar,
  totales,
  puntuar,
  preguntaValida,
  aPreguntaPublica,
  validarRespuestas,
  calificarRespuestas,
  nota,
  desempeno,
  resumir,
} from '../dominio/evaluacion.ts';
import { log } from '../lib/log.ts';
import { notificadorNulo, type Notificador } from './notificaciones.ts';

// ── Servicio (orquesta repositorios) ─────────────────────────────────────────────────────────────────────────

export interface EvaluacionServiceDeps {
  readonly cursos: CursosRepository;
  readonly progreso: ProgresoRepository;
  readonly evaluacion: EvaluacionRepository;
  /** Programa del trabajador: dependencias (`depende_de`), logros y certificado. */
  readonly programa: Pick<ProgramaService, 'sincronizar' | 'verificarDisponible' | 'asegurarCurso'>;
  readonly ahora: () => Date;
  /** Fuente de aleatoriedad en [0, 1) (criptográfica en el Worker; fija en las pruebas). */
  readonly aleatorio: () => number;
  /** Aviso `evaluacion_reprobada_max_intentos` a los admins (nunca lanza). */
  readonly notificador?: Notificador;
}

export interface EvaluacionService {
  /** Abre un intento (o devuelve el abierto, con las mismas preguntas). */
  iniciarIntento(sesion: SesionTrabajador, cursoId: string): Promise<IntentoActivo>;
  /**
   * Califica en el servidor y cierra el intento. Al aprobar, la actividad de evaluación del programa queda
   * completa (y si con eso el programa está completo, se emite el certificado).
   */
  enviarRespuestas(sesion: SesionTrabajador, intentoId: string, payload: EnviarRespuestasPayload): Promise<ResultadoIntento>;
}

/** Dependencias y ayudantes compartidos por los casos de uso de EvaluacionService. */
function contextoEvaluacion(deps: EvaluacionServiceDeps) {
  const { cursos, progreso, evaluacion, programa, ahora, aleatorio } = deps;
  const notificador = deps.notificador ?? notificadorNulo;

  async function cursoDe(sesion: SesionTrabajador, cursoId: string): Promise<Curso> {
    const [curso] = await Promise.all([cursos.findActivoDeEmpresa(cursoId, sesion.empresaId), programa.asegurarCurso(sesion, cursoId)]);
    if (!curso) throw errores.cursoNoEncontrado();
    return curso;
  }

  async function videoCompletado(trabajadorId: string, cursoId: string): Promise<boolean> {
    return (await progreso.find(trabajadorId, cursoId))?.completadoAt != null;
  }

  /** Preguntas del intento en su orden (aunque alguna se haya desactivado después de abrirlo). */
  async function preguntasDelIntento(intento: Intento): Promise<PreguntaConOpciones[]> {
    const porId = new Map((await evaluacion.findPreguntas(intento.preguntasIds)).map((p) => [p.id, p]));
    const preguntas = intento.preguntasIds.map((id) => porId.get(id));
    if (preguntas.some((p) => p === undefined)) {
      log.error('evaluacion_intento_sin_preguntas', { intentoId: intento.id });
      throw errores.baseDeDatos();
    }
    return preguntas.filter((p): p is PreguntaConOpciones => p !== undefined);
  }

  async function aIntentoActivo(intento: Intento, numero: number, version: EvaluacionVersion): Promise<IntentoActivo> {
    const preguntas = await preguntasDelIntento(intento);
    return {
      intentoId: intento.id,
      // Opciones barajadas con una semilla estable por persona y pregunta: al recargar o reintentar se ven igual.
      preguntas: preguntas.map((p) => aPreguntaPublica(p, secuenciaDe(`${intento.trabajadorId}:${p.id}`))),
      intentoNumero: numero,
      maxIntentos: version.maxIntentos,
    };
  }

  async function versionPorId(versionId: string): Promise<EvaluacionVersion> {
    const version = await evaluacion.findVersion(versionId);
    if (!version) {
      log.error('evaluacion_version_inexistente', { versionId });
      throw errores.baseDeDatos();
    }
    return version;
  }

  /**
   * Versión de la evaluación del trabajador en el curso: la asignada (quien ya empezó termina con la suya) o, la
   * primera vez, la publicada, que queda asignada.
   */
  async function versionDelTrabajador(trabajadorId: string, cursoId: string): Promise<EvaluacionVersion> {
    const asignada = await evaluacion.findAsignacion(trabajadorId, cursoId);
    if (asignada) return versionPorId(asignada);
    const publicada = await evaluacion.findVersionPublicada(cursoId);
    if (!publicada) throw errores.evaluacionNoDisponible();
    const final = await evaluacion.asignar(trabajadorId, cursoId, publicada.id);
    return final === publicada.id ? publicada : versionPorId(final);
  }

  return {
    deps,
    cursos,
    progreso,
    evaluacion,
    programa,
    ahora,
    aleatorio,
    notificador,
    cursoDe,
    videoCompletado,
    preguntasDelIntento,
    aIntentoActivo,
    versionPorId,
    versionDelTrabajador,
  };
}

type ContextoEvaluacion = ReturnType<typeof contextoEvaluacion>;

async function iniciarIntento(
  ctx: ContextoEvaluacion,
  ...[sesion, cursoId]: Parameters<EvaluacionService['iniciarIntento']>
): ReturnType<EvaluacionService['iniciarIntento']> {
  const { evaluacion, programa, aleatorio, cursoDe, videoCompletado, aIntentoActivo, versionPorId, versionDelTrabajador } = ctx;
  const curso = await cursoDe(sesion, cursoId);
  if (!(await videoCompletado(sesion.trabajadorId, curso.id))) throw errores.videoPendiente();
  await programa.verificarDisponible(sesion, 'evaluacion', curso.id);

  const intentos = await evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id);
  const resumen = resumir(intentos);
  if (resumen.aprobado) throw errores.evaluacionAprobada();
  // Un intento abierto sigue con su versión (las mismas preguntas).
  if (resumen.abierto) {
    return aIntentoActivo(resumen.abierto, resumen.finalizados + 1, await versionPorId(resumen.abierto.versionId));
  }
  const version = await versionDelTrabajador(sesion.trabajadorId, curso.id);
  if (resumen.finalizados >= version.maxIntentos) throw errores.intentosAgotados();

  const disponibles = (await evaluacion.listPreguntasActivas(version.id)).filter(preguntaValida);
  // Orden fijo (SST-FOR-093): las primeras en su `orden`; si no, al azar.
  const elegidas = (version.ordenFijo ? disponibles : barajar(disponibles, aleatorio)).slice(0, version.preguntasPorIntento);
  const { calificable } = totales(elegidas, version.modoNota);
  // Error de configuración: el banco no alcanza para el intento, o el intento no tendría nada que calificar. Las
  // preguntas que no se califican salen del denominador (`apruebaIntento`), así que no hace falta que las
  // calificables sumen la nota mínima.
  if (disponibles.length < version.preguntasPorIntento || calificable <= 0) {
    log.error('evaluacion_mal_configurada', {
      cursoId: curso.id,
      version: version.version,
      validas: disponibles.length,
      calificables: calificable,
      porIntento: version.preguntasPorIntento,
      notaMinima: version.notaMinima,
    });
    throw errores.evaluacionNoDisponible();
  }
  const creado = await evaluacion.crearIntento({
    trabajadorId: sesion.trabajadorId,
    cursoId: curso.id,
    versionId: version.id,
    preguntasIds: elegidas.map((p) => p.id),
  });
  if (creado) return aIntentoActivo(creado, resumen.finalizados + 1, version);

  // Otro clic lo abrió a la vez: se retoma ese.
  const abierto = resumir(await evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id)).abierto;
  if (!abierto) throw new ErrorConflicto('intento_concurrente', 'Hubo otra solicitud al mismo tiempo. Reintenta.');
  return aIntentoActivo(abierto, resumen.finalizados + 1, await versionPorId(abierto.versionId));
}

async function enviarRespuestas(
  ctx: ContextoEvaluacion,
  ...[sesion, intentoId, payload]: Parameters<EvaluacionService['enviarRespuestas']>
): ReturnType<EvaluacionService['enviarRespuestas']> {
  const { progreso, evaluacion, programa, ahora, notificador, cursoDe, preguntasDelIntento, versionPorId } = ctx;
  if (payload.intentoId !== intentoId) throw errores.respuestasInvalidas();
  const intento = await evaluacion.findIntento(intentoId);
  if (!intento) throw errores.intentoNoEncontrado();
  if (intento.trabajadorId !== sesion.trabajadorId) throw errores.intentoAjeno();
  if (intento.finalizadoAt !== null || intento.archivado) throw errores.intentoCerrado();
  const curso = await cursoDe(sesion, intento.cursoId);
  // Se califica con la versión del intento (aunque después se haya publicado otra).
  const version = await versionPorId(intento.versionId);

  const preguntas = await preguntasDelIntento(intento);
  const respuestas = validarRespuestas(intento.preguntasIds, preguntas, payload.respuestas);
  if (!respuestas) throw errores.respuestasInvalidas();

  const calificadas = calificarRespuestas(preguntas, respuestas);
  const { puntaje, total, aprobado, minimo } = puntuar(preguntas, calificadas, version.modoNota, version.notaMinima);
  const cerrado = await evaluacion.cerrarIntento(intento.id, {
    respuestas: calificadas,
    puntaje,
    total,
    aprobado,
    finalizadoAt: ahora().toISOString(),
  });
  if (!cerrado) throw errores.intentoCerrado();

  const finalizados = resumir(await evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id)).finalizados;
  const base = {
    aprobado,
    puntaje,
    total,
    notaMinima: version.notaMinima,
    minimoParaAprobar: minimo,
    nota: nota(puntaje, total),
    desempeno: desempeno(puntaje, total),
    pendientesRevision: calificadas.filter((r) => r.correcta === null).length,
  };

  if (aprobado) {
    // La actividad de evaluación queda completa; el certificado sale solo si ya completó todo el programa.
    const codigo = await programa.sincronizar(sesion);
    return {
      ...base,
      intentosRestantes: Math.max(0, version.maxIntentos - finalizados),
      certificadoCodigo: codigo,
      debeReverVideo: false,
    };
  }

  if (finalizados >= version.maxIntentos) {
    // Agotó los intentos: vuelve a ver el video y tendrá intentos nuevos (los anteriores quedan archivados).
    await progreso.reiniciar(sesion.trabajadorId, curso.id, ahora().toISOString());
    await evaluacion.archivarIntentos(sesion.trabajadorId, curso.id);
    // La actividad del video vuelve a pendiente (y su registro de asistencia con ella).
    await programa.sincronizar(sesion);
    await notificador.notificar('evaluacion_reprobada_max_intentos', {
      trabajadorId: sesion.trabajadorId,
      valores: { curso: curso.titulo },
      entidad: { tipo: 'intento', id: intento.id },
    });
    return { ...base, intentosRestantes: 0, certificadoCodigo: null, debeReverVideo: true };
  }

  return {
    ...base,
    intentosRestantes: version.maxIntentos - finalizados,
    certificadoCodigo: null,
    debeReverVideo: false,
  };
}

export function createEvaluacionService(deps: EvaluacionServiceDeps): EvaluacionService {
  const ctx = contextoEvaluacion(deps);
  return {
    iniciarIntento: (...args) => iniciarIntento(ctx, ...args),
    enviarRespuestas: (...args) => enviarRespuestas(ctx, ...args),
  };
}

/** Número aleatorio criptográfico en [0, 1) (Web Crypto, disponible en Workers). */
export function aleatorioSeguro(): number {
  const [valor = 0] = crypto.getRandomValues(new Uint32Array(1));
  return valor / 2 ** 32;
}
