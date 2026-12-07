import type {
  EnviarRespuestasPayload,
  IntentoActivo,
  PreguntaPublica,
  RespuestaPayload,
  ResultadoIntento,
  SesionTrabajador,
} from '@volador/shared';
import { ESCALA_DESEMPENO, type Desempeno, type ModoNota, type TipoPregunta } from '@volador/shared/reglas';
import { AppError, errores } from '../lib/errors.ts';
import type {
  EvaluacionRepository,
  EvaluacionVersion,
  Intento,
  PreguntaConOpciones,
  RespuestaCalificada,
  RespuestaElegida,
} from '../puertos/index.ts';
import type { Curso, CursosRepository, ProgresoRepository } from '../puertos/cursos.ts';
import type { ProgramaService } from './programaService.ts';

// ── Lógica pura (sin E/S): el servidor elige, baraja y califica ──────────────────────────────────────────────

/** Copia barajada (Fisher–Yates). `aleatorio` devuelve un número en [0, 1). */
export function barajar<T>(items: readonly T[], aleatorio: () => number): T[] {
  const copia = [...items];
  for (let i = copia.length - 1; i > 0; i--) {
    const j = Math.floor(aleatorio() * (i + 1));
    const actual = copia[i] as T;
    copia[i] = copia[j] as T;
    copia[j] = actual;
  }
  return copia;
}

/** Tipo efectivo (las preguntas anteriores a 0009 son de opción única). */
export function tipoDe(pregunta: PreguntaConOpciones): TipoPregunta {
  return pregunta.tipo ?? 'unica';
}

/** ¿Cuenta en la nota automática? (`abierta` nunca). */
export function seCalifica(pregunta: PreguntaConOpciones): boolean {
  return tipoDe(pregunta) !== 'abierta' && pregunta.califica !== false;
}

/**
 * Puntos que vale la pregunta (0013): por defecto 1, así el puntaje es el número de respuestas correctas. En modo
 * `aciertos` (0016) cada pregunta vale 1 aunque tenga puntos.
 */
export function puntosDe(pregunta: PreguntaConOpciones, modo: ModoNota = 'puntaje'): number {
  return modo === 'aciertos' ? 1 : (pregunta.puntos ?? 1);
}

/**
 * Puntaje del intento: suma de los puntos de las respuestas correctas sobre la suma de los puntos de todas las
 * preguntas (con 1 punto cada una: correctas / preguntas, como antes de 0013).
 */
export function puntuar(
  preguntas: readonly PreguntaConOpciones[],
  calificadas: readonly { readonly preguntaId: string; readonly correcta: boolean | null }[],
  modo: ModoNota = 'puntaje',
): { readonly puntaje: number; readonly total: number } {
  const puntos = new Map(preguntas.map((p) => [p.id, puntosDe(p, modo)]));
  const puntaje = calificadas.reduce((t, r) => t + (r.correcta === true ? (puntos.get(r.preguntaId) ?? 0) : 0), 0);
  return { puntaje, total: preguntas.reduce((t, p) => t + puntosDe(p, modo), 0) };
}

/**
 * Una pregunta es utilizable si su configuración permite responderla (y, si se califica, acertarla):
 * unica = 2+ opciones y exactamente una correcta; multiple_exacta = 2+ opciones (y 1+ correcta si se califica);
 * multiple_n = al menos `seleccionar` opciones válidas; grupos = en cada grupo, `seleccionar` opciones válidas de
 * ese grupo; abierta = sin opciones y sin calificación automática.
 */
