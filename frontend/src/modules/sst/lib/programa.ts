import type { Actividad, ActividadFormato, EstadoActividad, EstadoPaso, ProgramaTrabajador, ProgresoPrograma } from '@volador/shared';
import { pasoActual } from '@volador/shared/reglas';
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

/** Pasos que hace el trabajador: todos, salvo la asistencia sin formulario (se registra sola). */
export function esPasoPropio(p: Pick<EstadoPaso, 'paso' | 'conFormulario'>): boolean {
  return p.paso !== 'asistencia' || p.conFormulario === true;
}

/** Resumen de la fila del panel lateral: "Video ✓ · Evaluación pendiente" o "Asistencia registrada". */
export function resumenPasos(pasos: readonly EstadoPaso[], texts: ModuloTexts): string {
  const actual = pasoActual(pasos);
  if (actual === 'completado') return texts.asistenciaRegistrada;
  const partes: string[] = [];
  for (const p of pasos) {
    if (!esPasoPropio(p)) break;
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

/** Vecinas en el recorrido (Anterior / Siguiente); sin vecina (extremo o actividad ajena), `undefined`. */
export function adyacentes(pt: ProgramaTrabajador, id: string) {
  const orden = actividadesEnOrden(pt);
  const index = orden.findIndex((a) => a.id === id);
  return { index, total: orden.length, prev: orden[index - 1], next: orden[index + 1] };
}

/** Destino de "Continuar": lo siguiente que se puede hacer ya (distinto de lo que está abierto) o el certificado. */
export type Destino = { readonly kind: 'actividad'; readonly actividad: Actividad } | { readonly kind: 'certificado' };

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
  const desde = Math.max(
    0,
    orden.findIndex((a) => a.id === abiertaId),
  );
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
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota', year: 'numeric', month: '2-digit', day: '2-digit' }).format(
    momento,
  );
}

/** `aaaa-mm-dd` → `dd/mm/aaaa` (sin pasar por zonas horarias). */
export const fechaLocal = (fecha: string) => fecha.split('-').reverse().join('/');

/** Fecha ISO → "05/12/2026" en la hora de Colombia. */
export function fechaCorta(iso: string): string {
  return new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', day: '2-digit', month: '2-digit', year: 'numeric' }).format(
    new Date(iso),
  );
}

const mismoPaso = (a: EstadoPaso, b: EstadoPaso) => a.paso === b.paso && a.estado === b.estado && a.completadaAt === b.completadaAt;

function mismosPasos(a: EstadoActividad['pasos'], b: EstadoActividad['pasos']): boolean {
  if (a === null || b === null) return a === b;
  return (
    a.length === b.length &&
    a.every((paso, i) => {
      const otro = b[i];
      return otro !== undefined && mismoPaso(paso, otro);
    })
  );
}

/**
 * `true` si el estado de la actividad cambió entre la página (SSR o copia del service worker) y el servidor. Campo a
 * campo: el programa del SSR pasa por zod (claves en el orden del esquema) y el de la isla es el JSON del backend
 * (otro orden), así que `JSON.stringify` los daba siempre distintos y la página se recargaba en bucle.
 */
export function cambioLaActividad(antes: ProgramaTrabajador, ahora: ProgramaTrabajador, actividadId: string | undefined): boolean {
  if (!actividadId) return false;
  const a = estadoDe(antes, actividadId);
  const b = estadoDe(ahora, actividadId);
  const igual = a.estado === b.estado && a.bloqueada === b.bloqueada && a.completadaAt === b.completadaAt && mismosPasos(a.pasos, b.pasos);
  return !igual;
}
