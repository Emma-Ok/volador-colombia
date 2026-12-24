import {
  TIPOS_ACTIVIDAD_MANUAL,
  reglasDeActividad,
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
  type ProgresoPrograma,
  type ReglaRequisito,
  type TipoActividad,
} from '@volador/shared';
import type { RequisitoRegistro } from '../puertos/contratistas.ts';
import type { RegistroActividad } from '../puertos/programa.ts';
import type { Certificado } from '../puertos/certificados.ts';
import type { Intento } from '../puertos/evaluacion.ts';

// ── Lógica pura (sin E/S): el servidor decide el estado de cada actividad ────────────────────────────────────

/** Actividades en el orden del programa (sección y luego actividad). */
export function actividadesEnOrden(programa: Programa): Actividad[] {
  return [...programa.secciones].sort((a, b) => a.orden - b.orden).flatMap((s) => [...s.actividades].sort((a, b) => a.orden - b.orden));
}

/** Evidencia de los logros que el trabajador no marca a mano (se lee de las tablas de cada servicio). */
export interface FuentesLogros {
  /** Por curso: video (`progreso_video`). */
  readonly videos: ReadonlyMap<
    string,
    { readonly segundosVistos: number; readonly completadoAt: string | null; readonly porcentaje?: number }
  >;
  /** Por curso: intentos vigentes (no archivados). */
  readonly intentos: ReadonlyMap<string, readonly Intento[]>;
  /** Por curso: fecha de la identificación de peligros. */
  readonly peligros: ReadonlyMap<string, string>;
  /** Por actividad: `progreso_actividad` (verdad de los formatos de descarga y los enlaces). */
  readonly registros: ReadonlyMap<string, RegistroActividad>;
  /** Por formato digital: fecha de envío (`formatos_respuestas`). */
  readonly formatos: ReadonlyMap<string, string>;
  /** Por actividad: fecha de la respuesta válida del formulario de asistencia (0034), del ciclo actual. */
  readonly asistencias?: ReadonlyMap<string, string>;
  /** Contratistas (0013): estado de cada requisito documental (`contratista_requisitos`). */
  readonly requisitos?: ReadonlyMap<RequisitoContratista, Pick<RequisitoRegistro, 'estado' | 'updatedAt'>>;
}

/** El contratista ya hizo su parte: lo subió, declaró que no lo tiene o ya está aprobado. */
const REQUISITO_HECHO: ReadonlySet<EstadoRequisito> = new Set(['enviado', 'no_posee', 'aprobado']);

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

/** Reglas de los requisitos documentales de esas actividades, en orden. */
export function reglasDeDocumentos(actividades: readonly Actividad[]): readonly ReglaRequisito[] {
  return actividades.flatMap((a) => (a.tipo === 'documento' ? reglasDeActividad(a.config) : []));
}

/**
 * Documento del contratista: completo cuando todos sus requisitos (uno, o las tres vacunas) están enviados, con
 * novedad o aprobados; un rechazo (o una vacuna atrasada o sin la primera dosis) lo deja en progreso.
 */
function estadoDocumento(actividad: ActividadDocumento, fuentes: FuentesLogros): Estado {
  const registros = requisitosDeActividad(actividad.config).map((r) => fuentes.requisitos?.get(r));
  if (registros.every((r) => r !== undefined && REQUISITO_HECHO.has(r.estado))) {
    return { estado: 'completada', completadaAt: masReciente(registros.map((r) => r?.updatedAt ?? null)) };
  }
  return registros.some((r) => r !== undefined) ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
}

function estadoPeligros(cursoId: string, fuentes: FuentesLogros): Estado {
  const fecha = fuentes.peligros.get(cursoId);
  return fecha ? { estado: 'completada', completadaAt: fecha } : PENDIENTE;
}

function estadoAsistencia(actividadId: string, fuentes: FuentesLogros): Estado {
  const fecha = fuentes.asistencias?.get(actividadId);
  return fecha ? { estado: 'completada', completadaAt: fecha } : PENDIENTE;
}

/** Fecha más reciente (ISO) de una lista; las fechas ISO de la base se comparan como texto. */
function masReciente(fechas: readonly (string | null)[]): string | null {
  return fechas.reduce<string | null>((max, f) => (f !== null && (max === null || f > max) ? f : max), null);
}

/**
 * Pasos de un módulo en orden: video → evaluación (si la tiene) → peligros (si los tiene) → asistencia. Cada paso
 * sale de su tabla (`progreso_video`, `intentos`, `identificaciones_peligros`); la asistencia queda registrada sola,
 * con la fecha del último paso, cuando todos los anteriores están completos. Si el módulo lleva formulario (0034), la
 * asistencia va justo después del video y la registra la persona (`asistencia_respuestas`).
 */
export function pasosModulo(modulo: ActividadModulo, fuentes: FuentesLogros): EstadoPaso[] {
  const pasos: EstadoPaso[] = [{ paso: 'video', ...estadoVideo(modulo.cursoId, fuentes) }];
  const conFormulario = modulo.config.formularioAsistencia === true;
  if (conFormulario) pasos.push({ paso: 'asistencia', conFormulario, ...estadoAsistencia(modulo.id, fuentes) });
  if (modulo.config.evaluacion) pasos.push({ paso: 'evaluacion', ...estadoEvaluacion(modulo.cursoId, fuentes) });
  if (modulo.config.peligros) pasos.push({ paso: 'peligros', ...estadoPeligros(modulo.cursoId, fuentes) });
  if (conFormulario) return pasos;
  const completos = pasos.every((p) => p.estado === 'completada');
  pasos.push(
    completos
      ? { paso: 'asistencia', estado: 'completada', completadaAt: masReciente(pasos.map((p) => p.completadaAt)) }
      : { paso: 'asistencia', ...PENDIENTE },
  );
  return pasos;
}

/** Estado del módulo: completo con todos sus pasos (fecha del último); en progreso si alguno avanzó. */
function estadoDeModulo(pasos: readonly EstadoPaso[]): Estado {
  if (pasos.every((p) => p.estado === 'completada')) {
    return { estado: 'completada', completadaAt: masReciente(pasos.map((p) => p.completadaAt)) };
  }
  return pasos.some((p) => p.estado !== 'pendiente') ? { estado: 'en_progreso', completadaAt: null } : PENDIENTE;
}

/** Curso de la evaluación del programa (la primera evaluación, suelta o dentro de un módulo): da el puntaje. */
export function actividadDeEvaluacion(actividades: readonly Actividad[]): ConCurso | undefined {
  return actividades.find((a): a is ConCurso => a.tipo === 'evaluacion' || (a.tipo === 'modulo' && a.config.evaluacion));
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
    const bloqueada = propio.estado !== 'completada' && a.dependeDe !== null && propios.get(a.dependeDe)?.estado !== 'completada';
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

/** Cursos que el programa usa (actividades sueltas y módulos). */
export function cursosDelPrograma(programa: Programa): Set<string> {
  return new Set(actividadesEnOrden(programa).flatMap((a) => ('cursoId' in a ? [a.cursoId] : [])));
}
