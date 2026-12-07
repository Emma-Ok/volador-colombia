import {
  TIPOS_ACTIVIDAD_MANUAL,
  requisitosDeActividad,
  type Actividad,
  type ActividadDocumento,
  type EstadoRequisito,
  type RequisitoContratista,
  type ActividadModulo,
  type EstadoActividad,
  type EstadoPaso,
  type EstadoActividadValor,
  type Programa,
  type ProgramaTrabajador,
  type ProgresoPrograma,
  type SesionTrabajador,
  type PasoModulo,
  type TipoActividad,
  type Audiencia,
} from '@volador/shared';
import { AppError, errores } from '../lib/errors.ts';
import type {
  ContratistasRepository,
  FormatosRepository,
  ProgramaEmpresa,
  ProgramasRepository,
  RegistroActividad,
  RequisitoRegistro,
} from '../puertos/index.ts';
import type { PeligrosRepository } from '../puertos/peligros.ts';
import type { Certificado, CertificadosRepository } from '../puertos/certificados.ts';
import type { EvaluacionRepository, Intento } from '../puertos/evaluacion.ts';
import type { ProgresoRepository } from '../puertos/cursos.ts';
import type { CertificadoService } from '../aplicacion/certificados.ts';

// ── Lógica pura (sin E/S): el servidor decide el estado de cada actividad ────────────────────────────────────

/** Actividades en el orden del programa (sección y luego actividad). */
export function actividadesEnOrden(programa: Programa): Actividad[] {
  return [...programa.secciones]
    .sort((a, b) => a.orden - b.orden)
    .flatMap((s) => [...s.actividades].sort((a, b) => a.orden - b.orden));
}

/** Evidencia de los logros que el trabajador no marca a mano (se lee de las tablas de cada servicio). */
export interface FuentesLogros {
  /** Por curso: video (`progreso_video`). */
  readonly videos: ReadonlyMap<string, { readonly segundosVistos: number; readonly completadoAt: string | null }>;
  /** Por curso: intentos vigentes (no archivados). */
  readonly intentos: ReadonlyMap<string, readonly Intento[]>;
  /** Por curso: fecha de la identificación de peligros. */
  readonly peligros: ReadonlyMap<string, string>;
  /** Por actividad: `progreso_actividad` (verdad de los formatos de descarga y los enlaces). */
  readonly registros: ReadonlyMap<string, RegistroActividad>;
  /** Por formato digital: fecha de envío (`formatos_respuestas`). */
  readonly formatos: ReadonlyMap<string, string>;
  /** Contratistas (0013): estado de cada requisito documental (`contratista_requisitos`). */
  readonly requisitos?: ReadonlyMap<RequisitoContratista, Pick<RequisitoRegistro, 'estado' | 'updatedAt'>>;
}

/** El contratista ya hizo su parte: lo subió, declaró que no lo tiene o ya está aprobado. */
const REQUISITO_HECHO: readonly EstadoRequisito[] = ['enviado', 'no_posee', 'aprobado'];

/** Formato que se diligencia y firma en la app: se completa solo al enviarlo (no se marca a mano). */
export function esFormatoDigital(actividad: Actividad): boolean {
  return actividad.tipo === 'formato' && actividad.formatoId !== null;
}

/** Se marca a mano (`POST …/completar`): enlaces y formatos de descarga. */
export function esManual(actividad: Actividad): boolean {
  const manuales: readonly TipoActividad[] = TIPOS_ACTIVIDAD_MANUAL;
  return manuales.includes(actividad.tipo) && !esFormatoDigital(actividad);
}

interface Estado {
  readonly estado: EstadoActividadValor;
  readonly completadaAt: string | null;
}

const PENDIENTE: Estado = { estado: 'pendiente', completadaAt: null };

/** Curso de un logro automático: el de la actividad (video, evaluación, peligros) o el de su módulo. */
type ConCurso = Extract<Actividad, { cursoId: string }>;

function estadoVideo(cursoId: string, fuentes: FuentesLogros): Estado {
  const video = fuentes.videos.get(cursoId);
  if (video?.completadoAt) return { estado: 'completada', completadaAt: video.completadoAt };
  return video && video.segundosVistos > 0 ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
}

