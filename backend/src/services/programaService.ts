import {
  TIPOS_ACTIVIDAD_MANUAL,
  type Actividad,
  type EstadoActividad,
  type EstadoActividadValor,
  type Programa,
  type ProgramaTrabajador,
  type ProgresoPrograma,
  type SesionTrabajador,
  type TipoActividad,
} from '@volador/shared';
import { AppError, errores } from '../lib/errors.ts';
import type {
  Certificado,
  CertificadosRepository,
  EvaluacionRepository,
  Intento,
  PeligrosRepository,
  ProgramaEmpresa,
  ProgramasRepository,
  ProgresoRepository,
  RegistroActividad,
} from '../repositories/types.ts';
import type { CertificadoService } from './certificadoService.ts';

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
  /** Por actividad: `progreso_actividad` (verdad de los formatos y enlaces). */
  readonly registros: ReadonlyMap<string, RegistroActividad>;
}

interface Estado {
  readonly estado: EstadoActividadValor;
  readonly completadaAt: string | null;
}

const PENDIENTE: Estado = { estado: 'pendiente', completadaAt: null };

/** Intento aprobado más reciente entre los vigentes. */
export function intentoAprobado(intentos: readonly Intento[] | undefined): Intento | undefined {
  return [...(intentos ?? [])]
    .filter((i) => i.aprobado === true)
    .sort((a, b) => (b.finalizadoAt ?? '').localeCompare(a.finalizadoAt ?? ''))[0];
}

