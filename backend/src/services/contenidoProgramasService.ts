import {
  ACTIVIDADES_DOCUMENTO,
  AUDIENCIAS,
  type Actividad,
  type ActividadCambios,
  type ActividadDocumentoRequisito,
  type AgregarActividadPayload,
  type Audiencia,
  type AyudasFormatoPayload,
  type CursoOpcion,
  type FormatoAyudas,
  type FormatoCatalogo,
  type ProgramaContenido,
  type ProgramaFila,
  type ProgramasContenido,
  type ProgramaVersionAdmin,
  type ResumenCambios,
} from '@volador/shared';
import { errores } from '../lib/errors.ts';
import type {
  ActividadCatalogo,
  AdminSesionActiva,
  AuditoriaRepository,
  ContenidoRepository,
  EntradaAuditoria,
  FormatoDefinicion,
  FormatosRepository,
  VideosRepository,
} from '../puertos/index.ts';
import type { ProgramaEmpresa, ProgramasRepository } from '../puertos/programa.ts';
import type { EvaluacionRepository } from '../puertos/evaluacion.ts';
import type { CursosRepository } from '../puertos/cursos.ts';
import { erroresContenido, json } from './contenidoService.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';

/**
 * Editor de programas del gestor de contenido (`/admin/contenido/programas`, 0019). Se edita SIEMPRE el borrador
 * (copia de la publicada, 0017): orden, obligatoria, textos, el curso y los pasos de cada módulo, los requisitos de
 * documentos (contratistas) y los formatos existentes que se activan o desactivan. Publicar archiva la versión
 * anterior; quien ya empezó termina con la suya (inscripción, 0016). Los textos de ayuda de los formatos digitales se
 * guardan en el formato (no están versionados: no cambian datos ya enviados). Rol `consulta`: solo lectura.
 */
export interface ContenidoProgramasService {
  listar(admin: AdminSesionActiva): Promise<ProgramasContenido>;
  detalle(admin: AdminSesionActiva, audiencia: Audiencia): Promise<ProgramaContenido>;
  crearBorrador(admin: AdminSesionActiva, audiencia: Audiencia): Promise<ProgramaContenido>;
  editarActividad(admin: AdminSesionActiva, audiencia: Audiencia, actividadId: string, cambios: ActividadCambios): Promise<ProgramaContenido>;
  moverActividad(admin: AdminSesionActiva, audiencia: Audiencia, actividadId: string, direccion: 'subir' | 'bajar'): Promise<ProgramaContenido>;
  agregarActividad(admin: AdminSesionActiva, audiencia: Audiencia, payload: AgregarActividadPayload): Promise<ProgramaContenido>;
  quitarActividad(admin: AdminSesionActiva, audiencia: Audiencia, actividadId: string): Promise<ProgramaContenido>;
  resumen(admin: AdminSesionActiva, audiencia: Audiencia): Promise<ResumenCambios>;
  publicar(admin: AdminSesionActiva, audiencia: Audiencia): Promise<ProgramaContenido>;
  descartar(admin: AdminSesionActiva, audiencia: Audiencia): Promise<ProgramaContenido>;
  editarAyudas(admin: AdminSesionActiva, formatoId: string, payload: AyudasFormatoPayload): Promise<FormatoAyudas>;
}

export interface ContenidoProgramasDeps {
  readonly programas: Pick<ProgramasRepository, 'findPorId'>;
  readonly contenido: ContenidoRepository;
  readonly cursos: CursosRepository;
  readonly evaluacion: Pick<EvaluacionRepository, 'findVersionPublicada'>;
  readonly videos: Pick<VideosRepository, 'listar'>;
  readonly formatos: Pick<FormatosRepository, 'findFormato'>;
  readonly auditoria: AuditoriaRepository;
}

/** Título de un requisito al activarlo (el admin puede cambiarlo después). */
export const TITULOS_REQUISITO: Readonly<Record<ActividadDocumentoRequisito, string>> = {
  cedula: 'Cédula',
  seguridad_social: 'Seguridad social / ARL',
  entrega_epp: 'Entrega de EPP',
  induccion_empresa: 'Inducción de tu empresa',
  vacunas: 'Esquema de vacunación',
};

/**
 * Identidad de un formato entre programas: su archivo y, si es digital, el formato. Una versión antigua puede tener
 * el mismo archivo sin `formato_id` (era de descarga): coincide por cualquiera de los dos.
 */
