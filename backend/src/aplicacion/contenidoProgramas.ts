import {
  ACTIVIDADES_DOCUMENTO,
  AUDIENCIAS,
  type Actividad,
  type ActividadCambios,
  type AgregarActividadPayload,
  type Audiencia,
  type AyudasFormatoPayload,
  type CursoOpcion,
  type FormatoAyudas,
  type FormatoCatalogo,
  type ProgramaContenido,
  type ProgramaFila,
  type ProgramasContenido,
  type ResumenCambios,
} from '@volador/shared';
import { errores } from '../lib/errors.ts';
import type { AdminSesionActiva, AuditoriaRepository, EntradaAuditoria } from '../puertos/admin.ts';
import type { FormatosRepository } from '../puertos/formatos.ts';
import type { ActividadCatalogo, ContenidoRepository, VideosRepository } from '../puertos/contenido.ts';
import type { ProgramaEmpresa, ProgramasRepository } from '../puertos/programa.ts';
import type { EvaluacionRepository } from '../puertos/evaluacion.ts';
import type { CursosRepository } from '../puertos/cursos.ts';
import { erroresContenido, exigirEditor, json } from './contenidoComun.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';
import {
  TITULOS_REQUISITO,
  llavesFormato,
  aVersionAdmin,
  huellaActividad,
  resumirPrograma,
  camposConAyuda,
} from '../dominio/contenido.ts';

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