function estadoPropio(actividad: Actividad, fuentes: FuentesLogros): Estado {
  switch (actividad.tipo) {
    case 'formato':
    case 'enlace': {
      const registro = fuentes.registros.get(actividad.id);
      return registro ? { estado: registro.estado, completadaAt: registro.completadaAt } : PENDIENTE;
    }
    case 'video': {
      const video = fuentes.videos.get(actividad.cursoId);
      if (video?.completadoAt) return { estado: 'completada', completadaAt: video.completadoAt };
      return video && video.segundosVistos > 0 ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
    }
    case 'evaluacion': {
      const intentos = fuentes.intentos.get(actividad.cursoId) ?? [];
      const aprobado = intentoAprobado(intentos);
      if (aprobado) return { estado: 'completada', completadaAt: aprobado.finalizadoAt };
      return intentos.length > 0 ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
    }
    case 'peligros': {
      const fecha = fuentes.peligros.get(actividad.cursoId);
      return fecha ? { estado: 'completada', completadaAt: fecha } : PENDIENTE;
    }
    case 'asistencia':
      return PENDIENTE; // se resuelve con su origen
  }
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
    return { actividadId: a.id, estado: propio.estado, completadaAt: propio.completadaAt, bloqueada };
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
  const manuales: readonly TipoActividad[] = TIPOS_ACTIVIDAD_MANUAL;
  const porId = new Map(estados.map((e) => [e.actividadId, e]));
  return actividades.flatMap((a) => {
    const e = porId.get(a.id);
    if (!e || manuales.includes(a.tipo)) return [];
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

export interface ProgramaService {
  /** `GET /api/sst/programa`: calcula, guarda los cambios y emite el certificado si ya completó todo. */
  obtener(sesion: SesionTrabajador): Promise<ProgramaTrabajador>;
  /** Marca como hecho un formato o un enlace (idempotente). 409 si está bloqueado o se completa solo. */
  completar(sesion: SesionTrabajador, actividadId: string): Promise<ProgramaTrabajador>;
  /**
   * Tras un logro automático (video completo, evaluación aprobada, peligros registrados) o un reinicio: guarda el
   * estado y emite el certificado si corresponde. Devuelve el código vigente (o `null`). Sin programa no hace nada.
   */
  sincronizar(trabajadorId: string, empresaId: string): Promise<string | null>;
  /**
   * Actividad de ese tipo y curso en el programa (o `null` si no está). 409 `actividad_bloqueada` si su
   * dependencia no está completa.
   */
  verificarDisponible(sesion: SesionTrabajador, tipo: TipoAutomatico, cursoId: string): Promise<Actividad | null>;
  /** Solo lectura (panel admin). `null` si la empresa no tiene programa activo. */
  consultar(trabajadorId: string, empresaId: string): Promise<CalculoPrograma | null>;
}

export function createProgramaService(deps: ProgramaServiceDeps): ProgramaService {
  const { programas, progreso, evaluacion, peligros, certificados, certificado, ahora } = deps;

  async function leerFuentes(trabajadorId: string, actividades: readonly Actividad[]): Promise<FuentesLogros> {
    const cursosDe = (tipo: TipoAutomatico) => [
      ...new Set(actividades.flatMap((a) => (a.tipo === tipo ? [a.cursoId] : []))),
    ];
    const [registros, videos, intentos, identificaciones] = await Promise.all([
      programas.listProgreso(
        trabajadorId,
        actividades.map((a) => a.id),
      ),
      cursosDe('video').length > 0 ? progreso.listDeTrabajador(trabajadorId, cursosDe('video')) : Promise.resolve([]),
      Promise.all(cursosDe('evaluacion').map(async (c) => [c, await evaluacion.listIntentosVigentes(trabajadorId, c)] as const)),
      Promise.all(cursosDe('peligros').map(async (c) => [c, await peligros.findIdentificacion(trabajadorId, c)] as const)),
    ]);
    return {
      registros: new Map(registros.map((r) => [r.actividadId, r])),
      videos: new Map(videos.map((v) => [v.cursoId, { segundosVistos: v.segundosVistos, completadoAt: v.completadoAt }])),
      intentos: new Map(intentos),
      peligros: new Map(identificaciones.flatMap(([c, i]) => (i ? [[c, i.createdAt] as const] : []))),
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

  async function programaDe(empresaId: string): Promise<ProgramaEmpresa> {
    const programa = await programas.findActivoDeEmpresa(empresaId);
    if (!programa) throw errores.programaNoEncontrado();
    return programa;
  }

  /** Persiste los logros automáticos y emite el certificado al completar todas las obligatorias. */
  async function sincronizarPrograma(trabajadorId: string, programa: ProgramaEmpresa): Promise<ProgramaTrabajador> {
    const { actividades, fuentes, estados, certificado: emitido } = await calcular(trabajadorId, programa);
    const cambios = cambiosPorPersistir(trabajadorId, actividades, estados, fuentes.registros);
    if (cambios.length > 0) await programas.guardarProgreso(cambios);

    let vigente = emitido;
    if (!emitido && programaCompleto(actividades, estados)) vigente = await emitir(trabajadorId, programa, actividades, fuentes);
    const { empresaId: _empresa, ...publico } = programa;
    return { programa: publico, estados, progreso: calcularProgreso(actividades, estados, vigente) };
  }

  async function emitir(
    trabajadorId: string,
    programa: ProgramaEmpresa,
    actividades: readonly Actividad[],
    fuentes: FuentesLogros,
  ): Promise<Certificado | null> {
    // El snapshot lleva el puntaje de la evaluación del programa (la primera).
    const evaluacionDelPrograma = actividades.find((a) => a.tipo === 'evaluacion');
    const aprobado = evaluacionDelPrograma && intentoAprobado(fuentes.intentos.get(evaluacionDelPrograma.cursoId));
    if (!evaluacionDelPrograma || !aprobado || aprobado.puntaje === null || aprobado.total === null) {
      console.error(`[programa] ${programa.id}: completo, pero sin evaluación aprobada para el certificado`);
      return null;
    }
    return certificado.emitir({
      trabajadorId,
      programa: { id: programa.id, nombre: programa.nombre, proyecto: programa.proyecto },
      cursoId: evaluacionDelPrograma.cursoId,
      intento: { id: aprobado.id, puntaje: aprobado.puntaje, total: aprobado.total },
      requierePeligros: actividades.some((a) => a.tipo === 'peligros'),
    });
  }

  return {
    async obtener(sesion) {
      return sincronizarPrograma(sesion.trabajadorId, await programaDe(sesion.empresaId));
    },

    async completar(sesion, actividadId) {
      const programa = await programaDe(sesion.empresaId);
      const { actividades, estados } = await calcular(sesion.trabajadorId, programa);
      const actividad = actividades.find((a) => a.id === actividadId);
      // Una actividad de otro programa (u otra empresa) responde igual que una inexistente.
      if (!actividad) throw errores.actividadNoEncontrada();
      const manuales: readonly TipoActividad[] = TIPOS_ACTIVIDAD_MANUAL;
      if (!manuales.includes(actividad.tipo)) throw errores.actividadAutomatica();
      const estado = estados.find((e) => e.actividadId === actividad.id);
      if (estado?.bloqueada) throw bloqueada(actividades, actividad);
      if (estado?.estado !== 'completada') {
        await programas.guardarProgreso([
          { trabajadorId: sesion.trabajadorId, actividadId: actividad.id, estado: 'completada', completadaAt: ahora().toISOString() },
        ]);
      }
      return sincronizarPrograma(sesion.trabajadorId, programa);
    },

    async sincronizar(trabajadorId, empresaId) {
      const programa = await programas.findActivoDeEmpresa(empresaId);
      if (!programa) return null;
      return (await sincronizarPrograma(trabajadorId, programa)).progreso.certificado.codigo;
    },

    async verificarDisponible(sesion, tipo, cursoId) {
      const programa = await programas.findActivoDeEmpresa(sesion.empresaId);
      if (!programa) return null;
      const { actividades, estados } = await calcular(sesion.trabajadorId, programa);
      const actividad = actividades.find((a) => a.tipo === tipo && 'cursoId' in a && a.cursoId === cursoId);
      if (!actividad) return null;
      if (estados.find((e) => e.actividadId === actividad.id)?.bloqueada) throw bloqueada(actividades, actividad);
      return actividad;
    },

    async consultar(trabajadorId, empresaId) {
      const programa = await programas.findActivoDeEmpresa(empresaId);
      if (!programa) return null;
      const { actividades, estados, certificado: emitido } = await calcular(trabajadorId, programa);
      return { programa, actividades, estados, certificado: emitido };
    },
  };
}

/** 409 con el nombre de lo que falta: "Primero completa «Evaluación de conocimientos SG-SST»." */
function bloqueada(actividades: readonly Actividad[], actividad: Actividad): AppError {
  const dependencia = actividades.find((a) => a.id === actividad.dependeDe);
  return errores.actividadBloqueada(dependencia?.titulo ?? null);
}
