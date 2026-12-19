import type { EvaluacionRepository } from '../puertos/evaluacion.ts';
import type { PeligrosRepository } from '../puertos/peligros.ts';
/** Reglas de apoyo de los casos de uso del programa (sin I/O): actividades nuevas, catálogos y cambios. */
import { err, ok } from '../dominio/resultado.ts';
import {
  type Actividad,
  type ActividadCambios,
  ACTIVIDADES_DOCUMENTO,
  VIGENCIA_INICIAL_DIAS,
  permiteNoPoseeInicial,
  type AgregarActividadPayload,
  type Audiencia,
  type CursoOpcion,
  type FormatoCatalogo,
} from '@volador/shared';
import { errores } from '../dominio/errores.ts';
import type { ActividadCatalogo } from '../puertos/contenido.ts';
import type { ProgramaEmpresa } from '../puertos/programa.ts';
import { erroresContenido } from './contenidoComun.ts';
import { actividadesEnOrden } from '../dominio/programa.ts';
import { llavesFormato, TITULOS_REQUISITO } from '../dominio/contenido.ts';

export function actividadDe(programa: ProgramaEmpresa, actividadId: string): Actividad {
  const actividad = actividadesEnOrden(programa).find((a) => a.id === actividadId);
  if (!actividad) throw erroresContenido.actividadNoEncontrada();
  return actividad;
}

/** Versión publicada de la evaluación y cuántas preguntas activas tiene (0 si no hay versión). */
export async function versionYPreguntas(
  evaluacion: Pick<EvaluacionRepository, 'findVersionPublicada' | 'listPreguntasActivas'>,
  cursoId: string,
) {
  const version = await evaluacion.findVersionPublicada(cursoId);
  const preguntas = version ? (await evaluacion.listPreguntasActivas(version.id)).length : 0;
  return { evaluacionVersion: version?.version ?? null, evaluacionPreguntas: preguntas };
}

/** Peligros activos del catálogo (para validar la publicación de los módulos con identificación de peligros). */
export async function peligrosActivos(peligros: Pick<PeligrosRepository, 'listCatalogoActivo'>): Promise<number> {
  return (await peligros.listCatalogoActivo()).length;
}

type Modulo = Actividad & { readonly tipo: 'modulo' };

/** Evaluación del módulo: publicada y con preguntas (sin ellas nadie aprobaría ni recibiría el certificado). */
function erroresDeEvaluacion(a: Modulo, curso: CursoOpcion | undefined): string[] {
  if (!a.config.evaluacion) return [];
  if (curso?.evaluacionVersion === null) return [`el módulo «${a.titulo}» no tiene evaluación publicada.`];
  return curso?.evaluacionPreguntas === 0 ? [`la evaluación del módulo «${a.titulo}» no tiene preguntas.`] : [];
}

/** Peligros del módulo: en modo `abierta` las preguntas están en el código; en `catalogo` hace falta el catálogo GTC 45. */
function erroresDePeligros(a: Modulo, peligrosActivos: number): string[] {
  if (!a.config.peligros || a.config.peligrosModo === 'abierta' || peligrosActivos > 0) return [];
  return [`el módulo «${a.titulo}» pide identificar peligros y el catálogo de peligros está vacío.`];
}

/** Lo que impide publicar un módulo: sin video, con evaluación sin publicar o vacía, o sin peligros que identificar. */
function erroresDeModulo(a: Modulo, curso: CursoOpcion | undefined, peligrosActivos: number): string[] {
  const sinVideo = curso?.videoListo ? [] : [`el módulo «${a.titulo}» no tiene un video listo.`];
  return [...sinVideo, ...erroresDeEvaluacion(a, curso), ...erroresDePeligros(a, peligrosActivos)];
}

/** Lo que impide publicar: sin actividades obligatorias o algún módulo no publicable (`erroresDeModulo`). */
export function erroresDe(borrador: ProgramaEmpresa, opciones: readonly CursoOpcion[], peligrosActivos: number): string[] {
  const actividades = actividadesEnOrden(borrador);
  const sinObligatorias = actividades.some((a) => a.obligatoria) ? [] : ['el programa necesita al menos una actividad obligatoria.'];
  const modulos = actividades.flatMap((a) =>
    a.tipo === 'modulo'
      ? erroresDeModulo(
          a,
          opciones.find((c) => c.id === a.cursoId),
          peligrosActivos,
        )
      : [],
  );
  return [...sinObligatorias, ...modulos];
}

export type PayloadFormato = Extract<AgregarActividadPayload, { tipo: 'formato' }>;
export type PayloadRequisito = Exclude<AgregarActividadPayload, PayloadFormato>;