function actividadDe(programa: ProgramaEmpresa, actividadId: string): Actividad {
  const actividad = actividadesEnOrden(programa).find((a) => a.id === actividadId);
  if (!actividad) throw erroresContenido.actividadNoEncontrada();
  return actividad;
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

type PayloadFormato = Extract<AgregarActividadPayload, { tipo: 'formato' }>;
type PayloadRequisito = Exclude<AgregarActividadPayload, PayloadFormato>;

/** Actividad nueva copiada de un formato del catálogo de la empresa (sin repetir uno que ya está). */
function nuevaDeFormato(payload: PayloadFormato, catalogo: readonly ActividadCatalogo[], actuales: readonly Actividad[], audiencia: Audiencia) {
  const origen = catalogo.find((c) => c.id === payload.origenId && c.tipo === 'formato');
  if (!origen) throw erroresContenido.origenNoEncontrado();
  const llaves = llavesFormato(origen.formatoId, origen.config['archivo_url']);
  if (actuales.some((a) => a.tipo === 'formato' && llavesFormato(a.formatoId, a.config.archivoUrl).some((l) => llaves.includes(l)))) {
    throw erroresContenido.actividadDuplicada();
  }
  return {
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
}

/** Actividad nueva de un requisito de documentos (solo contratistas; conserva la clave de una versión anterior). */
function nuevaDeRequisito(payload: PayloadRequisito, catalogo: readonly ActividadCatalogo[], actuales: readonly Actividad[], audiencia: Audiencia) {
  if (audiencia !== 'contratista') throw erroresContenido.requisitoNoAplica();
  if (actuales.some((a) => a.tipo === 'documento' && a.config.requisito === payload.requisito)) throw erroresContenido.actividadDuplicada();
  const previa = catalogo.find((c) => c.tipo === 'documento' && c.audiencia === 'contratista' && c.config['requisito'] === payload.requisito);
  return {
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

/** Formatos del catálogo que se pueden agregar (sin los presentes), uno por formato: el de esta audiencia, el digital y el más reciente. */
function formatosDisponibles(catalogo: readonly ActividadCatalogo[], actuales: readonly Actividad[], audiencia: Audiencia): FormatoCatalogo[] {
  const presentes = new Set(actuales.flatMap((a) => (a.tipo === 'formato' ? llavesFormato(a.formatoId, a.config.archivoUrl) : [])));
  const puntaje = (x: ActividadCatalogo) => [Number(x.audiencia === audiencia), Number(x.formatoId !== null), x.programaVersion];
  const disponibles = new Map<string, ActividadCatalogo>();
  for (const c of catalogo) {
    if (c.tipo !== 'formato') continue;
    const llaves = llavesFormato(c.formatoId, c.config['archivo_url']);
    const llave = llaves[0];
    if (!llave || llaves.some((l) => presentes.has(l))) continue;
    const actual = disponibles.get(llave);
    if (!actual || mejorPuntaje(puntaje(c), puntaje(actual))) disponibles.set(llave, c);
  }
  return [...disponibles.values()]
    .map((c): FormatoCatalogo => ({ origenId: c.id, titulo: c.titulo, codigo: c.codigo, digital: c.formatoId !== null }))
    .sort((a, b) => a.titulo.localeCompare(b.titulo, 'es'));
}

/** Comparación lexicográfica: `true` si `a` supera a `b` en el primer criterio distinto. */
function mejorPuntaje(a: readonly number[], b: readonly number[]): boolean {
  const i = a.findIndex((x, k) => x !== b[k]);
  return i !== -1 && (a[i] ?? 0) > (b[i] ?? 0);
}

/** Requisitos de documentos que faltan en el programa (solo el de contratistas los tiene). */
function requisitosDisponibles(actuales: readonly Actividad[], audiencia: Audiencia) {
  if (audiencia !== 'contratista') return [];
  const presentes = new Set(actuales.flatMap((a) => (a.tipo === 'documento' ? [a.config.requisito] : [])));
  return ACTIVIDADES_DOCUMENTO.filter((r) => !presentes.has(r)).map((r) => ({ requisito: r, titulo: TITULOS_REQUISITO[r] }));
}

/** Cambios de un módulo: su curso (de la empresa) y los pasos. */
function cambiosDeModulo(modulo: NonNullable<ActividadCambios['modulo']>, cursoIds: ReadonlySet<string>) {
  if (!cursoIds.has(modulo.cursoId)) throw errores.cursoNoEncontrado();
  return { cursoId: modulo.cursoId, config: { evaluacion: modulo.evaluacion, peligros: modulo.peligros } };
}

/** Cambios de un requisito: vigencia y "No poseo"; las dosis, solo el esquema de vacunación (que no vence). */
function cambiosDeDocumento(requisito: string, documento: NonNullable<ActividadCambios['documento']>) {
  const vacunas = requisito === 'vacunas';
  if (!vacunas && documento.dosis !== null) throw erroresContenido.cambiosNoAplican('Solo el esquema de vacunación lleva dosis.');
  if (vacunas && documento.vigenciaDias !== null) {
    throw erroresContenido.cambiosNoAplican('El esquema de vacunación no vence: cada dosis lleva su fecha.');
  }
  return { config: { requisito, vigencia_dias: documento.vigenciaDias, permite_no_posee: documento.permiteNoPosee, dosis: documento.dosis } };
}

function aplicarCambios(actividad: Actividad, cambios: ActividadCambios, cursoIds: ReadonlySet<string>) {
  if (cambios.modulo && actividad.tipo !== 'modulo') throw erroresContenido.cambiosNoAplican('Solo un módulo tiene curso y pasos.');
  if (cambios.documento && actividad.tipo !== 'documento') {
    throw erroresContenido.cambiosNoAplican('Solo un requisito de documentos tiene vigencia y "No poseo".');
  }
  const comunes = { titulo: cambios.titulo, descripcion: cambios.descripcion, obligatoria: cambios.obligatoria };
  if (actividad.tipo === 'modulo' && cambios.modulo) return { ...comunes, ...cambiosDeModulo(cambios.modulo, cursoIds) };
  if (actividad.tipo === 'documento' && cambios.documento) return { ...comunes, ...cambiosDeDocumento(actividad.config.requisito, cambios.documento) };
  return comunes;
}

/** Dependencias y ayudantes compartidos por los casos de uso de ContenidoProgramasService. */
function contextoContenidoProgramas(deps: ContenidoProgramasDeps) {
  const { programas, contenido, cursos, evaluacion, videos, formatos, auditoria } = deps;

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

  async function detalleDe(admin: AdminSesionActiva, audiencia: Audiencia): Promise<ProgramaContenido> {
    const { lista, publicada, borrador } = await versiones(admin.empresaId, audiencia);
    if (lista.length === 0) throw errores.programaNoEncontrado();
    const base = borrador ?? publicada;
    const actuales = base ? actividadesEnOrden(base) : [];
    const [catalogo, cursosOpciones] = await Promise.all([contenido.catalogoActividades(admin.empresaId), opcionesDeCursos(admin.empresaId)]);

    const digitales = [...new Set(actuales.flatMap((a) => (a.tipo === 'formato' && a.formatoId ? [a.formatoId] : [])))];
    const definiciones = await Promise.all(digitales.map((id) => formatos.findFormato(id, admin.empresaId)));

    return {
      audiencia,
      publicada: publicada ? aVersionAdmin(publicada) : null,
      borrador: borrador ? aVersionAdmin(borrador) : null,
      versiones: lista.map((v) => ({ id: v.id, version: v.version, estado: v.estado, publicadoAt: v.publicadoAt })),
      formatosDisponibles: formatosDisponibles(catalogo, actuales, audiencia),
      requisitosDisponibles: requisitosDisponibles(actuales, audiencia),
      cursos: cursosOpciones,
      formatos: definiciones.flatMap((d) => (d ? [camposConAyuda(d)] : [])),
      editable: admin.rol === 'sst',
    };
  }

  return { deps, programas, contenido, cursos, evaluacion, videos, formatos, auditoria, exigirEditor, auditar, versiones, borradorDe, actividadDe, opcionesDeCursos, erroresDe, detalleDe, aplicarCambios };
}

type ContextoContenidoProgramas = ReturnType<typeof contextoContenidoProgramas>;

async function listar(ctx: ContextoContenidoProgramas, ...[admin]: Parameters<ContenidoProgramasService['listar']>): ReturnType<ContenidoProgramasService['listar']> {
  const { versiones } = ctx;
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
}

async function crearBorrador(ctx: ContextoContenidoProgramas, ...[admin, audiencia]: Parameters<ContenidoProgramasService['crearBorrador']>): ReturnType<ContenidoProgramasService['crearBorrador']> {
  const { contenido, exigirEditor, auditar, versiones, detalleDe } = ctx;
  exigirEditor(admin);
  const { lista } = await versiones(admin.empresaId, audiencia);
  if (lista.length === 0) throw errores.programaNoEncontrado();
  const id = await contenido.borradorPrograma(admin.empresaId, audiencia, admin.adminId);
  await auditar(admin, { accion: 'contenido_programa_borrador', entidad: 'programa', entidadId: id, detalle: { audiencia } });
  return detalleDe(admin, audiencia);
}

async function editarActividad(ctx: ContextoContenidoProgramas, ...[admin, audiencia, actividadId, cambios]: Parameters<ContenidoProgramasService['editarActividad']>): ReturnType<ContenidoProgramasService['editarActividad']> {
  const { contenido, cursos, exigirEditor, auditar, borradorDe, actividadDe, detalleDe, aplicarCambios } = ctx;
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
}

async function moverActividad(ctx: ContextoContenidoProgramas, ...[admin, audiencia, actividadId, direccion]: Parameters<ContenidoProgramasService['moverActividad']>): ReturnType<ContenidoProgramasService['moverActividad']> {
  const { contenido, exigirEditor, auditar, borradorDe, actividadDe, detalleDe } = ctx;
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
}

async function agregarActividad(ctx: ContextoContenidoProgramas, ...[admin, audiencia, payload]: Parameters<ContenidoProgramasService['agregarActividad']>): ReturnType<ContenidoProgramasService['agregarActividad']> {
  const { contenido, exigirEditor, auditar, borradorDe, detalleDe } = ctx;
  exigirEditor(admin);
  const { borrador } = await borradorDe(admin, audiencia);
  if (!borrador.secciones.some((s) => s.id === payload.seccionId)) throw erroresContenido.actividadNoEncontrada();
  const actuales = actividadesEnOrden(borrador);
  const catalogo = await contenido.catalogoActividades(admin.empresaId);
  const nueva =
    payload.tipo === 'formato'
      ? nuevaDeFormato(payload, catalogo, actuales, audiencia)
      : nuevaDeRequisito(payload, catalogo, actuales, audiencia);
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
}

async function quitarActividad(ctx: ContextoContenidoProgramas, ...[admin, audiencia, actividadId]: Parameters<ContenidoProgramasService['quitarActividad']>): ReturnType<ContenidoProgramasService['quitarActividad']> {
  const { contenido, exigirEditor, auditar, borradorDe, actividadDe, detalleDe } = ctx;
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
}

async function resumen(ctx: ContextoContenidoProgramas, ...[admin, audiencia]: Parameters<ContenidoProgramasService['resumen']>): ReturnType<ContenidoProgramasService['resumen']> {
  const { borradorDe, opcionesDeCursos, erroresDe } = ctx;
  const { publicada, borrador } = await borradorDe(admin, audiencia);
  return resumirPrograma(publicada, borrador, erroresDe(borrador, await opcionesDeCursos(admin.empresaId)));
}

async function publicar(ctx: ContextoContenidoProgramas, ...[admin, audiencia]: Parameters<ContenidoProgramasService['publicar']>): ReturnType<ContenidoProgramasService['publicar']> {
  const { contenido, exigirEditor, auditar, borradorDe, opcionesDeCursos, erroresDe, detalleDe } = ctx;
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
}

async function descartar(ctx: ContextoContenidoProgramas, ...[admin, audiencia]: Parameters<ContenidoProgramasService['descartar']>): ReturnType<ContenidoProgramasService['descartar']> {
  const { contenido, exigirEditor, auditar, borradorDe, detalleDe } = ctx;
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
}

async function editarAyudas(ctx: ContextoContenidoProgramas, ...[admin, formatoId, payload]: Parameters<ContenidoProgramasService['editarAyudas']>): ReturnType<ContenidoProgramasService['editarAyudas']> {
  const { contenido, formatos, exigirEditor, auditar } = ctx;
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
}

export function createContenidoProgramasService(deps: ContenidoProgramasDeps): ContenidoProgramasService {
  const ctx = contextoContenidoProgramas(deps);
  return {
    listar: (...args) => listar(ctx, ...args),
    detalle: ctx.detalleDe,
    crearBorrador: (...args) => crearBorrador(ctx, ...args),
    editarActividad: (...args) => editarActividad(ctx, ...args),
    moverActividad: (...args) => moverActividad(ctx, ...args),
    agregarActividad: (...args) => agregarActividad(ctx, ...args),
    quitarActividad: (...args) => quitarActividad(ctx, ...args),
    resumen: (...args) => resumen(ctx, ...args),
    publicar: (...args) => publicar(ctx, ...args),
    descartar: (...args) => descartar(ctx, ...args),
    editarAyudas: (...args) => editarAyudas(ctx, ...args),
  };
}
