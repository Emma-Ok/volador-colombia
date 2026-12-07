import {
  erroresVersion,
  type ConfigEvaluacion,
  type Direccion,
  type EvaluacionContenido,
  type EvaluacionesContenido,
  type EvaluacionVersionAdmin,
  type PreguntaEditable,
  type PreguntaPayload,
  type ResumenCambios,
  type SubidaVideo,
  type VideoAdmin,
  type VideoCambios,
  type VideoManualPayload,
  type VideosContenido,
  type VistaPreviaEvaluacion,
} from '@volador/shared';
import { AUDIENCIAS, REGLAS_CONTENIDO, REGLAS_VIDEO } from '@volador/shared/reglas';
import type { StreamCliente } from '../adaptadores/stream/cloudflareStream.ts';
import { AppError, errores } from '../lib/errors.ts';
import type {
  AdminSesionActiva,
  AuditoriaRepository,
  ContenidoRepository,
  EntradaAuditoria,
  VideoRegistro,
  VideosRepository,
} from '../puertos/index.ts';
import type { ProgramasRepository } from '../puertos/programa.ts';
import type { EvaluacionRepository, EvaluacionVersion, PreguntaConOpciones } from '../puertos/evaluacion.ts';
import type { Curso, CursosRepository } from '../puertos/cursos.ts';
import { aPreguntaPublica } from '../dominio/evaluacion.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';

/**
 * Gestor de contenido del panel: evaluaciones versionadas. Solo el rol `sst` cambia algo (`consulta` solo ve).
 * Se edita siempre un borrador; publicar lo vuelve la versión que reciben los trabajadores nuevos (quien ya empezó
 * sigue con la suya). Cada cambio queda en `audit_log` con el antes y el después.
 */
export interface ContenidoServiceDeps {
  readonly cursos: CursosRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly contenido: ContenidoRepository;
  readonly auditoria: AuditoriaRepository;
  readonly videos: VideosRepository;
  /** Programas publicados: un módulo que está en uno no puede quedarse sin video. */
  readonly programas: Pick<ProgramasRepository, 'findActivoDeEmpresa'>;
  /** `null`: faltan CF_ACCOUNT_ID / CF_STREAM_API_TOKEN (solo se puede pegar un Video ID con su duración). */
  readonly stream: StreamCliente | null;
  readonly aleatorio: () => number;
}

export interface ContenidoService {
  listarEvaluaciones(admin: AdminSesionActiva): Promise<EvaluacionesContenido>;
  evaluacion(admin: AdminSesionActiva, cursoId: string): Promise<EvaluacionContenido>;
  /** Crea el borrador (copia de la publicada) o devuelve el que ya existe. */
  crearBorrador(admin: AdminSesionActiva, cursoId: string): Promise<EvaluacionContenido>;
  configurar(admin: AdminSesionActiva, cursoId: string, config: ConfigEvaluacion): Promise<EvaluacionContenido>;
  agregarPregunta(admin: AdminSesionActiva, cursoId: string, pregunta: PreguntaPayload): Promise<EvaluacionContenido>;
  editarPregunta(admin: AdminSesionActiva, cursoId: string, preguntaId: string, pregunta: PreguntaPayload): Promise<EvaluacionContenido>;
  quitarPregunta(admin: AdminSesionActiva, cursoId: string, preguntaId: string): Promise<EvaluacionContenido>;
  moverPregunta(admin: AdminSesionActiva, cursoId: string, preguntaId: string, direccion: Direccion): Promise<EvaluacionContenido>;
  vistaPrevia(admin: AdminSesionActiva, cursoId: string): Promise<VistaPreviaEvaluacion>;
  resumen(admin: AdminSesionActiva, cursoId: string): Promise<ResumenCambios>;
  publicar(admin: AdminSesionActiva, cursoId: string): Promise<EvaluacionContenido>;
  descartar(admin: AdminSesionActiva, cursoId: string): Promise<EvaluacionContenido>;
  // Videos (0018)
  /** Lista los videos (y consulta a Stream los que siguen procesando) y los módulos con su video. */
  listarVideos(admin: AdminSesionActiva): Promise<VideosContenido>;
  /** URL de subida directa de un solo uso (el navegador sube el archivo a Stream). */
  crearSubida(admin: AdminSesionActiva, titulo: string): Promise<SubidaVideo>;
  registrarManual(admin: AdminSesionActiva, payload: VideoManualPayload): Promise<VideosContenido>;
  editarVideo(admin: AdminSesionActiva, videoId: string, cambios: VideoCambios): Promise<VideosContenido>;
  refrescarVideo(admin: AdminSesionActiva, videoId: string): Promise<VideosContenido>;
  asignarVideo(admin: AdminSesionActiva, cursoId: string, videoId: string | null): Promise<VideosContenido>;
}