function llavesFormato(formatoId: string | null, archivo: unknown): string[] {
  return [...(typeof archivo === 'string' ? [`archivo:${archivo}`] : []), ...(formatoId ? [`formato:${formatoId}`] : [])];
}

function aVersionAdmin(p: ProgramaEmpresa): ProgramaVersionAdmin {
  return { id: p.id, version: p.version, estado: p.estado, publicadoAt: p.publicadoAt, nombre: p.nombre, secciones: p.secciones };
}

/** Lo editable de una actividad, para comparar versiones y auditar. */
function huellaActividad(a: Actividad): Record<string, unknown> {
  return {
    titulo: a.titulo,
    descripcion: a.descripcion,
    obligatoria: a.obligatoria,
    ...(a.tipo === 'modulo' ? { cursoId: a.cursoId, config: a.config } : {}),
    ...(a.tipo === 'documento' ? { config: a.config } : {}),
  };
}

function describirCambio(antes: Actividad, despues: Actividad): string | null {
  const partes: string[] = [];
  if (antes.titulo !== despues.titulo) partes.push(`título «${antes.titulo}» → «${despues.titulo}»`);
  if (antes.descripcion !== despues.descripcion) partes.push('descripción');
  if (antes.obligatoria !== despues.obligatoria) partes.push(despues.obligatoria ? 'ahora obligatoria' : 'ahora opcional');
  if (antes.tipo === 'modulo' && despues.tipo === 'modulo') {
    if (antes.cursoId !== despues.cursoId) partes.push('otro curso (video y evaluación)');
    if (antes.config.evaluacion !== despues.config.evaluacion) partes.push(despues.config.evaluacion ? 'con evaluación' : 'sin evaluación');
    if (antes.config.peligros !== despues.config.peligros) partes.push(despues.config.peligros ? 'con peligros' : 'sin peligros');
  }
  if (antes.tipo === 'documento' && despues.tipo === 'documento') {
    const a = antes.config;
    const d = despues.config;
    if (a.vigenciaDias !== d.vigenciaDias) partes.push(d.vigenciaDias === null ? 'sin vigencia' : `vigencia ${d.vigenciaDias} días`);
    if (a.permiteNoPosee !== d.permiteNoPosee) partes.push(d.permiteNoPosee ? 'permite "No poseo"' : 'sin "No poseo"');
    if (JSON.stringify(a.dosis) !== JSON.stringify(d.dosis)) partes.push('vacunas / dosis');
  }
  return partes.length > 0 ? `${despues.titulo}: ${partes.join(', ')}` : null;
}

/** Diferencias del borrador frente a la publicada, por la clave estable de cada actividad. */
export function resumirPrograma(publicada: ProgramaEmpresa | null, borrador: ProgramaEmpresa, errores: readonly string[]): ResumenCambios {
  const porClave = (p: ProgramaEmpresa | null) =>
    new Map((p ? actividadesEnOrden(p) : []).map((a) => [p?.claves[a.id] ?? a.id, a] as const));
  const antes = porClave(publicada);
  const despues = porClave(borrador);
  const modificadas: string[] = [];
  for (const [clave, d] of despues) {
    const a = antes.get(clave);
    const cambio = a ? describirCambio(a, d) : null;
    if (cambio) modificadas.push(cambio);
  }
  const orden = (p: ProgramaEmpresa | null, seccion: string) =>
    (p?.secciones.find((s) => s.nombre === seccion)?.actividades ?? [])
      .map((a) => p?.claves[a.id])
      .filter((c) => c !== undefined && antes.has(c) && despues.has(c))
      .join('|');
  const configuracion = borrador.secciones
    .filter((s) => publicada !== null && orden(publicada, s.nombre) !== orden(borrador, s.nombre))
    .map((s) => `Nuevo orden en «${s.nombre}»`);
  return {
    version: borrador.version,
    reemplaza: publicada?.version ?? null,
    agregadas: [...despues].filter(([c]) => !antes.has(c)).map(([, a]) => a.titulo),
    quitadas: [...antes].filter(([c]) => !despues.has(c)).map(([, a]) => a.titulo),
    modificadas,
    configuracion,
    errores: [...errores],
  };
}

function camposConAyuda(def: FormatoDefinicion): FormatoAyudas {
  return {
    formatoId: def.id,
    codigo: def.codigo,
    titulo: def.titulo,
    campos: def.esquema.secciones.flatMap((s) =>
      s.campos
        .filter((c) => c.tipo !== 'texto_legal' && c.tipo !== 'calculado')
        .map((c) => ({ campoId: c.id, seccion: s.titulo, etiqueta: c.etiqueta, ayuda: c.ayuda ?? null })),
    ),
  };
}

