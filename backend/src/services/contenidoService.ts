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
  type VistaPreviaEvaluacion,
} from '@volador/shared';
import { AppError, errores } from '../lib/errors.ts';
import type {
  AdminSesionActiva,
  AuditoriaRepository,
  ContenidoRepository,
  Curso,
  CursosRepository,
  EntradaAuditoria,
  EvaluacionRepository,
  EvaluacionVersion,
  PreguntaConOpciones,
} from '../repositories/types.ts';
import { aPreguntaPublica } from './evaluacionService.ts';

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
}

/** Máximo de caracteres del antes/después en `audit_log` (la auditoría no guarda evaluaciones enteras). */
const MAX_DETALLE = 4000;

function json(valor: unknown): string {
  const texto = JSON.stringify(valor);
  return texto.length > MAX_DETALLE ? `${texto.slice(0, MAX_DETALLE)}…` : texto;
}

export const erroresContenido = {
  soloLectura: () => new AppError(403, 'solo_lectura', 'Tu rol es de consulta: solo el responsable SST puede editar el contenido.'),
  sinBorrador: () => new AppError(409, 'sin_borrador', 'No hay un borrador en edición. Crea uno para hacer cambios.'),
  noPublicable: (detalle: string) => new AppError(409, 'borrador_invalido', `El borrador no se puede publicar: ${detalle}`),
  preguntaNoEncontrada: () => new AppError(404, 'pregunta_no_encontrada', 'Esta pregunta no está en el borrador.'),
  versionCambio: () =>
    new AppError(409, 'version_cambio', 'Otro responsable publicó o descartó este borrador. Recarga la página.'),
};

/** Pregunta del repositorio → forma del editor (con la clave). */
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
  const { cursos, evaluacion, contenido, auditoria, aleatorio } = deps;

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

  async function aAdmin(v: EvaluacionVersion): Promise<EvaluacionVersionAdmin> {
    const preguntas = await evaluacion.listPreguntasActivas(v.id);
    return {
      id: v.id,
      version: v.version,
      estado: v.estado,
      publicadoAt: v.publicadoAt,
      config: configDe(v),
      preguntas: preguntas.map(aEditable),
    };
  }

  async function detalle(admin: AdminSesionActiva, curso: Curso): Promise<EvaluacionContenido> {
    const versiones = await contenido.listVersionesEvaluacion(curso.id);
    const publicada = versiones.find((v) => v.estado === 'publicado');
    const borrador = versiones.find((v) => v.estado === 'borrador');
    return {
      curso: { id: curso.id, titulo: curso.titulo },
      publicada: publicada ? await aAdmin(publicada) : null,
      borrador: borrador ? await aAdmin(borrador) : null,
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
      const id = await contenido.crearPregunta(borrador.id, curso.id, pregunta);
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
      await contenido.reemplazarPregunta(preguntaId, pregunta);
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
      await contenido.eliminarPregunta(preguntaId);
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
      await contenido.ordenarPreguntas(borrador.id, nuevo);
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
