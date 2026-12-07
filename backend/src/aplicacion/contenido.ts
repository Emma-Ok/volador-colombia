import type {
  ConfigEvaluacion,
  Direccion,
  EvaluacionContenido,
  EvaluacionesContenido,
  EvaluacionVersionAdmin,
  PreguntaEditable,
  PreguntaPayload,
  ResumenCambios,
  SubidaVideo,
  VideoCambios,
  VideoManualPayload,
  VideosContenido,
  VistaPreviaEvaluacion,
} from '@volador/shared';
import { AUDIENCIAS, REGLAS_CONTENIDO } from '@volador/shared/reglas';
import type { StreamCliente } from '../puertos/stream.ts';
import { errores } from '../lib/errors.ts';
import type { AdminSesionActiva, AuditoriaRepository, EntradaAuditoria } from '../puertos/admin.ts';
import type { ContenidoRepository, VideoRegistro, VideosRepository } from '../puertos/contenido.ts';
import type { ProgramasRepository } from '../puertos/programa.ts';
import type { EvaluacionRepository, EvaluacionVersion } from '../puertos/evaluacion.ts';
import type { Curso, CursosRepository } from '../puertos/cursos.ts';
import { aPreguntaPublica } from '../dominio/evaluacion.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';
import { sinClaves, aEditable, configDe, resumirCambios } from '../dominio/contenido.ts';
import { erroresContenido, exigirEditor, json } from './contenidoComun.ts';
import { aVideoAdmin, asignarVideo, crearSubida, editarVideo, listarVideos, refrescarVideo, registrarManual } from './contenidoVideos.ts';

export { erroresContenido, json } from './contenidoComun.ts';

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

/** Datos de una pregunta para la auditoría (con la clave: el `audit_log` solo lo lee la service role). */
const sinIds = (p: PreguntaEditable | PreguntaPayload) => ({
  tipo: p.tipo,
  enunciado: p.enunciado,
  puntos: p.puntos,
  califica: p.califica,
  opciones: p.opciones.map((o) => ({ texto: o.texto, esCorrecta: o.esCorrecta, grupo: o.grupo })),
});

/** Dependencias y ayudantes compartidos por los casos de uso de ContenidoService. */
function contextoContenido(deps: ContenidoServiceDeps) {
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


  return { deps, cursos, evaluacion, contenido, auditoria, videos, programas, stream, aleatorio, enProgramaPublicado, sincronizarVideo, videosDe, videoDe, auditar, cursoDe, aAdmin, detalle, borradorDe, preguntaDelBorrador };
}

export type ContextoContenido = ReturnType<typeof contextoContenido>;

async function listarEvaluaciones(ctx: ContextoContenido, ...[admin]: Parameters<ContenidoService['listarEvaluaciones']>): ReturnType<ContenidoService['listarEvaluaciones']> {
  const { cursos, evaluacion, contenido } = ctx;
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
}

async function evaluacion(ctx: ContextoContenido, ...[admin, cursoId]: Parameters<ContenidoService['evaluacion']>): ReturnType<ContenidoService['evaluacion']> {
  const { cursoDe, detalle } = ctx;
  return detalle(admin, await cursoDe(admin, cursoId));
}

async function crearBorrador(ctx: ContextoContenido, ...[admin, cursoId]: Parameters<ContenidoService['crearBorrador']>): ReturnType<ContenidoService['crearBorrador']> {
  const { contenido, auditar, cursoDe, detalle } = ctx;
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
}

async function configurar(ctx: ContextoContenido, ...[admin, cursoId, config]: Parameters<ContenidoService['configurar']>): ReturnType<ContenidoService['configurar']> {
  const { contenido, auditar, detalle, borradorDe } = ctx;
  const { curso, borrador } = await borradorDe(admin, cursoId);
  if (!(await contenido.actualizarConfigEvaluacion(borrador.id, config))) throw erroresContenido.versionCambio();
  await auditar(admin, {
    accion: 'contenido_evaluacion_config',
    entidad: 'evaluacion',
    entidadId: borrador.id,
    detalle: { antes: json(configDe(borrador)), despues: json(config) },
  });
  return detalle(admin, curso);
}

