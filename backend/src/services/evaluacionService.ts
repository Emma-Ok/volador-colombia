import type {
  EnviarRespuestasPayload,
  EstadoCurso,
  IntentoActivo,
  PreguntaPublica,
  ResultadoIntento,
  SesionTrabajador,
} from '@volador/shared';
import { AppError, errores } from '../lib/errors.ts';
import type {
  CertificadosRepository,
  Curso,
  CursosRepository,
  EvaluacionRepository,
  Intento,
  PeligrosRepository,
  PreguntaConOpciones,
  ProgresoRepository,
  RespuestaElegida,
} from '../repositories/types.ts';
import type { CertificadoService } from './certificadoService.ts';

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

/** Una pregunta es utilizable si tiene al menos dos opciones y exactamente una correcta. */
export function preguntaValida(pregunta: PreguntaConOpciones): boolean {
  return pregunta.opciones.length >= 2 && pregunta.opciones.filter((o) => o.esCorrecta).length === 1;
}

/** Vista pública de una pregunta: enunciado y opciones (barajadas) SIN `esCorrecta`. */
export function aPreguntaPublica(pregunta: PreguntaConOpciones, aleatorio: () => number): PreguntaPublica {
  return {
    id: pregunta.id,
    enunciado: pregunta.enunciado,
    opciones: barajar(pregunta.opciones, aleatorio).map(({ id, texto }) => ({ id, texto })),
  };
}

/**
 * Las respuestas deben corresponder exactamente a las preguntas del intento: una por pregunta, sin repetidas ni
 * ajenas, y cada opción debe ser de su pregunta. Devuelve las respuestas en el orden del intento o `null`.
 */
export function validarRespuestas(
  preguntasIds: readonly string[],
  preguntas: readonly PreguntaConOpciones[],
  respuestas: EnviarRespuestasPayload['respuestas'],
): RespuestaElegida[] | null {
  const elegidas = new Map<string, string>();
  for (const { preguntaId, opcionId } of respuestas) {
    if (elegidas.has(preguntaId)) return null;
    elegidas.set(preguntaId, opcionId);
  }
  if (elegidas.size !== preguntasIds.length) return null;
  const porId = new Map(preguntas.map((p) => [p.id, p]));
  const ordenadas: RespuestaElegida[] = [];
  for (const preguntaId of preguntasIds) {
    const opcionId = elegidas.get(preguntaId);
    const pregunta = porId.get(preguntaId);
    if (!opcionId || !pregunta?.opciones.some((o) => o.id === opcionId)) return null;
    ordenadas.push({ preguntaId, opcionId });
  }
  return ordenadas;
}

/** Puntaje = número de respuestas correctas. */
export function calificar(preguntas: readonly PreguntaConOpciones[], respuestas: readonly RespuestaElegida[]): number {
  const correctas = new Set(preguntas.flatMap((p) => p.opciones.filter((o) => o.esCorrecta).map((o) => `${p.id}:${o.id}`)));
  return respuestas.filter((r) => correctas.has(`${r.preguntaId}:${r.opcionId}`)).length;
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
  readonly certificados: CertificadosRepository;
  readonly peligros: PeligrosRepository;
  readonly certificado: CertificadoService;
  readonly ahora: () => Date;
  /** Fuente de aleatoriedad en [0, 1) (criptográfica en el Worker; fija en las pruebas). */
  readonly aleatorio: () => number;
}

export interface EvaluacionService {
  estado(sesion: SesionTrabajador, cursoId: string): Promise<EstadoCurso>;
  /** Abre un intento (o devuelve el abierto, con las mismas preguntas). */
  iniciarIntento(sesion: SesionTrabajador, cursoId: string): Promise<IntentoActivo>;
  /**
   * Califica en el servidor y cierra el intento. Si aprueba, emite el certificado, salvo que el curso exija la
   * identificación de peligros (`requiere_peligros`): entonces se emite al registrarla (paso 3).
   */
  enviarRespuestas(sesion: SesionTrabajador, intentoId: string, payload: EnviarRespuestasPayload): Promise<ResultadoIntento>;
}