function estadoEvaluacion(cursoId: string, fuentes: FuentesLogros): Estado {
  const intentos = fuentes.intentos.get(cursoId) ?? [];
  const aprobado = intentoAprobado(intentos);
  if (aprobado) return { estado: 'completada', completadaAt: aprobado.finalizadoAt };
  return intentos.length > 0 ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
}

/**
 * Documento del contratista: completo cuando todos sus requisitos (uno, o las tres vacunas) están enviados, con
 * novedad o aprobados; un rechazo (o una vacuna con dosis faltantes) lo deja en progreso.
 */
function estadoDocumento(actividad: ActividadDocumento, fuentes: FuentesLogros): Estado {
  const registros = requisitosDeActividad(actividad.config).map((r) => fuentes.requisitos?.get(r));
  if (registros.every((r) => r !== undefined && REQUISITO_HECHO.includes(r.estado))) {
    return { estado: 'completada', completadaAt: masReciente(registros.map((r) => r?.updatedAt ?? null)) };
  }
  return registros.some((r) => r !== undefined) ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
}

function estadoPeligros(cursoId: string, fuentes: FuentesLogros): Estado {
  const fecha = fuentes.peligros.get(cursoId);
  return fecha ? { estado: 'completada', completadaAt: fecha } : PENDIENTE;
}

/** Fecha más reciente (ISO) de una lista; las fechas ISO de la base se comparan como texto. */
function masReciente(fechas: readonly (string | null)[]): string | null {
  return fechas.reduce<string | null>((max, f) => (f !== null && (max === null || f > max) ? f : max), null);
}

/**
 * Pasos de un módulo en orden: video → evaluación (si la tiene) → peligros (si los tiene) → asistencia. Cada paso
 * sale de su tabla (`progreso_video`, `intentos`, `identificaciones_peligros`); la asistencia queda registrada sola,
 * con la fecha del último paso, cuando todos los anteriores están completos.
 */
export function pasosModulo(modulo: ActividadModulo, fuentes: FuentesLogros): EstadoPaso[] {
  const pasos: EstadoPaso[] = [{ paso: 'video', ...estadoVideo(modulo.cursoId, fuentes) }];
  if (modulo.config.evaluacion) pasos.push({ paso: 'evaluacion', ...estadoEvaluacion(modulo.cursoId, fuentes) });
  if (modulo.config.peligros) pasos.push({ paso: 'peligros', ...estadoPeligros(modulo.cursoId, fuentes) });
  const completos = pasos.every((p) => p.estado === 'completada');
  pasos.push(
    completos
      ? { paso: 'asistencia', estado: 'completada', completadaAt: masReciente(pasos.map((p) => p.completadaAt)) }
      : { paso: 'asistencia', ...PENDIENTE },
  );
  return pasos;
}

/**
 * Paso en el que se retoma el módulo (al recargar o volver): el primero sin completar. La asistencia es
 * automática: si solo falta ella (no pasa) o todo está completo, `'completado'`.
 */
export function pasoActual(pasos: readonly EstadoPaso[]): Exclude<PasoModulo, 'asistencia'> | 'completado' {
  const pendiente = pasos.find((p) => p.estado !== 'completada' && p.paso !== 'asistencia');
  return pendiente && pendiente.paso !== 'asistencia' ? pendiente.paso : 'completado';
}

/** Estado del módulo: completo con la asistencia; en progreso si algún paso avanzó. */
function estadoDeModulo(pasos: readonly EstadoPaso[]): Estado {
  const asistencia = pasos.find((p) => p.paso === 'asistencia');
  if (asistencia?.estado === 'completada') return { estado: 'completada', completadaAt: asistencia.completadaAt };
  return pasos.some((p) => p.estado !== 'pendiente') ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
}

/** Curso de la evaluación del programa (la primera evaluación, suelta o dentro de un módulo): da el puntaje. */
export function actividadDeEvaluacion(actividades: readonly Actividad[]): ConCurso | undefined {
  return actividades.find(
    (a): a is ConCurso => a.tipo === 'evaluacion' || (a.tipo === 'modulo' && a.config.evaluacion),
  );
}

/** ¿Algún paso del programa exige la identificación de peligros? (texto del certificado). */
export function programaConPeligros(actividades: readonly Actividad[]): boolean {
  return actividades.some((a) => a.tipo === 'peligros' || (a.tipo === 'modulo' && a.config.peligros));
}