async function agregarPregunta(ctx: ContextoContenido, ...[admin, cursoId, pregunta]: Parameters<ContenidoService['agregarPregunta']>): ReturnType<ContenidoService['agregarPregunta']> {
  const { evaluacion, contenido, auditar, detalle, borradorDe } = ctx;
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
}

async function editarPregunta(ctx: ContextoContenido, ...[admin, cursoId, preguntaId, pregunta]: Parameters<ContenidoService['editarPregunta']>): ReturnType<ContenidoService['editarPregunta']> {
  const { contenido, auditar, detalle, borradorDe, preguntaDelBorrador } = ctx;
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
}

async function quitarPregunta(ctx: ContextoContenido, ...[admin, cursoId, preguntaId]: Parameters<ContenidoService['quitarPregunta']>): ReturnType<ContenidoService['quitarPregunta']> {
  const { contenido, auditar, detalle, borradorDe, preguntaDelBorrador } = ctx;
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
}

async function moverPregunta(ctx: ContextoContenido, ...[admin, cursoId, preguntaId, direccion]: Parameters<ContenidoService['moverPregunta']>): ReturnType<ContenidoService['moverPregunta']> {
  const { evaluacion, contenido, auditar, detalle, borradorDe } = ctx;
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
}

async function vistaPrevia(ctx: ContextoContenido, ...[admin, cursoId]: Parameters<ContenidoService['vistaPrevia']>): ReturnType<ContenidoService['vistaPrevia']> {
  const { evaluacion, contenido, aleatorio, cursoDe } = ctx;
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
}

async function resumen(ctx: ContextoContenido, ...[admin, cursoId]: Parameters<ContenidoService['resumen']>): ReturnType<ContenidoService['resumen']> {
  const { detalle, borradorDe } = ctx;
  const { curso } = await borradorDe(admin, cursoId);
  const actual = await detalle(admin, curso);
  if (!actual.borrador) throw erroresContenido.sinBorrador();
  return resumirCambios(actual.publicada, actual.borrador);
}

async function publicar(ctx: ContextoContenido, ...[admin, cursoId]: Parameters<ContenidoService['publicar']>): ReturnType<ContenidoService['publicar']> {
  const { contenido, auditar, detalle, borradorDe } = ctx;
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
}

async function descartar(ctx: ContextoContenido, ...[admin, cursoId]: Parameters<ContenidoService['descartar']>): ReturnType<ContenidoService['descartar']> {
  const { contenido, auditar, detalle, borradorDe } = ctx;
  const { curso, borrador } = await borradorDe(admin, cursoId);
  if (!(await contenido.descartarEvaluacion(borrador.id))) throw erroresContenido.versionCambio();
  await auditar(admin, {
    accion: 'contenido_evaluacion_descartar',
    entidad: 'evaluacion',
    entidadId: borrador.id,
    detalle: { cursoId: curso.id, version: borrador.version },
  });
  return detalle(admin, curso);
}

export function createContenidoService(deps: ContenidoServiceDeps): ContenidoService {
  const ctx = contextoContenido(deps);
  return {
    listarEvaluaciones: (...args) => listarEvaluaciones(ctx, ...args),
    evaluacion: (...args) => evaluacion(ctx, ...args),
    crearBorrador: (...args) => crearBorrador(ctx, ...args),
    configurar: (...args) => configurar(ctx, ...args),
    agregarPregunta: (...args) => agregarPregunta(ctx, ...args),
    editarPregunta: (...args) => editarPregunta(ctx, ...args),
    quitarPregunta: (...args) => quitarPregunta(ctx, ...args),
    moverPregunta: (...args) => moverPregunta(ctx, ...args),
    vistaPrevia: (...args) => vistaPrevia(ctx, ...args),
    resumen: (...args) => resumen(ctx, ...args),
    publicar: (...args) => publicar(ctx, ...args),
    listarVideos: (...args) => listarVideos(ctx, ...args),
    crearSubida: (...args) => crearSubida(ctx, ...args),
    registrarManual: (...args) => registrarManual(ctx, ...args),
    editarVideo: (...args) => editarVideo(ctx, ...args),
    refrescarVideo: (...args) => refrescarVideo(ctx, ...args),
    asignarVideo: (...args) => asignarVideo(ctx, ...args),
    descartar: (...args) => descartar(ctx, ...args),
  };
}