/** Máximo de caracteres del antes/después en `audit_log` (la auditoría no guarda evaluaciones enteras). */
const MAX_DETALLE = 4000;

/** Antes/después para `audit_log.detalle` (texto JSON acotado). */
export function json(valor: unknown): string {
  const texto = JSON.stringify(valor);
  return texto.length > MAX_DETALLE ? `${texto.slice(0, MAX_DETALLE)}…` : texto;
}

export const erroresContenido = {
  soloLectura: () => new AppError(403, 'solo_lectura', 'Tu rol es de consulta: solo el responsable SST puede editar el contenido.'),
  sinBorrador: () => new AppError(409, 'sin_borrador', 'No hay un borrador en edición. Crea uno para hacer cambios.'),
  noPublicable: (detalle: string) => new AppError(409, 'borrador_invalido', `El borrador no se puede publicar: ${detalle}`),
  preguntaNoEncontrada: () => new AppError(404, 'pregunta_no_encontrada', 'Esta pregunta no está en el borrador.'),
  demasiadasPreguntas: () =>
    new AppError(409, 'demasiadas_preguntas', `Una evaluación admite hasta ${REGLAS_CONTENIDO.maxPreguntas} preguntas.`),
  versionCambio: () =>
    new AppError(409, 'version_cambio', 'Otro responsable publicó o descartó este borrador. Recarga la página.'),
  streamNoConfigurado: () =>
    new AppError(409, 'stream_no_configurado', 'Stream pendiente de configurar: pega el Video ID y la duración a mano.'),
  videoNoEncontrado: () => new AppError(404, 'video_no_encontrado', 'Este video no existe en la empresa.'),
  videoNoEnStream: () => new AppError(404, 'video_no_en_stream', 'Ese Video ID no existe en la cuenta de Cloudflare Stream.'),
  videoDuplicado: () => new AppError(409, 'video_duplicado', 'Ese Video ID ya está registrado.'),
  videoNoListo: () => new AppError(409, 'video_no_listo', 'El video aún no está listo: espera a que Stream termine de procesarlo.'),
  videoEnProgramaPublicado: () =>
    new AppError(
      409,
      'video_en_programa_publicado',
      'Este módulo está en un programa publicado: asígnale otro video listo en lugar de quitarlo.',
    ),
  duracionRequerida: () =>
    new AppError(400, 'duracion_requerida', 'Sin Stream configurado, escribe la duración del video en segundos.'),
  actividadNoEncontrada: () => new AppError(404, 'actividad_no_encontrada', 'Esta actividad no está en el borrador.'),
  actividadDependida: () =>
    new AppError(409, 'actividad_dependida', 'Otra actividad depende de esta: quita o cambia primero esa actividad.'),
  actividadDuplicada: () => new AppError(409, 'actividad_duplicada', 'Esa actividad ya está en el programa.'),
  origenNoEncontrado: () => new AppError(404, 'origen_no_encontrado', 'Ese formato o requisito no existe en la empresa.'),
  requisitoNoAplica: () => new AppError(409, 'requisito_no_aplica', 'Los requisitos de documentos son solo del programa de contratistas.'),
  cambiosNoAplican: (detalle: string) => new AppError(400, 'cambios_no_aplican', detalle),
  formatoNoEncontrado: () => new AppError(404, 'formato_no_encontrado', 'Este formato no existe en la empresa.'),
};