export function preguntaValida(pregunta: PreguntaConOpciones): boolean {
  const { opciones } = pregunta;
  const correctas = opciones.filter((o) => o.esCorrecta);
  switch (tipoDe(pregunta)) {
    case 'unica':
      return opciones.length >= 2 && correctas.length === 1;
    case 'multiple_exacta':
      return opciones.length >= 2 && (!seCalifica(pregunta) || correctas.length >= 1);
    case 'multiple_n': {
      const n = pregunta.seleccionar ?? 0;
      return n >= 1 && opciones.length >= n && (!seCalifica(pregunta) || correctas.length >= n);
    }
    case 'grupos': {
      const grupos = pregunta.grupos ?? [];
      if (grupos.length === 0 || new Set(grupos.map((g) => g.id)).size !== grupos.length) return false;
      const requeridas = grupos.reduce((t, g) => t + g.seleccionar, 0);
      if (opciones.length < requeridas) return false;
      return (
        !seCalifica(pregunta) ||
        grupos.every((g) => correctas.filter((o) => o.grupo === g.id).length >= g.seleccionar)
      );
    }
    case 'abierta':
      return opciones.length === 0 && !seCalifica(pregunta);
  }
}

/**
 * Vista pública: enunciado, ayuda, tipo y opciones barajadas SIN `esCorrecta` ni `grupo`. Las opciones fijas
 * ("Todas las anteriores", "No aplica") quedan al final, en su orden.
 */
export function aPreguntaPublica(pregunta: PreguntaConOpciones, aleatorio: () => number): PreguntaPublica {
  const libres = pregunta.opciones.filter((o) => !o.fija);
  const fijas = pregunta.opciones.filter((o) => o.fija);
  return {
    id: pregunta.id,
    tipo: tipoDe(pregunta),
    enunciado: pregunta.enunciado,
    ayuda: pregunta.ayuda ?? null,
    seleccionar: tipoDe(pregunta) === 'multiple_n' ? (pregunta.seleccionar ?? null) : null,
    grupos: tipoDe(pregunta) === 'grupos' ? (pregunta.grupos ?? []).map((g) => ({ ...g })) : null,
    califica: seCalifica(pregunta),
    opciones: [...barajar(libres, aleatorio), ...fijas].map(({ id, texto }) => ({ id, texto })),
  };
}

/** Ids distintos y todos de la pregunta. */
function idsValidos(ids: readonly string[], pregunta: PreguntaConOpciones): boolean {
  const propias = new Set(pregunta.opciones.map((o) => o.id));
  return new Set(ids).size === ids.length && ids.every((id) => propias.has(id));
}

/** Valida una respuesta contra su pregunta y la normaliza; `null` si no encaja con el tipo. */
export function validarRespuesta(pregunta: PreguntaConOpciones, r: RespuestaPayload): RespuestaElegida | null {
  const opcionIds = r.opcionIds ?? [];
  const base = { preguntaId: pregunta.id };
  switch (tipoDe(pregunta)) {
    case 'unica':
      if (r.grupos || r.texto !== undefined || opcionIds.length !== 1 || !idsValidos(opcionIds, pregunta)) return null;
      return { ...base, opcionIds, grupos: null, texto: null };
    case 'multiple_exacta':
      if (r.grupos || r.texto !== undefined || opcionIds.length < 1 || !idsValidos(opcionIds, pregunta)) return null;
      return { ...base, opcionIds, grupos: null, texto: null };
    case 'multiple_n':
      if (r.grupos || r.texto !== undefined || opcionIds.length !== pregunta.seleccionar || !idsValidos(opcionIds, pregunta)) {
        return null;
      }
      return { ...base, opcionIds, grupos: null, texto: null };
    case 'grupos': {
      const grupos = pregunta.grupos ?? [];
      const enviados = r.grupos;
      if (!enviados || r.texto !== undefined || opcionIds.length > 0) return null;
      if (Object.keys(enviados).length !== grupos.length) return null;
      const porGrupo: Record<string, readonly string[]> = {};
      const todas: string[] = [];
      for (const g of grupos) {
        const ids = enviados[g.id];
        if (!ids || ids.length !== g.seleccionar) return null;
        porGrupo[g.id] = ids;
        todas.push(...ids);
      }
      // Una opción no puede ir en dos grupos.
      if (!idsValidos(todas, pregunta)) return null;
      return { ...base, opcionIds: todas, grupos: porGrupo, texto: null };
    }
    case 'abierta': {
      const texto = r.texto?.trim() ?? '';
      if (r.grupos || opcionIds.length > 0 || texto.length === 0) return null;
      return { ...base, opcionIds: [], grupos: null, texto };
    }
  }
}