/** Intento aprobado más reciente entre los vigentes. */
export function intentoAprobado(intentos: readonly Intento[] | undefined): Intento | undefined {
  return [...(intentos ?? [])]
    .filter((i) => i.aprobado === true)
    .sort((a, b) => (b.finalizadoAt ?? '').localeCompare(a.finalizadoAt ?? ''))[0];
}

function estadoPropio(actividad: Actividad, fuentes: FuentesLogros): Estado {
  switch (actividad.tipo) {
    case 'formato':
      if (actividad.formatoId !== null) {
        const enviado = fuentes.formatos.get(actividad.formatoId);
        return enviado ? { estado: 'completada', completadaAt: enviado } : PENDIENTE;
      }
      return estadoManual(actividad, fuentes);
    case 'enlace':
      return estadoManual(actividad, fuentes);
    case 'video':
      return estadoVideo(actividad.cursoId, fuentes);
    case 'evaluacion':
      return estadoEvaluacion(actividad.cursoId, fuentes);
    case 'peligros':
      return estadoPeligros(actividad.cursoId, fuentes);
    case 'modulo':
      return estadoDeModulo(pasosModulo(actividad, fuentes));
    case 'documento':
      return estadoDocumento(actividad, fuentes);
    case 'asistencia':
      return PENDIENTE; // se resuelve con su origen
  }
}

/** Formato de descarga o enlace: lo que marcó el trabajador (`progreso_actividad`). */
function estadoManual(actividad: Actividad, fuentes: FuentesLogros): Estado {
  const registro = fuentes.registros.get(actividad.id);
  return registro ? { estado: registro.estado, completadaAt: registro.completadaAt } : PENDIENTE;
}

/**
 * Estado de cada actividad (en el orden recibido):
 * - formato/enlace: lo que marcó el trabajador; video/evaluación/peligros: la evidencia de su servicio;
 * - asistencia: completada cuando su origen lo está (con la misma fecha);
 * - bloqueada: pendiente con una dependencia (`dependeDe`) sin completar.
 */
export function calcularEstados(actividades: readonly Actividad[], fuentes: FuentesLogros): EstadoActividad[] {
  const propios = new Map(actividades.map((a) => [a.id, estadoPropio(a, fuentes)]));
  for (const a of actividades) {
    if (a.tipo !== 'asistencia') continue;
    const origen = propios.get(a.config.actividadOrigenId);
    propios.set(a.id, origen?.estado === 'completada' ? origen : PENDIENTE);
  }
  return actividades.map((a) => {
    const propio = propios.get(a.id) ?? PENDIENTE;
    const bloqueada =
      propio.estado !== 'completada' && a.dependeDe !== null && propios.get(a.dependeDe)?.estado !== 'completada';
    const pasos = a.tipo === 'modulo' ? pasosModulo(a, fuentes) : null;
    return { actividadId: a.id, estado: propio.estado, completadaAt: propio.completadaAt, bloqueada, pasos };
  });
}

/** Todas las obligatorias completas: condición del certificado. */
export function programaCompleto(actividades: readonly Actividad[], estados: readonly EstadoActividad[]): boolean {
  const porId = new Map(estados.map((e) => [e.actividadId, e]));
  return actividades.filter((a) => a.obligatoria).every((a) => porId.get(a.id)?.estado === 'completada');
}

export function calcularProgreso(
  actividades: readonly Actividad[],
  estados: readonly EstadoActividad[],
  certificado: Certificado | null,
): ProgresoPrograma {
  const porId = new Map(estados.map((e) => [e.actividadId, e]));
  const completadas = estados.filter((e) => e.estado === 'completada').length;
  const total = actividades.length;
  // Lo siguiente que el trabajador puede hacer ya (las asistencias se marcan solas).
  const siguiente = actividades.find((a) => {
    const e = porId.get(a.id);
    return a.tipo !== 'asistencia' && e?.estado !== 'completada' && !e?.bloqueada;
  });
  const vigente = certificado !== null && !certificado.revocado;
  return {
    completadas,
    total,
    porcentaje: total === 0 ? 0 : Math.round((completadas / total) * 100),
    siguienteActividadId: siguiente?.id ?? null,
    certificado: { disponible: vigente, codigo: vigente ? certificado.codigo : null },
  };
}

/**
 * Registros de `progreso_actividad` que hay que escribir para reflejar los logros automáticos (video, evaluación,
 * peligros y asistencias). Los formatos y enlaces no se tocan: su registro ES la verdad.
 */