function aVideoAdmin(v: VideoRegistro, cursosConVideo: readonly { readonly id: string; readonly videoId: string | null }[]): VideoAdmin {
  return {
    id: v.id,
    titulo: v.titulo,
    streamUid: v.streamUid,
    estado: v.estado,
    duracionSeg: v.duracionSeg,
    miniaturaUrl: v.miniaturaUrl,
    porcentajeMinimo: v.porcentajeMinimo,
    origen: v.origen,
    createdAt: v.createdAt,
    cursos: cursosConVideo.filter((c) => c.videoId === v.id).map((c) => c.id),
  };
}

/** Pregunta del repositorio → forma del editor (con la clave). */
/** Pregunta sin su clave: ninguna opción marcada como correcta. */
export function sinClaves(p: PreguntaEditable): PreguntaEditable {
  return { ...p, opciones: p.opciones.map((o) => ({ ...o, esCorrecta: false })) };
}

export function aEditable(p: PreguntaConOpciones, i: number): PreguntaEditable {
  const tipo = p.tipo ?? 'unica';
  return {
    id: p.id,
    orden: i + 1,
    tipo,
    enunciado: p.enunciado,
    ayuda: p.ayuda ?? null,
    seleccionar: p.seleccionar ?? null,
    grupos: p.grupos ? p.grupos.map((g) => ({ ...g })) : null,
    califica: tipo === 'abierta' ? false : (p.califica ?? true),
    puntos: p.puntos ?? 1,
    opciones: p.opciones.map((o) => ({ id: o.id, texto: o.texto, esCorrecta: o.esCorrecta, grupo: o.grupo ?? null, fija: o.fija ?? false })),
  };
}

function configDe(v: EvaluacionVersion): ConfigEvaluacion {
  return {
    preguntasPorIntento: v.preguntasPorIntento,
    notaMinima: v.notaMinima,
    modoNota: v.modoNota,
    maxIntentos: v.maxIntentos,
    ordenFijo: v.ordenFijo,
  };
}

/** Huella de una pregunta para comparar versiones (las copias tienen ids nuevos). */
function huella(p: PreguntaEditable): string {
  const { id: _id, orden: _orden, opciones, ...resto } = p;
  return JSON.stringify({ ...resto, opciones: opciones.map(({ id: _o, ...o }) => o) });
}

const ETIQUETAS_CONFIG: Readonly<Record<keyof ConfigEvaluacion, string>> = {
  preguntasPorIntento: 'Preguntas por intento',
  notaMinima: 'Nota mínima',
  modoNota: 'Se aprueba por',
  maxIntentos: 'Intentos',
  ordenFijo: 'Orden',
};

function valorConfig(clave: keyof ConfigEvaluacion, config: ConfigEvaluacion): string {
  if (clave === 'modoNota') return config.modoNota === 'aciertos' ? 'número de aciertos' : 'puntaje';
  if (clave === 'ordenFijo') return config.ordenFijo ? 'fijo' : 'aleatorio';
  return String(config[clave]);
}