/**
 * Las respuestas deben corresponder exactamente a las preguntas del intento: una por pregunta, sin repetidas ni
 * ajenas, y cada una debe encajar con su pregunta. Devuelve las respuestas en el orden del intento o `null`.
 */
export function validarRespuestas(
  preguntasIds: readonly string[],
  preguntas: readonly PreguntaConOpciones[],
  respuestas: EnviarRespuestasPayload['respuestas'],
): RespuestaElegida[] | null {
  const enviadas = new Map<string, RespuestaPayload>();
  for (const r of respuestas) {
    if (enviadas.has(r.preguntaId)) return null;
    enviadas.set(r.preguntaId, r);
  }
  if (enviadas.size !== preguntasIds.length) return null;
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  const ordenadas: RespuestaElegida[] = [];
  for (const preguntaId of preguntasIds) {
    const enviada = enviadas.get(preguntaId);
    const pregunta = porId.get(preguntaId);
    if (!enviada || !pregunta) return null;
    const valida = validarRespuesta(pregunta, enviada);
    if (!valida) return null;
    ordenadas.push(valida);
  }
  return ordenadas;
}

/** ¿Acertó? `null` si la pregunta no se califica sola. */
export function esCorrecta(pregunta: PreguntaConOpciones, r: RespuestaElegida): boolean | null {
  if (!seCalifica(pregunta)) return null;
  const porId = new Map(pregunta.opciones.map((o) => [o.id, o]));
  const validas = (ids: readonly string[]) => ids.every((id) => porId.get(id)?.esCorrecta === true);
  switch (tipoDe(pregunta)) {
    case 'unica':
    case 'multiple_n':
      return r.opcionIds.length > 0 && validas(r.opcionIds);
    case 'multiple_exacta': {
      const correctas = pregunta.opciones.filter((o) => o.esCorrecta).map((o) => o.id);
      return r.opcionIds.length === correctas.length && validas(r.opcionIds);
    }
    case 'grupos':
      return (pregunta.grupos ?? []).every((g) => {
        const ids = r.grupos?.[g.id] ?? [];
        return ids.length === g.seleccionar && ids.every((id) => {
          const o = porId.get(id);
          return o?.esCorrecta === true && o.grupo === g.id;
        });
      });
    case 'abierta':
      return null;
  }
}

/** Califica cada respuesta (en el orden recibido). */
export function calificarRespuestas(
  preguntas: readonly PreguntaConOpciones[],
  respuestas: readonly RespuestaElegida[],
): RespuestaCalificada[] {
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  return respuestas.map((r) => {
    const pregunta = porId.get(r.preguntaId);
    return { ...r, correcta: pregunta ? esCorrecta(pregunta, r) : false };
  });
}

/** Puntaje = número de respuestas correctas (las que no se califican solas no suman). */
export function calificar(preguntas: readonly PreguntaConOpciones[], respuestas: readonly RespuestaElegida[]): number {
  return calificarRespuestas(preguntas, respuestas).filter((r) => r.correcta === true).length;
}

/** Nota de 0 a 10 con un decimal (SST-FOR-093: 0,83 por correcta sobre 12). */
export function nota(puntaje: number, total: number): number {
  return total > 0 ? Math.round((puntaje * ESCALA_DESEMPENO.notaMaxima * 10) / total) / 10 : 0;
}