export function createContenidoProgramasService(deps: ContenidoProgramasDeps): ContenidoProgramasService {
  const { programas, contenido, cursos, evaluacion, videos, formatos, auditoria } = deps;

  function exigirEditor(admin: AdminSesionActiva): void {
    if (admin.rol !== 'sst') throw erroresContenido.soloLectura();
  }

  function auditar(admin: AdminSesionActiva, entrada: Omit<EntradaAuditoria, 'adminId' | 'empresaId'>): Promise<void> {
    return auditoria.registrar({ adminId: admin.adminId, empresaId: admin.empresaId, ...entrada });
  }

  async function versiones(empresaId: string, audiencia: Audiencia) {
    const lista = await contenido.listVersionesPrograma(empresaId, audiencia);
    const idPublicada = lista.find((v) => v.estado === 'publicado')?.id;
    const idBorrador = lista.find((v) => v.estado === 'borrador')?.id;
    const [publicada, borrador] = await Promise.all([
      idPublicada ? programas.findPorId(idPublicada) : null,
      idBorrador ? programas.findPorId(idBorrador) : null,
    ]);
    return { lista, publicada, borrador };
  }

  async function borradorDe(admin: AdminSesionActiva, audiencia: Audiencia) {
    const v = await versiones(admin.empresaId, audiencia);
    if (!v.borrador || v.borrador.empresaId !== admin.empresaId) throw erroresContenido.sinBorrador();
    return { ...v, borrador: v.borrador };
  }

  function actividadDe(programa: ProgramaEmpresa, actividadId: string): Actividad {
    const actividad = actividadesEnOrden(programa).find((a) => a.id === actividadId);
    if (!actividad) throw erroresContenido.actividadNoEncontrada();
    return actividad;
  }

  async function opcionesDeCursos(empresaId: string): Promise<CursoOpcion[]> {
    const [lista, registrados] = await Promise.all([cursos.listActivosDeEmpresa(empresaId), videos.listar(empresaId)]);
    const tituloVideo = new Map(registrados.map((v) => [v.id, v.titulo]));
    return Promise.all(
      lista.map(async (c) => ({
        id: c.id,
        titulo: c.titulo,
        videoListo: c.duracionSeg !== null && (c.videoUrl !== null || c.streamId !== null),
        videoTitulo: c.videoId ? (tituloVideo.get(c.videoId) ?? null) : null,
        videoRespaldo: c.streamId === null,
        evaluacionVersion: (await evaluacion.findVersionPublicada(c.id))?.version ?? null,
      })),
    );
  }

  /** Lo que impide publicar: sin actividades obligatorias, módulos sin video o con evaluación sin publicar. */
  function erroresDe(borrador: ProgramaEmpresa, opciones: readonly CursoOpcion[]): string[] {
    const actividades = actividadesEnOrden(borrador);
    const lista: string[] = [];
    if (!actividades.some((a) => a.obligatoria)) lista.push('el programa necesita al menos una actividad obligatoria.');
    for (const a of actividades) {
      if (a.tipo !== 'modulo') continue;
      const curso = opciones.find((c) => c.id === a.cursoId);
      if (!curso?.videoListo) lista.push(`el módulo «${a.titulo}» no tiene un video listo.`);
      if (a.config.evaluacion && curso?.evaluacionVersion === null) lista.push(`el módulo «${a.titulo}» no tiene evaluación publicada.`);
    }
    return lista;
  }

  async function detalleDe(admin: AdminSesionActiva, audiencia: Audiencia): Promise<ProgramaContenido> {
    const { lista, publicada, borrador } = await versiones(admin.empresaId, audiencia);
    if (lista.length === 0) throw errores.programaNoEncontrado();
    const base = borrador ?? publicada;
    const actuales = base ? actividadesEnOrden(base) : [];
    const [catalogo, cursosOpciones] = await Promise.all([contenido.catalogoActividades(admin.empresaId), opcionesDeCursos(admin.empresaId)]);

    const presentes = new Set(actuales.flatMap((a) => (a.tipo === 'formato' ? llavesFormato(a.formatoId, a.config.archivoUrl) : [])));
    const disponibles = new Map<string, ActividadCatalogo>();
    for (const c of catalogo) {
      if (c.tipo !== 'formato') continue;
      const llaves = llavesFormato(c.formatoId, c.config['archivo_url']);
      const llave = llaves[0];
      if (!llave || llaves.some((l) => presentes.has(l))) continue;
      const actual = disponibles.get(llave);
      // Preferir la de esta audiencia (conserva su clave), la digital y la versión más reciente.
      const puntaje = (x: ActividadCatalogo) => [Number(x.audiencia === audiencia), Number(x.formatoId !== null), x.programaVersion];
      const [a1 = 0, a2 = 0, a3 = 0] = puntaje(c);
      const [b1 = 0, b2 = 0, b3 = 0] = actual ? puntaje(actual) : [-1, -1, -Infinity];
      if (a1 > b1 || (a1 === b1 && (a2 > b2 || (a2 === b2 && a3 > b3)))) disponibles.set(llave, c);
    }
    const requisitosActuales = new Set(actuales.flatMap((a) => (a.tipo === 'documento' ? [a.config.requisito] : [])));

    const digitales = [...new Set(actuales.flatMap((a) => (a.tipo === 'formato' && a.formatoId ? [a.formatoId] : [])))];
    const definiciones = await Promise.all(digitales.map((id) => formatos.findFormato(id, admin.empresaId)));

    return {
      audiencia,
      publicada: publicada ? aVersionAdmin(publicada) : null,
      borrador: borrador ? aVersionAdmin(borrador) : null,
      versiones: lista.map((v) => ({ id: v.id, version: v.version, estado: v.estado, publicadoAt: v.publicadoAt })),
      formatosDisponibles: [...disponibles.values()]
        .map((c): FormatoCatalogo => ({ origenId: c.id, titulo: c.titulo, codigo: c.codigo, digital: c.formatoId !== null }))
        .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es')),
      requisitosDisponibles:
        audiencia === 'contratista'
          ? ACTIVIDADES_DOCUMENTO.filter((r) => !requisitosActuales.has(r)).map((r) => ({ requisito: r, titulo: TITULOS_REQUISITO[r] }))
          : [],
      cursos: cursosOpciones,
      formatos: definiciones.flatMap((d) => (d ? [camposConAyuda(d)] : [])),
      editable: admin.rol === 'sst',
    };
  }

  function aplicarCambios(actividad: Actividad, cambios: ActividadCambios, cursoIds: ReadonlySet<string>) {
    if (cambios.modulo && actividad.tipo !== 'modulo') throw erroresContenido.cambiosNoAplican('Solo un módulo tiene curso y pasos.');
    if (cambios.documento && actividad.tipo !== 'documento') {
      throw erroresContenido.cambiosNoAplican('Solo un requisito de documentos tiene vigencia y "No poseo".');
    }
    const comunes = { titulo: cambios.titulo, descripcion: cambios.descripcion, obligatoria: cambios.obligatoria };
    if (actividad.tipo === 'modulo' && cambios.modulo) {
      if (!cursoIds.has(cambios.modulo.cursoId)) throw errores.cursoNoEncontrado();
      return {
        ...comunes,
        cursoId: cambios.modulo.cursoId,
        config: { evaluacion: cambios.modulo.evaluacion, peligros: cambios.modulo.peligros },
      };
    }
    if (actividad.tipo === 'documento' && cambios.documento) {
      const vacunas = actividad.config.requisito === 'vacunas';
      if (!vacunas && cambios.documento.dosis !== null) throw erroresContenido.cambiosNoAplican('Solo el esquema de vacunación lleva dosis.');
      if (vacunas && cambios.documento.vigenciaDias !== null) {
        throw erroresContenido.cambiosNoAplican('El esquema de vacunación no vence: cada dosis lleva su fecha.');
      }
      return {
        ...comunes,
        config: {
          requisito: actividad.config.requisito,
          vigencia_dias: cambios.documento.vigenciaDias,
          permite_no_posee: cambios.documento.permiteNoPosee,
          dosis: cambios.documento.dosis,
        },
      };
    }
    return comunes;
  }

  return {
    async listar(admin) {
      const filas = await Promise.all(
        AUDIENCIAS.map(async (audiencia): Promise<ProgramaFila | null> => {
          const { lista, publicada, borrador } = await versiones(admin.empresaId, audiencia);
          if (lista.length === 0) return null;
          return {
            audiencia,
            nombre: (borrador ?? publicada)?.nombre ?? lista[0]?.nombre ?? '',
            publicada: publicada
              ? { version: publicada.version, actividades: actividadesEnOrden(publicada).length, publicadoAt: publicada.publicadoAt }
              : null,
            borrador: borrador ? { version: borrador.version } : null,
          };
        }),
      );
      return { programas: filas.filter((f) => f !== null), editable: admin.rol === 'sst' };
    },

    detalle: detalleDe,

    async crearBorrador(admin, audiencia) {
      exigirEditor(admin);
      const { lista } = await versiones(admin.empresaId, audiencia);
      if (lista.length === 0) throw errores.programaNoEncontrado();
      const id = await contenido.borradorPrograma(admin.empresaId, audiencia, admin.adminId);
      await auditar(admin, { accion: 'contenido_programa_borrador', entidad: 'programa', entidadId: id, detalle: { audiencia } });
      return detalleDe(admin, audiencia);
    },

    async editarActividad(admin, audiencia, actividadId, cambios) {
      exigirEditor(admin);
      const { borrador } = await borradorDe(admin, audiencia);
      const actividad = actividadDe(borrador, actividadId);
      const cursoIds = new Set((await cursos.listActivosDeEmpresa(admin.empresaId)).map((c) => c.id));
      const edicion = aplicarCambios(actividad, cambios, cursoIds);
      if (!(await contenido.editarActividad(actividad.id, edicion))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_programa_actividad_editar',
        entidad: 'actividad',
        entidadId: actividad.id,
        detalle: { programa: borrador.id, antes: json(huellaActividad(actividad)), despues: json(cambios) },
      });
      return detalleDe(admin, audiencia);
    },

    async moverActividad(admin, audiencia, actividadId, direccion) {
      exigirEditor(admin);
      const { borrador } = await borradorDe(admin, audiencia);
      const actividad = actividadDe(borrador, actividadId);
      const r = await contenido.moverActividad(actividad.id, direccion === 'subir' ? -1 : 1);
      if (r === 'no_borrador') throw erroresContenido.versionCambio();
      if (r === 'ok') {
        await auditar(admin, {
          accion: 'contenido_programa_actividad_mover',
          entidad: 'actividad',
          entidadId: actividad.id,
          detalle: { programa: borrador.id, antes: actividad.orden, despues: actividad.orden + (direccion === 'subir' ? -1 : 1) },
        });
      }
      return detalleDe(admin, audiencia);
    },

    async agregarActividad(admin, audiencia, payload) {
      exigirEditor(admin);
      const { borrador } = await borradorDe(admin, audiencia);
      if (!borrador.secciones.some((s) => s.id === payload.seccionId)) throw erroresContenido.actividadNoEncontrada();
      const actuales = actividadesEnOrden(borrador);
      const catalogo = await contenido.catalogoActividades(admin.empresaId);
      let nueva;
      if (payload.tipo === 'formato') {
        const origen = catalogo.find((c) => c.id === payload.origenId && c.tipo === 'formato');
        if (!origen) throw erroresContenido.origenNoEncontrado();
        const llaves = llavesFormato(origen.formatoId, origen.config['archivo_url']);
        if (actuales.some((a) => a.tipo === 'formato' && llavesFormato(a.formatoId, a.config.archivoUrl).some((l) => llaves.includes(l)))) {
          throw erroresContenido.actividadDuplicada();
        }
        nueva = {
          seccionId: payload.seccionId,
          tipo: 'formato' as const,
          titulo: origen.titulo,
          codigo: origen.codigo,
          descripcion: origen.descripcion,
          config: origen.config,
          formatoId: origen.formatoId,
          // De esta audiencia: misma identidad (quien ya lo envió lo tiene hecho); de la otra, una nueva.
          clave: origen.audiencia === audiencia ? origen.clave : null,
        };
      } else {
        if (audiencia !== 'contratista') throw erroresContenido.requisitoNoAplica();
        if (actuales.some((a) => a.tipo === 'documento' && a.config.requisito === payload.requisito)) throw erroresContenido.actividadDuplicada();
        const previa = catalogo.find(
          (c) => c.tipo === 'documento' && c.audiencia === 'contratista' && c.config['requisito'] === payload.requisito,
        );
        nueva = {
          seccionId: payload.seccionId,
          tipo: 'documento' as const,
          titulo: previa?.titulo ?? TITULOS_REQUISITO[payload.requisito],
          codigo: null,
          descripcion: previa?.descripcion ?? null,
          config: { requisito: payload.requisito, vigencia_dias: null, permite_no_posee: true, dosis: null },
          formatoId: null,
          clave: previa?.clave ?? null,
        };
      }
      const r = await contenido.agregarActividad(nueva);
      if (r === 'no_borrador') throw erroresContenido.versionCambio();
      if (r === 'duplicada') throw erroresContenido.actividadDuplicada();
      await auditar(admin, {
        accion: 'contenido_programa_actividad_agregar',
        entidad: 'actividad',
        entidadId: r.id,
        detalle: { programa: borrador.id, antes: null, despues: json({ tipo: nueva.tipo, titulo: nueva.titulo, config: nueva.config }) },
      });
      return detalleDe(admin, audiencia);
    },

    async quitarActividad(admin, audiencia, actividadId) {
      exigirEditor(admin);
      const { borrador } = await borradorDe(admin, audiencia);
      const actividad = actividadDe(borrador, actividadId);
      const r = await contenido.quitarActividad(actividad.id);
      if (r === 'no_borrador') throw erroresContenido.versionCambio();
      if (r === 'dependida') throw erroresContenido.actividadDependida();
      await auditar(admin, {
        accion: 'contenido_programa_actividad_quitar',
        entidad: 'actividad',
        entidadId: actividad.id,
        detalle: { programa: borrador.id, antes: json({ tipo: actividad.tipo, ...huellaActividad(actividad) }), despues: null },
      });
      return detalleDe(admin, audiencia);
    },

    async resumen(admin, audiencia) {
      const { publicada, borrador } = await borradorDe(admin, audiencia);
      return resumirPrograma(publicada, borrador, erroresDe(borrador, await opcionesDeCursos(admin.empresaId)));
    },

    async publicar(admin, audiencia) {
      exigirEditor(admin);
      const { publicada, borrador } = await borradorDe(admin, audiencia);
      const resumen = resumirPrograma(publicada, borrador, erroresDe(borrador, await opcionesDeCursos(admin.empresaId)));
      if (resumen.errores.length > 0) throw erroresContenido.noPublicable(resumen.errores.join(' '));
      if (!(await contenido.publicarPrograma(borrador.id, admin.adminId))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_programa_publicar',
        entidad: 'programa',
        entidadId: borrador.id,
        detalle: { audiencia, antes: publicada?.version ?? null, despues: borrador.version, cambios: json(resumen) },
      });
      return detalleDe(admin, audiencia);
    },

    async descartar(admin, audiencia) {
      exigirEditor(admin);
      const { borrador } = await borradorDe(admin, audiencia);
      if (!(await contenido.descartarPrograma(borrador.id))) throw erroresContenido.versionCambio();
      await auditar(admin, {
        accion: 'contenido_programa_descartar',
        entidad: 'programa',
        entidadId: borrador.id,
        detalle: { audiencia, version: borrador.version },
      });
      return detalleDe(admin, audiencia);
    },

    async editarAyudas(admin, formatoId, payload) {
      exigirEditor(admin);
      const def = await formatos.findFormato(formatoId, admin.empresaId);
      if (!def) throw erroresContenido.formatoNoEncontrado();
      const nuevas = new Map(payload.ayudas.map((a) => [a.campoId, a.ayuda]));
      const editables = new Set(camposConAyuda(def).campos.map((c) => c.campoId));
      const ajeno = [...nuevas.keys()].find((id) => !editables.has(id));
      if (ajeno) throw erroresContenido.cambiosNoAplican(`El campo «${ajeno}» no existe en el formato.`);

      const antes: Record<string, string | null> = {};
      const despues: Record<string, string | null> = {};
      const esquema = {
        ...def.esquema,
        secciones: def.esquema.secciones.map((s) => ({
          ...s,
          campos: s.campos.map((c) => {
            const ayuda = nuevas.get(c.id);
            if (ayuda === undefined || ayuda === (c.ayuda ?? '')) return c;
            antes[c.id] = c.ayuda ?? null;
            despues[c.id] = ayuda || null;
            const { ayuda: _anterior, ...resto } = c;
            return ayuda ? { ...resto, ayuda } : resto;
          }),
        })),
      };
      if (Object.keys(despues).length === 0) return camposConAyuda(def);
      await contenido.guardarEsquemaFormato(def.id, admin.empresaId, esquema);
      await auditar(admin, {
        accion: 'contenido_formato_ayudas',
        entidad: 'formato',
        entidadId: def.id,
        detalle: { codigo: def.codigo, antes: json(antes), despues: json(despues) },
      });
      return camposConAyuda({ ...def, esquema });
    },
  };
}