/** Cambios del borrador frente a la publicada (por enunciado) y errores que impiden publicar. */
export function resumirCambios(publicada: EvaluacionVersionAdmin | null, borrador: EvaluacionVersionAdmin): ResumenCambios {
  const antes = new Map((publicada?.preguntas ?? []).map((p) => [p.enunciado, p]));
  const despues = new Map(borrador.preguntas.map((p) => [p.enunciado, p]));
  const configuracion = publicada
    ? (Object.keys(ETIQUETAS_CONFIG) as (keyof ConfigEvaluacion)[]).flatMap((clave) =>
        publicada.config[clave] === borrador.config[clave]
          ? []
          : [`${ETIQUETAS_CONFIG[clave]}: ${valorConfig(clave, publicada.config)} → ${valorConfig(clave, borrador.config)}`],
      )
    : [];
  return {
    version: borrador.version,
    reemplaza: publicada?.version ?? null,
    agregadas: borrador.preguntas.filter((p) => !antes.has(p.enunciado)).map((p) => p.enunciado),
    quitadas: (publicada?.preguntas ?? []).filter((p) => !despues.has(p.enunciado)).map((p) => p.enunciado),
    modificadas: borrador.preguntas.flatMap((p) => {
      const previa = antes.get(p.enunciado);
      return previa && huella(previa) !== huella(p) ? [p.enunciado] : [];
    }),
    configuracion,
    errores: erroresVersion(borrador.config, borrador.preguntas),
  };
}

