import type {
  Actividad,
  ActividadFormato,
  EstadoActividad,
  EstadoPaso,
  ProgramaTrabajador,
  ProgresoPrograma,
} from '@volador/shared';
import type { DocumentActivity, ModuloTexts } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';
import type { ProgressSummary } from '@modules/sst/services/progress';

/**
 * Funciones puras del recorrido `/sst` sobre el programa que calcula el servidor (`GET /api/sst/programa`).
 * El navegador nunca decide estados: solo ordena, busca y da forma a lo recibido.
 */

/** Actividades en el orden del panel lateral (secciones y actividades ya vienen ordenadas). */
export function actividadesEnOrden(pt: ProgramaTrabajador): readonly Actividad[] {
  return pt.programa.secciones.flatMap((s) => s.actividades);
}

export function buscarActividad(pt: ProgramaTrabajador, id: string): Actividad | undefined {
  return actividadesEnOrden(pt).find((a) => a.id === id);
}

const SIN_ESTADO: EstadoActividad = { actividadId: '', estado: 'pendiente', bloqueada: false, completadaAt: null, pasos: null };

/** Pasos que hace el trabajador (la asistencia se registra sola). */
export type PasoTrabajador = 'video' | 'evaluacion' | 'peligros';

/**
 * Paso en el que se retoma un módulo: el primero sin completar (misma regla que el servidor, que es quien calcula
 * los pasos). `'completado'` si solo falta la asistencia o ya está todo.
 */
export function pasoActual(pasos: readonly EstadoPaso[]): PasoTrabajador | 'completado' {
  for (const p of pasos) {
    if (p.paso === 'asistencia') break;
    if (p.estado !== 'completada') return p.paso;
  }
  return 'completado';
}

/** Resumen de la fila del panel lateral: "Video ✓ · Evaluación pendiente" o "Asistencia registrada". */
export function resumenPasos(pasos: readonly EstadoPaso[], texts: ModuloTexts): string {
  const actual = pasoActual(pasos);
  if (actual === 'completado') return texts.asistenciaRegistrada;
  const partes: string[] = [];
  for (const p of pasos) {
    if (p.paso === 'asistencia') break;
    const nombre = texts.pasos[p.paso];
    if (p.estado === 'completada') partes.push(formatTemplate(texts.pasoListo, { paso: nombre }));
    else {
      partes.push(formatTemplate(p.estado === 'en_progreso' ? texts.pasoEnCurso : texts.pasoPendiente, { paso: nombre }));
      break;
    }
  }
  return partes.join(' · ');
}

export function estadoDe(pt: ProgramaTrabajador, id: string): EstadoActividad {
  return pt.estados.find((e) => e.actividadId === id) ?? { ...SIN_ESTADO, actividadId: id };
}

/** Actividad de la que depende (`dependeDe`) o la de origen de una asistencia. */
export function dependenciaDe(pt: ProgramaTrabajador, actividad: Actividad): Actividad | undefined {
  const id = actividad.tipo === 'asistencia' ? actividad.config.actividadOrigenId : actividad.dependeDe;
  return id ? buscarActividad(pt, id) : undefined;
}

export function resumenDe(progreso: ProgresoPrograma): ProgressSummary {
  return {
    completed: progreso.completadas,
    total: progreso.total,
    percent: progreso.porcentaje,
    isComplete: progreso.certificado.disponible,
  };
}

/** Vecinas en el recorrido (Anterior / Siguiente). */
export function adyacentes(pt: ProgramaTrabajador, id: string) {
  const orden = actividadesEnOrden(pt);
  const index = orden.findIndex((a) => a.id === id);
  return { index, total: orden.length, prev: index > 0 ? orden[index - 1] : undefined, next: orden[index + 1] };
}

/** Destino de "Continuar": lo siguiente que se puede hacer ya (distinto de lo que está abierto) o el certificado. */
export type Destino =
  | { readonly kind: 'actividad'; readonly actividad: Actividad }
  | { readonly kind: 'certificado' };

export function siguienteDestino(pt: ProgramaTrabajador, abiertaId: string | null): Destino | null {
  const hacible = (a: Actividad) => {
    const e = estadoDe(pt, a.id);
    return a.tipo !== 'asistencia' && e.estado !== 'completada' && !e.bloqueada && a.obligatoria;
  };
  const servidor = pt.progreso.siguienteActividadId;
  const sugerida = servidor ? buscarActividad(pt, servidor) : undefined;
  if (sugerida && sugerida.id !== abiertaId && hacible(sugerida)) return { kind: 'actividad', actividad: sugerida };
  // La sugerida es la que está abierta: la siguiente hacible después de ella (y si no, desde el inicio).
  const orden = actividadesEnOrden(pt);
  const desde = Math.max(0, orden.findIndex((a) => a.id === abiertaId));
  const otra = [...orden.slice(desde + 1), ...orden.slice(0, desde)].find((a) => a.id !== abiertaId && hacible(a));
  if (otra) return { kind: 'actividad', actividad: otra };
  return pt.progreso.certificado.disponible ? { kind: 'certificado' } : null;
}

/** Actividades obligatorias que faltan para el certificado. */
export function pendientesObligatorias(pt: ProgramaTrabajador): number {
  return actividadesEnOrden(pt).filter((a) => a.obligatoria && estadoDe(pt, a.id).estado !== 'completada').length;
}

/** Nombre del archivo de una URL (`/docs/sst/x.docx` → `x.docx`). */
function nombreDeArchivo(url: string): string {
  return decodeURIComponent(url.split('/').pop() ?? url);
}

/** Un formato del programa con la forma que esperan los componentes de detalle de la inducción original. */
export function aDocumento(actividad: ActividadFormato): DocumentActivity {
  const { config } = actividad;
  return {
    kind: 'document',
    id: actividad.id,
    code: actividad.codigo ?? '',
    title: actividad.titulo,
    ...(actividad.descripcion ? { description: actividad.descripcion } : {}),
    downloadUrl: config.archivoUrl,
    fileType: config.formato,
    fileSizeBytes: config.peso,
    downloadFileName: config.nombreArchivo ?? nombreDeArchivo(config.archivoUrl),
    requiresSignature: config.requiereFirma,
    meta: {
      ...(config.duracion !== null ? { estimatedMinutes: config.duracion } : {}),
      ...(config.modalidad !== null ? { modality: config.modalidad } : {}),
    },
  };
}

/** Hoy en Colombia, `aaaa-mm-dd` (para comparar con las fechas de vigencia). */
export function hoyBogota(momento: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(momento);
}

/** Fecha ISO → "05/12/2026" en la hora de Colombia. */
export function fechaCorta(iso: string): string {
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    new Date(iso),
  );
}