/** Actividad nueva copiada de un formato del catálogo de la empresa; si ya está en el borrador, `actividad_duplicada`. */
export function nuevaDeFormato(
  payload: PayloadFormato,
  catalogo: readonly ActividadCatalogo[],
  actuales: readonly Actividad[],
  audiencia: Audiencia,
) {
  const origen = catalogo.find((c) => c.id === payload.origenId && c.tipo === 'formato');
  if (!origen) throw erroresContenido.origenNoEncontrado();
  const llaves = llavesFormato(origen.formatoId, origen.config['archivo_url']);
  if (actuales.some((a) => a.tipo === 'formato' && llavesFormato(a.formatoId, a.config.archivoUrl).some((l) => llaves.includes(l)))) {
    return err(erroresContenido.actividadDuplicada());
  }
  return ok({
    seccionId: payload.seccionId,
    tipo: 'formato' as const,
    titulo: origen.titulo,
    codigo: origen.codigo,
    descripcion: origen.descripcion,
    config: origen.config,
    formatoId: origen.formatoId,
    // De esta audiencia: misma identidad (quien ya lo envió lo tiene hecho); de la otra, una nueva.
    clave: origen.audiencia === audiencia ? origen.clave : null,
  });
}

/** Actividad nueva de un requisito de documentos (solo contratistas; conserva la clave de una versión anterior). */
export function nuevaDeRequisito(
  payload: PayloadRequisito,
  catalogo: readonly ActividadCatalogo[],
  actuales: readonly Actividad[],
  audiencia: Audiencia,
) {
  if (audiencia !== 'contratista') throw erroresContenido.requisitoNoAplica();
  if (actuales.some((a) => a.tipo === 'documento' && a.config.requisito === payload.requisito)) {
    return err(erroresContenido.actividadDuplicada());
  }
  const previa = catalogo.find(
    (c) => c.tipo === 'documento' && c.audiencia === 'contratista' && c.config['requisito'] === payload.requisito,
  );
  return ok({
    seccionId: payload.seccionId,
    tipo: 'documento' as const,
    titulo: previa?.titulo ?? TITULOS_REQUISITO[payload.requisito],
    codigo: null,
    descripcion: previa?.descripcion ?? null,
    config: {
      requisito: payload.requisito,
      vigencia_dias: VIGENCIA_INICIAL_DIAS[payload.requisito] ?? null,
      permite_no_posee: permiteNoPoseeInicial(payload.requisito),
      dosis: null,
    },
    formatoId: null,
    clave: previa?.clave ?? null,
  });
}

/** Formatos del catálogo que se pueden agregar (sin los presentes), uno por formato: el de esta audiencia, el digital y el más reciente. */
export function formatosDisponibles(
  catalogo: readonly ActividadCatalogo[],
  actuales: readonly Actividad[],
  audiencia: Audiencia,
): FormatoCatalogo[] {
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
export function mejorPuntaje(a: readonly number[], b: readonly number[]): boolean {
  const i = a.findIndex((x, k) => x !== b[k]);
  return i !== -1 && (a[i] ?? 0) > (b[i] ?? 0);
}

/** Requisitos de documentos que faltan en el programa (solo el de contratistas los tiene). */
export function requisitosDisponibles(actuales: readonly Actividad[], audiencia: Audiencia) {
  if (audiencia !== 'contratista') return [];
  const presentes = new Set(actuales.flatMap((a) => (a.tipo === 'documento' ? [a.config.requisito] : [])));
  return ACTIVIDADES_DOCUMENTO.filter((r) => !presentes.has(r)).map((r) => ({ requisito: r, titulo: TITULOS_REQUISITO[r] }));
}

/** Cambios de un módulo: su curso (de la empresa) y los pasos. */
export function cambiosDeModulo(modulo: NonNullable<ActividadCambios['modulo']>, cursoIds: ReadonlySet<string>) {
  if (!cursoIds.has(modulo.cursoId)) throw errores.cursoNoEncontrado();
  return { cursoId: modulo.cursoId, config: { evaluacion: modulo.evaluacion, peligros: modulo.peligros } };
}

/** Cambios de un requisito: vigencia y "No poseo"; las dosis, solo el esquema de vacunación (que no vence). */
export function cambiosDeDocumento(requisito: string, documento: NonNullable<ActividadCambios['documento']>) {
  const vacunas = requisito === 'vacunas';
  if (!vacunas && documento.dosis !== null) throw erroresContenido.cambiosNoAplican('Solo el esquema de vacunación lleva dosis.');
  if (vacunas && documento.vigenciaDias !== null) {
    throw erroresContenido.cambiosNoAplican('El esquema de vacunación no vence: cada dosis lleva su fecha.');
  }
  return {
    config: { requisito, vigencia_dias: documento.vigenciaDias, permite_no_posee: documento.permiteNoPosee, dosis: documento.dosis },
  };
}

export function aplicarCambios(actividad: Actividad, cambios: ActividadCambios, cursoIds: ReadonlySet<string>) {
  if (cambios.modulo && actividad.tipo !== 'modulo') throw erroresContenido.cambiosNoAplican('Solo un módulo tiene curso y pasos.');
  if (cambios.documento && actividad.tipo !== 'documento') {
    throw erroresContenido.cambiosNoAplican('Solo un requisito de documentos tiene vigencia y "No poseo".');
  }
  const comunes = { titulo: cambios.titulo, descripcion: cambios.descripcion, obligatoria: cambios.obligatoria };
  if (actividad.tipo === 'modulo' && cambios.modulo) return { ...comunes, ...cambiosDeModulo(cambios.modulo, cursoIds) };
  if (actividad.tipo === 'documento' && cambios.documento)
    return { ...comunes, ...cambiosDeDocumento(actividad.config.requisito, cambios.documento) };
  return comunes;
}