export function createContenidoService(deps: ContenidoServiceDeps): ContenidoService {
  const { cursos, evaluacion, contenido, auditoria, videos, programas, stream, aleatorio } = deps;

  /** ¿El curso está en el programa publicado de la empresa (de cualquier audiencia)? */
  async function enProgramaPublicado(empresaId: string, cursoId: string): Promise<boolean> {
    const publicados = await Promise.all(AUDIENCIAS.map((a) => programas.findActivoDeEmpresa(empresaId, a)));
    return publicados.some((p) => p !== null && actividadesEnOrden(p).some((a) => 'cursoId' in a && a.cursoId === cursoId));
  }

  /** Estado del video según Stream (si está configurado); los errores de Stream no bloquean la lista. */
  async function sincronizarVideo(v: VideoRegistro): Promise<VideoRegistro> {
    if (!stream || v.estado === 'listo' || v.estado === 'error') return v;
    const d = await stream.detalle(v.streamUid).catch(() => undefined);
    if (d === undefined || d === null) return v;
    if (d.estado === v.estado && d.duracionSeg === v.duracionSeg && d.miniaturaUrl === v.miniaturaUrl) return v;
    return videos.actualizar(v.id, { estado: d.estado, duracionSeg: d.duracionSeg, miniaturaUrl: d.miniaturaUrl });
  }

  async function videosDe(admin: AdminSesionActiva): Promise<VideosContenido> {
    const [lista, modulos] = await Promise.all([videos.listar(admin.empresaId), cursos.listActivosDeEmpresa(admin.empresaId)]);
    const actuales = await Promise.all(lista.map(sincronizarVideo));
    return {
      streamConfigurado: stream !== null,
      videos: actuales.map((v) => aVideoAdmin(v, modulos)),
      // Respaldo: sin un video de Stream listo, el curso usa su `video_url` (puede no ser el video real).
      modulos: modulos.map((c) => ({ cursoId: c.id, titulo: c.titulo, videoId: c.videoId, respaldo: c.streamId === null })),
      editable: admin.rol === 'sst',
    };
  }

  async function videoDe(admin: AdminSesionActiva, videoId: string): Promise<VideoRegistro> {
    const video = await videos.find(videoId, admin.empresaId);
    if (!video) throw erroresContenido.videoNoEncontrado();
    return video;
  }

  const datosVideo = (v: VideoRegistro) =>
    json({ titulo: v.titulo, streamUid: v.streamUid, estado: v.estado, duracionSeg: v.duracionSeg, porcentajeMinimo: v.porcentajeMinimo });

  function exigirEditor(admin: AdminSesionActiva): void {
    if (admin.rol !== 'sst') throw erroresContenido.soloLectura();
  }

  function auditar(admin: AdminSesionActiva, entrada: Omit<EntradaAuditoria, 'adminId' | 'empresaId'>): Promise<void> {
    return auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });
  }

  async function cursoDe(admin: AdminSesionActiva, cursoId: string): Promise<Curso> {
    const curso = await cursos.findActivoDeEmpresa(cursoId, admin.empresaId);
    if (!curso) throw errores.cursoNoEncontrado();
    return curso;
  }

  /** El rol `consulta` ve las preguntas sin las claves (no salen ni en la respuesta ni en el HTML del panel). */
  async function aAdmin(admin: AdminSesionActiva, v: EvaluacionVersion): Promise<EvaluacionVersionAdmin> {
    const preguntas = (await evaluacion.listPreguntasActivas(v.id)).map(aEditable);
    return {
      id: v.id,
      version: v.version,
      estado: v.estado,
      publicadoAt: v.publicadoAt,
      config: configDe(v),
      preguntas: admin.rol === 'sst' ? preguntas : preguntas.map(sinClaves),
    };
  }

  async function detalle(admin: AdminSesionActiva, curso: Curso): Promise<EvaluacionContenido> {
    const versiones = await contenido.listVersionesEvaluacion(curso.id);
    const publicada = versiones.find((v) => v.estado === 'publicado');
    const borrador = versiones.find((v) => v.estado === 'borrador');
    return {
      curso: { id: curso.id, titulo: curso.titulo },
      publicada: publicada ? await aAdmin(admin, publicada) : null,
      borrador: borrador ? await aAdmin(admin, borrador) : null,
      versiones: versiones.map((v) => ({ id: v.id, version: v.version, estado: v.estado, publicadoAt: v.publicadoAt })),
      editable: admin.rol === 'sst',
    };
  }

  /** Borrador del curso para editarlo (409 si no hay: primero se crea). */
  async function borradorDe(admin: AdminSesionActiva, cursoId: string): Promise<{ curso: Curso; borrador: EvaluacionVersion }> {
    exigirEditor(admin);
    const curso = await cursoDe(admin, cursoId);
    const borrador = (await contenido.listVersionesEvaluacion(curso.id)).find((v) => v.estado === 'borrador');
    if (!borrador) throw erroresContenido.sinBorrador();
    return { curso, borrador };
  }

  async function preguntaDelBorrador(borrador: EvaluacionVersion, preguntaId: string): Promise<PreguntaEditable> {
    if ((await contenido.findVersionDePregunta(preguntaId)) !== borrador.id) throw erroresContenido.preguntaNoEncontrada();
    const preguntas = await evaluacion.listPreguntasActivas(borrador.id);
    const i = preguntas.findIndex((p) => p.id === preguntaId);
    const pregunta = preguntas[i];
    if (!pregunta) throw erroresContenido.preguntaNoEncontrada();
    return aEditable(pregunta, i);
  }

  /** Datos de una pregunta para la auditoría (con la clave: el `audit_log` solo lo lee la service role). */
  const sinIds = (p: PreguntaEditable | PreguntaPayload) => ({
    tipo: p.tipo,
    enunciado: p.enunciado,
    puntos: p.puntos,
    califica: p.califica,
    opciones: p.opciones.map((o) => ({ texto: o.texto, esCorrecta: o.esCorrecta, grupo: o.grupo })),
  });

  return {
    async listarEvaluaciones(admin) {
      const lista = await cursos.listActivosDeEmpresa(admin.empresaId);
      const evaluaciones = await Promise.all(
        lista.map(async (curso) => {
          const versiones = await contenido.listVersionesEvaluacion(curso.id);
          const publicada = versiones.find((v) => v.estado === 'publicado');
          const borrador = versiones.find((v) => v.estado === 'borrador');
          return {
            cursoId: curso.id,
            titulo: curso.titulo,
            publicada: publicada
              ? {
                  version: publicada.version,
                  preguntas: (await evaluacion.listPreguntasActivas(publicada.id)).length,
                  publicadoAt: publicada.publicadoAt,
                }
              : null,
            borrador: borrador ? { version: borrador.version } : null,
          };
        }),
      );
      return { evaluaciones, editable: admin.rol === 'sst' };
    },

    async evaluacion(admin, cursoId) {
      return detalle(admin, await cursoDe(admin, cursoId));
    },

    async crearBorrador(admin, cursoId) {
      exigirEditor(admin);
      const curso = await cursoDe(admin, cursoId);
      const antes = (await contenido.listVersionesEvaluacion(curso.id)).find((v) => v.estado === 'borrador');
      const id = await contenido.borradorEvaluacion(curso.id, admin.adminId);
      if (!antes) {
        await auditar(admin, {
          accion: 'contenido_evaluacion_borrador',
          entidad: 'evaluacion',
          entidadId: id,
          detalle: { cursoId: curso.id },
        });
      }
      return detalle(admin, curso);
    },

    async configurar(admin, cursoId, config) {
      const { curso, borrador } = await borradorDe(admin, cursoId);
      if (!(await contenido.actualizarConfigEvaluacion(borrador.id, config))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_evaluacion_config',
        entidad: 'evaluacion',
        entidadId: borrador.id,
        detalle: { antes: json(configDe(borrador)), despues: json(config) },
      });
      return detalle(admin, curso);
    },

    async agregarPregunta(admin, cursoId, pregunta) {
      const { curso, borrador } = await borradorDe(admin, cursoId);
      const actuales = await evaluacion.listPreguntasActivas(borrador.id);
      if (actuales.length >= REGLAS_CONTENIDO.maxPreguntas) throw erroresContenido.demasiadasPreguntas();
      const id = await contenido.crearPregunta(borrador.id, curso.id, pregunta);
      if (id === null) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_pregunta_agregar',
        entidad: 'pregunta',
        entidadId: id,
        detalle: { versionId: borrador.id, antes: null, despues: json(sinIds(pregunta)) },
      });
      return detalle(admin, curso);
    },

    async editarPregunta(admin, cursoId, preguntaId, pregunta) {
      const { curso, borrador } = await borradorDe(admin, cursoId);
      const anterior = await preguntaDelBorrador(borrador, preguntaId);
      if (!(await contenido.reemplazarPregunta(borrador.id, curso.id, preguntaId, pregunta))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_pregunta_editar',
        entidad: 'pregunta',
        entidadId: preguntaId,
        detalle: { versionId: borrador.id, antes: json(sinIds(anterior)), despues: json(sinIds(pregunta)) },
      });
      return detalle(admin, curso);
    },

    async quitarPregunta(admin, cursoId, preguntaId) {
      const { curso, borrador } = await borradorDe(admin, cursoId);
      const anterior = await preguntaDelBorrador(borrador, preguntaId);
      if (!(await contenido.eliminarPregunta(borrador.id, preguntaId))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_pregunta_quitar',
        entidad: 'pregunta',
        entidadId: preguntaId,
        detalle: { versionId: borrador.id, antes: json(sinIds(anterior)), despues: null },
      });
      return detalle(admin, curso);
    },

    async moverPregunta(admin, cursoId, preguntaId, direccion) {
      const { curso, borrador } = await borradorDe(admin, cursoId);
      const ids = (await evaluacion.listPreguntasActivas(borrador.id)).map((p) => p.id);
      const i = ids.indexOf(preguntaId);
      if (i < 0) throw erroresContenido.preguntaNoEncontrada();
      const j = direccion === 'subir' ? i - 1 : i + 1;
      if (j < 0 || j >= ids.length) return detalle(admin, curso);
      const nuevo = [...ids];
      [nuevo[i], nuevo[j]] = [ids[j] ?? '', ids[i] ?? ''];
      if (!(await contenido.ordenarPreguntas(borrador.id, nuevo))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_pregunta_mover',
        entidad: 'pregunta',
        entidadId: preguntaId,
        detalle: { versionId: borrador.id, antes: i + 1, despues: j + 1 },
      });
      return detalle(admin, curso);
    },

    async vistaPrevia(admin, cursoId) {
      // También la usa el rol consulta: muestra el borrador (o la publicada) como lo vería el trabajador.
      const curso = await cursoDe(admin, cursoId);
      const versiones = await contenido.listVersionesEvaluacion(curso.id);
      const version = versiones.find((v) => v.estado === 'borrador') ?? versiones.find((v) => v.estado === 'publicado');
      if (!version) throw errores.evaluacionNoDisponible();
      const preguntas = await evaluacion.listPreguntasActivas(version.id);
      return {
        preguntas: preguntas.map((p) => aPreguntaPublica(p, aleatorio)),
        preguntasPorIntento: version.preguntasPorIntento,
        ordenFijo: version.ordenFijo,
      };
    },

    async resumen(admin, cursoId) {
      const { curso } = await borradorDe(admin, cursoId);
      const actual = await detalle(admin, curso);
      if (!actual.borrador) throw erroresContenido.sinBorrador();
      return resumirCambios(actual.publicada, actual.borrador);
    },

    async publicar(admin, cursoId) {
      const { curso } = await borradorDe(admin, cursoId);
      const actual = await detalle(admin, curso);
      if (!actual.borrador) throw erroresContenido.sinBorrador();
      const cambios = resumirCambios(actual.publicada, actual.borrador);
      if (cambios.errores.length > 0) throw erroresContenido.noPublicable(cambios.errores[0] ?? '');
      if (!(await contenido.publicarEvaluacion(actual.borrador.id, admin.adminId))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_evaluacion_publicar',
        entidad: 'evaluacion',
        entidadId: actual.borrador.id,
        detalle: {
          cursoId: curso.id,
          version: actual.borrador.version,
          reemplaza: actual.publicada?.version ?? null,
          antes: json({ config: actual.publicada?.config ?? null, preguntas: actual.publicada?.preguntas.length ?? 0 }),
          despues: json({ config: actual.borrador.config, preguntas: actual.borrador.preguntas.length }),
          cambios: json({ agregadas: cambios.agregadas, quitadas: cambios.quitadas, modificadas: cambios.modificadas, configuracion: cambios.configuracion }),
        },
      });
      return detalle(admin, curso);
    },

    listarVideos(admin) {
      return videosDe(admin);
    },

    async crearSubida(admin, titulo) {
      exigirEditor(admin);
      if (!stream) throw erroresContenido.streamNoConfigurado();
      const { uploadUrl, uid } = await stream.crearSubida({ maxDuracionSeg: REGLAS_VIDEO.maxDuracionSeg, nombre: titulo });
      const creado = await videos.crear({
        empresaId: admin.empresaId,
        titulo,
        streamUid: uid,
        estado: 'subiendo',
        duracionSeg: null,
        miniaturaUrl: null,
        porcentajeMinimo: REGLAS_VIDEO.porcentajeMinimo.defecto,
        origen: 'subida',
        creadoPor: admin.adminId,
      });
      if (creado === 'duplicado') throw erroresContenido.videoDuplicado();
      await auditar(admin, { accion: 'contenido_video_subida', entidad: 'video', entidadId: creado.id, detalle: { antes: null, despues: datosVideo(creado) } });
      // La URL de subida es de un solo uso: no va a la auditoría.
      return { uploadUrl, video: aVideoAdmin(creado, []) };
    },

    async registrarManual(admin, payload) {
      exigirEditor(admin);
      let estado: VideoRegistro['estado'] = 'listo';
      let duracionSeg = payload.duracionSeg;
      let miniaturaUrl: string | null = null;
      if (stream) {
        const d = await stream.detalle(payload.streamUid);
        if (!d) throw erroresContenido.videoNoEnStream();
        estado = d.estado;
        duracionSeg = d.duracionSeg ?? payload.duracionSeg;
        miniaturaUrl = d.miniaturaUrl;
      } else if (duracionSeg === null) {
        throw erroresContenido.duracionRequerida();
      }
      const creado = await videos.crear({
        empresaId: admin.empresaId,
        titulo: payload.titulo,
        streamUid: payload.streamUid,
        estado: estado === 'listo' && duracionSeg === null ? 'procesando' : estado,
        duracionSeg,
        miniaturaUrl,
        porcentajeMinimo: payload.porcentajeMinimo,
        origen: 'manual',
        creadoPor: admin.adminId,
      });
      if (creado === 'duplicado') throw erroresContenido.videoDuplicado();
      await auditar(admin, { accion: 'contenido_video_manual', entidad: 'video', entidadId: creado.id, detalle: { antes: null, despues: datosVideo(creado) } });
      return videosDe(admin);
    },

    async editarVideo(admin, videoId, cambios) {
      exigirEditor(admin);
      const antes = await videoDe(admin, videoId);
      const despues = await videos.actualizar(antes.id, {
        ...(cambios.titulo !== undefined ? { titulo: cambios.titulo } : {}),
        ...(cambios.porcentajeMinimo !== undefined ? { porcentajeMinimo: cambios.porcentajeMinimo } : {}),
      });
      await auditar(admin, { accion: 'contenido_video_editar', entidad: 'video', entidadId: antes.id, detalle: { antes: datosVideo(antes), despues: datosVideo(despues) } });
      return videosDe(admin);
    },

    async refrescarVideo(admin, videoId) {
      exigirEditor(admin);
      if (!stream) throw erroresContenido.streamNoConfigurado();
      const video = await videoDe(admin, videoId);
      const d = await stream.detalle(video.streamUid);
      if (!d) throw erroresContenido.videoNoEnStream();
      // Un video listo (con duración) no se degrada: si Stream lo reprocesa, los módulos que lo usan no caen al
      // video de respaldo. Solo se actualiza la miniatura.
      const degradaria = video.estado === 'listo' && video.duracionSeg !== null && (d.estado !== 'listo' || d.duracionSeg === null);
      const despues = await videos.actualizar(
        video.id,
        degradaria ? { miniaturaUrl: d.miniaturaUrl } : { estado: d.estado, duracionSeg: d.duracionSeg, miniaturaUrl: d.miniaturaUrl },
      );
      // El estado y la duración cambian el % visto de quienes lo ven: queda el antes y el después.
      if (despues.estado !== video.estado || despues.duracionSeg !== video.duracionSeg) {
        await auditar(admin, { accion: 'contenido_video_refrescar', entidad: 'video', entidadId: video.id, detalle: { antes: datosVideo(video), despues: datosVideo(despues) } });
      }
      return videosDe(admin);
    },

    async asignarVideo(admin, cursoId, videoId) {
      exigirEditor(admin);
      const curso = await cursoDe(admin, cursoId);
      if (videoId !== null) {
        const video = await videoDe(admin, videoId);
        if (video.estado !== 'listo' || video.duracionSeg === null) throw erroresContenido.videoNoListo();
      } else if (curso.videoId !== null && (await enProgramaPublicado(admin.empresaId, curso.id))) {
        // Quitarlo haría que el módulo publicado caiga al video de respaldo del curso (p. ej. de 52 s).
        throw erroresContenido.videoEnProgramaPublicado();
      }
      await videos.asignarACurso(curso.id, videoId);
      await auditar(admin, {
        accion: 'contenido_video_asignar',
        entidad: 'curso',
        entidadId: curso.id,
        detalle: { antes: curso.videoId, despues: videoId },
      });
      return videosDe(admin);
    },

    async descartar(admin, cursoId) {
      const { curso, borrador } = await borradorDe(admin, cursoId);
      if (!(await contenido.descartarEvaluacion(borrador.id))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_evaluacion_descartar',
        entidad: 'evaluacion',
        entidadId: borrador.id,
        detalle: { cursoId: curso.id, version: borrador.version },
      });
      return detalle(admin, curso);
    },
  };
}