export function cambiosPorPersistir(
  trabajadorId: string,
  actividades: readonly Actividad[],
  estados: readonly EstadoActividad[],
  registros: ReadonlyMap<string, RegistroActividad>,
): RegistroActividad[] {
  const porId = new Map(estados.map((e) => [e.actividadId, e]));
  return actividades.flatMap((a) => {
    const e = porId.get(a.id);
    if (!e || esManual(a)) return [];
    const r = registros.get(a.id);
    const igual = r ? r.estado === e.estado && r.completadaAt === e.completadaAt : e.estado === 'pendiente';
    return igual ? [] : [{ trabajadorId, actividadId: a.id, estado: e.estado, completadaAt: e.completadaAt }];
  });
}

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ProgramaServiceDeps {
  readonly programas: ProgramasRepository;
  readonly progreso: ProgresoRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly peligros: PeligrosRepository;
  readonly formatos: FormatosRepository;
  /** Requisitos documentales de los contratistas (actividades `documento`). */
  readonly contratistas: Pick<ContratistasRepository, 'listRequisitos'>;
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

export type TipoAutomatico = Extract<TipoActividad, 'video' | 'evaluacion' | 'peligros'>;

/** Cursos con ese logro en el programa: actividades sueltas de ese tipo y módulos que tienen ese paso. */
export function cursosCon(actividades: readonly Actividad[], tipo: TipoAutomatico): string[] {
  return [
    ...new Set(
      actividades.flatMap((a) => {
        if (a.tipo === tipo) return [a.cursoId];
        if (a.tipo !== 'modulo') return [];
        const tiene = tipo === 'video' || (tipo === 'evaluacion' ? a.config.evaluacion : a.config.peligros);
        return tiene ? [a.cursoId] : [];
      }),
    ),
  ];
}

/** Quién recorre el programa: la sesión del trabajador o del contratista (o el trabajador visto desde el panel). */
export type Persona = Pick<SesionTrabajador, 'trabajadorId' | 'empresaId' | 'audiencia'>;

/** Cursos que el programa usa (actividades sueltas y módulos). */
export function cursosDelPrograma(programa: Programa): Set<string> {
  return new Set(actividadesEnOrden(programa).flatMap((a) => ('cursoId' in a ? [a.cursoId] : [])));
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
  /** Solo lectura (panel admin). `null` si la empresa no tiene programa activo para esa audiencia. */
  consultar(persona: Persona): Promise<CalculoPrograma | null>;
}

export function createProgramaService(deps: ProgramaServiceDeps): ProgramaService {
  const { programas, progreso, evaluacion, peligros, formatos, contratistas, certificados, certificado, ahora } = deps;

  async function leerFuentes(trabajadorId: string, actividades: readonly Actividad[]): Promise<FuentesLogros> {
    const cursosDe = (tipo: TipoAutomatico) => cursosCon(actividades, tipo);
    const digitales = actividades.some(esFormatoDigital);
    const documentos = actividades.some((a) => a.tipo === 'documento');
    const [registros, videos, intentos, identificaciones, enviados, requisitos] = await Promise.all([
      programas.listProgreso(
        trabajadorId,
        actividades.map((a) => a.id),
      ),
      cursosDe('video').length > 0 ? progreso.listDeTrabajador(trabajadorId, cursosDe('video')) : Promise.resolve([]),
      Promise.all(cursosDe('evaluacion').map(async (c) => [c, await evaluacion.listIntentosVigentes(trabajadorId, c)] as const)),
      Promise.all(cursosDe('peligros').map(async (c) => [c, await peligros.findIdentificacion(trabajadorId, c)] as const)),
      digitales ? formatos.listEnviados(trabajadorId) : Promise.resolve([]),
      documentos ? contratistas.listRequisitos(trabajadorId) : Promise.resolve([]),
    ]);
    return {
      registros: new Map(registros.map((r) => [r.actividadId, r])),
      videos: new Map(videos.map((v) => [v.cursoId, { segundosVistos: v.segundosVistos, completadoAt: v.completadoAt }])),
      intentos: new Map(intentos),
      peligros: new Map(identificaciones.flatMap(([c, i]) => (i ? [[c, i.createdAt] as const] : []))),
      formatos: new Map(enviados.map((e) => [e.formatoId, e.enviadoAt])),
      requisitos: new Map(requisitos.map((r) => [r.requisito, r])),
    };
  }

  async function calcular(trabajadorId: string, programa: ProgramaEmpresa) {
    const actividades = actividadesEnOrden(programa);
    const [fuentes, emitido] = await Promise.all([
      leerFuentes(trabajadorId, actividades),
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
    if (!emitido && programa.audiencia === 'trabajador' && programaCompleto(actividades, estados)) {
      vigente = await emitir(trabajadorId, programa, actividades, fuentes);
    }
    const publico = { id: programa.id, nombre: programa.nombre, proyecto: programa.proyecto, secciones: programa.secciones };
    return { programa: publico, estados, progreso: calcularProgreso(actividades, estados, vigente) };
  }

  async function emitir(
    trabajadorId: string,
    programa: ProgramaEmpresa,
    actividades: readonly Actividad[],
    fuentes: FuentesLogros,
  ): Promise<Certificado | null> {
    // El snapshot lleva el puntaje de la evaluación del programa (la primera, suelta o dentro de un módulo).
    const evaluacionDelPrograma = actividadDeEvaluacion(actividades);
    const aprobado = evaluacionDelPrograma && intentoAprobado(fuentes.intentos.get(evaluacionDelPrograma.cursoId));
    if (!evaluacionDelPrograma || !aprobado || aprobado.puntaje === null || aprobado.total === null) {
      console.error(`[programa] ${programa.id}: completo, pero sin evaluación aprobada para el certificado`);
      return null;
    }
    const versionEvaluacion = await evaluacion.findVersion(aprobado.versionId);
    return certificado.emitir({
      trabajadorId,
      programa: { id: programa.id, nombre: programa.nombre, proyecto: programa.proyecto, version: programa.version },
      evaluacionVersion: versionEvaluacion?.version ?? null,
      cursoId: evaluacionDelPrograma.cursoId,
      intento: { id: aprobado.id, puntaje: aprobado.puntaje, total: aprobado.total },
      requierePeligros: programaConPeligros(actividades),
    });
  }

  return {
    async obtener(sesion) {
      return sincronizarPrograma(sesion.trabajadorId, await programaDe(sesion));
    },

    async completar(sesion, actividadId) {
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
    },

    async sincronizar(persona) {
      const programa = await versionDe(persona, false);
      if (!programa) return null;
      return (await sincronizarPrograma(persona.trabajadorId, programa)).progreso.certificado.codigo;
    },

    async asegurarCurso(persona, cursoId) {
      const otra: Audiencia = persona.audiencia === 'trabajador' ? 'contratista' : 'trabajador';
      const [propio, ajeno] = await Promise.all([
        versionDe(persona, true),
        programas.findActivoDeEmpresa(persona.empresaId, otra),
      ]);
      if (propio && cursosDelPrograma(propio).has(cursoId)) return;
      // El contratista solo ve los cursos de su programa; el trabajador, cualquiera que no sea de los contratistas.
      if (persona.audiencia === 'contratista' || (ajeno && cursosDelPrograma(ajeno).has(cursoId))) {
        throw errores.cursoNoEncontrado();
      }
    },

    async verificarDisponible(sesion, tipo, cursoId) {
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
    },

    async formatoDisponible(sesion, actividadId) {
      const programa = await programaDe(sesion);
      const { actividades, estados } = await calcular(sesion.trabajadorId, programa);
      const actividad = actividades.find((a) => a.id === actividadId);
      if (!actividad || actividad.tipo !== 'formato' || actividad.formatoId === null) throw errores.actividadNoEncontrada();
      if (estados.find((e) => e.actividadId === actividad.id)?.bloqueada) throw bloqueada(actividades, actividad);
      return { actividadId: actividad.id, formatoId: actividad.formatoId, programaId: programa.id };
    },

    async consultar(persona) {
      const programa = await versionDe(persona, false);
      if (!programa) return null;
      const { actividades, estados, certificado: emitido } = await calcular(persona.trabajadorId, programa);
      return { programa, actividades, estados, certificado: emitido };
    },
  };
}

/** 409 con el nombre de lo que falta: "Primero completa «Evaluación de conocimientos SG-SST»." */
function bloqueada(actividades: readonly Actividad[], actividad: Actividad): AppError {
  const dependencia = actividades.find((a) => a.id === actividad.dependeDe);
  return errores.actividadBloqueada(dependencia?.titulo ?? null);
}