/** Escala del formato: insatisfactorio (< 8/12), bueno (8–9/12), alto desempeño (10–12/12). */
export function desempeno(puntaje: number, total: number): Desempeno {
  const fraccion = total > 0 ? puntaje / total : 0;
  // Margen para el redondeo binario (10/12 debe ser "alto").
  if (fraccion + 1e-9 >= ESCALA_DESEMPENO.alto) return 'alto';
  if (fraccion + 1e-9 >= ESCALA_DESEMPENO.bueno) return 'bueno';
  return 'insatisfactorio';
}

interface ResumenIntentos {
  readonly abierto: Intento | undefined;
  readonly finalizados: number;
  readonly aprobado: boolean;
}

function resumir(intentos: readonly Intento[]): ResumenIntentos {
  return {
    abierto: intentos.find((i) => i.finalizadoAt === null),
    finalizados: intentos.filter((i) => i.finalizadoAt !== null).length,
    aprobado: intentos.some((i) => i.aprobado === true),
  };
}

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

export function createEvaluacionService(deps: EvaluacionServiceDeps): EvaluacionService {
  const { cursos, progreso, evaluacion, programa, ahora, aleatorio } = deps;

  async function cursoDe(sesion: SesionTrabajador, cursoId: string): Promise<Curso> {
    const curso = await cursos.findActivoDeEmpresa(cursoId, sesion.empresaId);
    if (!curso) throw errores.cursoNoEncontrado();
    await programa.asegurarCurso(sesion, curso.id);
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
      console.error(`[evaluacion] intento ${intento.id}: faltan preguntas`);
      throw errores.baseDeDatos();
    }
    return preguntas.filter((p): p is PreguntaConOpciones => p !== undefined);
  }

  async function aIntentoActivo(intento: Intento, numero: number, version: EvaluacionVersion): Promise<IntentoActivo> {
    const preguntas = await preguntasDelIntento(intento);
    return {
      intentoId: intento.id,
      preguntas: preguntas.map((p) => aPreguntaPublica(p, aleatorio)),
      intentoNumero: numero,
      maxIntentos: version.maxIntentos,
    };
  }

  async function versionPorId(versionId: string): Promise<EvaluacionVersion> {
    const version = await evaluacion.findVersion(versionId);
    if (!version) {
      console.error(`[evaluacion] versión ${versionId} inexistente`);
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
    async iniciarIntento(sesion, cursoId) {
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
      const calificables = elegidas.filter(seCalifica).reduce((t, p) => t + puntosDe(p, version.modoNota), 0);
      if (disponibles.length < version.preguntasPorIntento || calificables < version.notaMinima) {
        // Error de configuración: sin suficientes preguntas válidas la nota mínima podría ser inalcanzable.
        console.error(
          `[evaluacion] curso ${curso.id} v${version.version}: ${disponibles.length} preguntas válidas (${calificables} calificables), se necesitan ${version.preguntasPorIntento} y nota mínima ${version.notaMinima}`,
        );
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
      if (!abierto) throw new AppError(409, 'intento_concurrente', 'Hubo otra solicitud al mismo tiempo. Reintenta.');
      return aIntentoActivo(abierto, resumen.finalizados + 1, await versionPorId(abierto.versionId));
    },

    async enviarRespuestas(sesion, intentoId, payload) {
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
      const { puntaje, total } = puntuar(preguntas, calificadas, version.modoNota);
      const aprobado = puntaje >= version.notaMinima;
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
        return { ...base, intentosRestantes: 0, certificadoCodigo: null, debeReverVideo: true };
      }

      return {
        ...base,
        intentosRestantes: version.maxIntentos - finalizados,
        certificadoCodigo: null,
        debeReverVideo: false,
      };
    },
  };
}

/** Número aleatorio criptográfico en [0, 1) (Web Crypto, disponible en Workers). */
export function aleatorioSeguro(): number {
  const [valor = 0] = crypto.getRandomValues(new Uint32Array(1));
  return valor / 2 ** 32;
}