export function createEvaluacionService(deps: EvaluacionServiceDeps): EvaluacionService {
  const { cursos, progreso, evaluacion, certificados, peligros, certificado, ahora, aleatorio } = deps;

  async function cursoDe(sesion: SesionTrabajador, cursoId: string): Promise<Curso> {
    const curso = await cursos.findActivoDeEmpresa(cursoId, sesion.empresaId);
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
      console.error(`[evaluacion] intento ${intento.id}: faltan preguntas`);
      throw errores.baseDeDatos();
    }
    return preguntas.filter((p): p is PreguntaConOpciones => p !== undefined);
  }

  async function aIntentoActivo(intento: Intento, numero: number, curso: Curso): Promise<IntentoActivo> {
    const preguntas = await preguntasDelIntento(intento);
    return {
      intentoId: intento.id,
      preguntas: preguntas.map((p) => aPreguntaPublica(p, aleatorio)),
      intentoNumero: numero,
      maxIntentos: curso.maxIntentos,
    };
  }

  return {
    async estado(sesion, cursoId) {
      const curso = await cursoDe(sesion, cursoId);
      const [completado, intentos, emitido, identificacion] = await Promise.all([
        videoCompletado(sesion.trabajadorId, curso.id),
        evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id),
        certificados.findByTrabajadorCurso(sesion.trabajadorId, curso.id),
        curso.requierePeligros ? peligros.findIdentificacion(sesion.trabajadorId, curso.id) : Promise.resolve(null),
      ]);
      const resumen = resumir(intentos);
      const aprobada = resumen.aprobado || emitido !== null;
      const evaluacionEstado: EstadoCurso['evaluacion'] = aprobada
        ? 'aprobada'
        : !completado
          ? 'bloqueada'
          : resumen.finalizados >= curso.maxIntentos
            ? 'agotada'
            : 'disponible';
      const vigente = emitido !== null && !emitido.revocado;
      return {
        video: completado ? 'completado' : 'pendiente',
        evaluacion: evaluacionEstado,
        // Paso 3: con `requiere_peligros = false` el flujo va del 2 al 4.
        peligros: !curso.requierePeligros
          ? 'no_aplica'
          : identificacion
            ? 'completada'
            : aprobada
              ? 'disponible'
              : 'bloqueada',
        // Solo con todo completo: el certificado existe únicamente si se cumplieron los pasos que exige el curso.
        certificado: vigente ? 'disponible' : 'bloqueado',
        certificadoCodigo: vigente ? emitido.codigo : null,
      };
    },

    async iniciarIntento(sesion, cursoId) {
      const curso = await cursoDe(sesion, cursoId);
      if (!(await videoCompletado(sesion.trabajadorId, curso.id))) throw errores.videoPendiente();

      const intentos = await evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id);
      const resumen = resumir(intentos);
      if (resumen.aprobado) throw errores.evaluacionAprobada();
      if (resumen.abierto) return aIntentoActivo(resumen.abierto, resumen.finalizados + 1, curso);
      if (resumen.finalizados >= curso.maxIntentos) throw errores.intentosAgotados();

      const disponibles = (await evaluacion.listPreguntasActivas(curso.id)).filter(preguntaValida);
      if (disponibles.length < curso.preguntasPorIntento) {
        // Error de configuración: sin suficientes preguntas válidas la nota mínima podría ser inalcanzable.
        console.error(
          `[evaluacion] curso ${curso.id}: ${disponibles.length} preguntas válidas, se necesitan ${curso.preguntasPorIntento}`,
        );
        throw errores.evaluacionNoDisponible();
      }
      const elegidas = barajar(disponibles, aleatorio).slice(0, curso.preguntasPorIntento);
      const creado = await evaluacion.crearIntento({
        trabajadorId: sesion.trabajadorId,
        cursoId: curso.id,
        preguntasIds: elegidas.map((p) => p.id),
      });
      if (creado) return aIntentoActivo(creado, resumen.finalizados + 1, curso);

      // Otro clic lo abrió a la vez: se retoma ese.
      const abierto = resumir(await evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id)).abierto;
      if (!abierto) throw new AppError(409, 'intento_concurrente', 'Hubo otra solicitud al mismo tiempo. Reintenta.');
      return aIntentoActivo(abierto, resumen.finalizados + 1, curso);
    },

    async enviarRespuestas(sesion, intentoId, payload) {
      if (payload.intentoId !== intentoId) throw errores.respuestasInvalidas();
      const intento = await evaluacion.findIntento(intentoId);
      if (!intento) throw errores.intentoNoEncontrado();
      if (intento.trabajadorId !== sesion.trabajadorId) throw errores.intentoAjeno();
      if (intento.finalizadoAt !== null || intento.archivado) throw errores.intentoCerrado();
      const curso = await cursoDe(sesion, intento.cursoId);

      const preguntas = await preguntasDelIntento(intento);
      const respuestas = validarRespuestas(intento.preguntasIds, preguntas, payload.respuestas);
      if (!respuestas) throw errores.respuestasInvalidas();

      const puntaje = calificar(preguntas, respuestas);
      const total = preguntas.length;
      const aprobado = puntaje >= curso.notaMinima;
      const cerrado = await evaluacion.cerrarIntento(intento.id, {
        respuestas,
        puntaje,
        total,
        aprobado,
        finalizadoAt: ahora().toISOString(),
      });
      if (!cerrado) throw errores.intentoCerrado();

      const finalizados = resumir(await evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id)).finalizados;
      const base = { aprobado, puntaje, total, notaMinima: curso.notaMinima };

      if (aprobado) {
        const restantes = Math.max(0, curso.maxIntentos - finalizados);
        // Con identificación de peligros pendiente, el certificado espera al paso 3 (si ya la hizo, p. ej. tras una
        // reinducción, se emite ahora).
        const faltanPeligros =
          curso.requierePeligros && (await peligros.findIdentificacion(sesion.trabajadorId, curso.id)) === null;
        if (faltanPeligros) {
          return { ...base, intentosRestantes: restantes, certificadoCodigo: null, peligrosPendiente: true, debeReverVideo: false };
        }
        const emitido = await certificado.emitir({ trabajadorId: sesion.trabajadorId, curso, intento: { id: intento.id, puntaje, total } });
        return {
          ...base,
          intentosRestantes: restantes,
          certificadoCodigo: emitido.revocado ? null : emitido.codigo,
          peligrosPendiente: false,
          debeReverVideo: false,
        };
      }

      if (finalizados >= curso.maxIntentos) {
        // Agotó los intentos: vuelve a ver el video y tendrá intentos nuevos (los anteriores quedan archivados).
        await progreso.reiniciar(sesion.trabajadorId, curso.id, ahora().toISOString());
        await evaluacion.archivarIntentos(sesion.trabajadorId, curso.id);
        return { ...base, intentosRestantes: 0, certificadoCodigo: null, peligrosPendiente: false, debeReverVideo: true };
      }

      return {
        ...base,
        intentosRestantes: curso.maxIntentos - finalizados,
        certificadoCodigo: null,
        peligrosPendiente: false,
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
