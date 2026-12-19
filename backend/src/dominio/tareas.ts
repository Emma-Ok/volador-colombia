import { INICIO_AUDIENCIA, RUTA_INDUCCION, audienciaDeTipo, type EventoNotificacion } from '@volador/shared';
import type { AvisoNuevo } from '../puertos/avisos.ts';
import type { NotificacionNueva, ReglaRegistro } from '../puertos/notificaciones.ts';
import type { PersonaAvisable, PlazoPendiente, RecordatorioPendiente, VencimientoPendiente } from '../puertos/tareas.ts';
import { construirNotificaciones, enlaceDePersona, valoresPlantilla, type ValoresEvento } from './notificaciones.ts';

/** `aaaa-mm-dd` → `dd/mm/aaaa`. */
export const fechaCorta = (iso: string) => iso.split('-').reverse().join('/');

export const eventoVencimiento = (v: Pick<VencimientoPendiente, 'vencido'>) =>
  v.vencido ? ('certificado_vencido' as const) : ('certificado_por_vencer' as const);

/** Las mismas claves que consultan las funciones SQL `tareas_*`: con ellas el aviso no se repite. */
const claveRecordatorio = (dia: string, audiencia?: 'induccion') =>
  audiencia ? `recordatorio_pendientes:${audiencia}:${dia}` : `recordatorio_pendientes:${dia}`;
const claveVencimiento = (v: VencimientoPendiente) => `${eventoVencimiento(v)}:${v.certificadoId}`;

const dias = (n: number) => (n === 1 ? '1 día' : `${n} días`);

/** Aviso para la persona: solo el programa y los días (sin cédula ni datos de salud). */
export function avisoRecordatorio(empresaId: string, r: RecordatorioPendiente, dia: string): AvisoNuevo {
  return {
    empresaId,
    trabajadorId: r.trabajadorId,
    evento: 'recordatorio_pendientes',
    clave: claveRecordatorio(dia, r.audiencia),
    dia,
    titulo: 'Tienes actividades pendientes',
    mensaje: `Llevas ${dias(r.dias)} sin avanzar en ${r.programa}. Continúa donde quedaste.`,
    // La inducción (0041) lleva a su sección dentro del recorrido de la persona.
    enlace:
      r.audiencia === 'induccion' ? RUTA_INDUCCION[audienciaDeTipo(r.tipo)] : INICIO_AUDIENCIA[r.audiencia ?? audienciaDeTipo(r.tipo)],
  };
}

const QUE_SIGUE = {
  certificado_por_vencer: {
    trabajador: 'Al vencer se abrirá tu reinducción para renovarlo.',
    contratista: 'Habla con el responsable SST para renovarlo.',
  },
  certificado_vencido: {
    trabajador: 'Ya puedes hacer tu reinducción para renovarlo.',
    contratista: 'Habla con el responsable SST para renovarlo.',
  },
} as const;

export function avisoVencimiento(empresaId: string, v: VencimientoPendiente, dia: string): AvisoNuevo {
  const evento = eventoVencimiento(v);
  const audiencia = audienciaDeTipo(v.tipo);
  const fecha = fechaCorta(v.venceEl);
  const hecho = v.vencido ? `fue válido hasta el ${fecha}` : `vence el ${fecha}`;
  return {
    empresaId,
    trabajadorId: v.trabajadorId,
    evento,
    clave: claveVencimiento(v),
    dia,
    titulo: v.vencido ? 'Tu certificado venció' : 'Tu certificado está por vencer',
    mensaje: `Tu certificado de ${v.programa} ${hecho}. ${QUE_SIGUE[evento][audiencia]}`,
    enlace: INICIO_AUDIENCIA[audiencia],
  };
}

/** Clave del aviso del plazo: una por inscripción (audiencia + ciclo) y evento, la misma que consulta `tareas_plazos`. */
export const clavePlazo = (p: Pick<PlazoPendiente, 'vencido' | 'audiencia' | 'ciclo'>) =>
  `${p.vencido ? 'plazo_vencido' : 'plazo_por_vencer'}:${p.audiencia}:${p.ciclo}`;

function faltan(n: number): string {
  if (n === 0) return 'Hoy es el último día';
  return n === 1 ? 'Te queda 1 día' : `Te quedan ${n} días`;
}

/** Aviso del plazo de la capacitación (0033): solo el programa y la fecha. Nadie queda bloqueado. */
export function avisoPlazo(empresaId: string, p: PlazoPendiente, dia: string): AvisoNuevo {
  const fecha = fechaCorta(p.fechaLimite);
  return {
    empresaId,
    trabajadorId: p.trabajadorId,
    evento: p.vencido ? 'plazo_vencido' : 'plazo_por_vencer',
    clave: clavePlazo(p),
    dia,
    titulo: p.vencido ? 'Tu plazo para la capacitación venció' : 'Tu capacitación está por vencer',
    mensaje: p.vencido
      ? `Tu plazo para terminar ${p.programa} venció el ${fecha}. Termínala lo antes posible.`
      : `${faltan(p.diasRestantes)} para terminar ${p.programa} (fecha límite ${fecha}).`,
    // La inducción (0041) lleva a su propio recorrido; los demás, al de la audiencia de la persona.
    enlace: p.audiencia === 'induccion' ? RUTA_INDUCCION[audienciaDeTipo(p.tipo)] : INICIO_AUDIENCIA[audienciaDeTipo(p.tipo)],
  };
}

interface DatosAvisoPanel {
  readonly persona: PersonaAvisable;
  readonly valores: ValoresEvento;
  readonly entidad: { readonly tipo: string; readonly id: string };
  readonly clave: string;
}

function paraPanel(regla: ReglaRegistro, destinatarios: readonly string[], d: DatosAvisoPanel): NotificacionNueva[] {
  return construirNotificaciones(regla, destinatarios, {
    valores: valoresPlantilla(d.persona, d.valores, regla.parametros),
    enlace: enlaceDePersona(d.persona.trabajadorId, d.persona.tipo),
    entidad: d.entidad,
    clave: d.clave,
  });
}

/** Campana de los administradores: una por persona con la inscripción estancada. */
export function notificacionesRecordatorio(
  regla: ReglaRegistro,
  destinatarios: readonly string[],
  r: RecordatorioPendiente,
  dia: string,
): NotificacionNueva[] {
  const evento: EventoNotificacion = 'inscripcion_estancada';
  return paraPanel(regla, destinatarios, {
    persona: r,
    valores: { programa: r.programa, dias: String(r.dias) },
    entidad: { tipo: 'trabajador', id: r.trabajadorId },
    clave: [evento, r.trabajadorId, r.audiencia, dia].filter(Boolean).join(':'),
  });
}

export function notificacionesVencimiento(
  regla: ReglaRegistro,
  destinatarios: readonly string[],
  v: VencimientoPendiente,
): NotificacionNueva[] {
  return paraPanel(regla, destinatarios, {
    persona: v,
    valores: { programa: v.programa, vence: fechaCorta(v.venceEl) },
    entidad: { tipo: 'certificado', id: v.certificadoId },
    clave: claveVencimiento(v),
  });
}
