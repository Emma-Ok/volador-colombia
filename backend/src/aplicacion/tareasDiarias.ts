/**
 * Tarea diaria (cron de las 7:00 a. m. de Bogotá): avisos de vencimiento, reinducciones y recordatorios de pendientes.
 * Idempotente: se puede repetir el mismo día sin duplicar avisos ni abrir dos ciclos.
 */
import { PLAZOS_POR_DEFECTO, diasEstancada, type EventoNotificacion } from '@volador/shared';
import { fechaBogota } from '../dominio/certificados.ts';
import { destinatariosDe } from '../dominio/notificaciones.ts';
import {
  avisoPlazo,
  avisoRecordatorio,
  avisoVencimiento,
  eventoVencimiento,
  notificacionesRecordatorio,
  notificacionesVencimiento,
} from '../dominio/tareas.ts';
import { describirError, log } from '../lib/log.ts';
import type { AvisosRepository } from '../puertos/avisos.ts';
import type { NotificacionesRepository, ReglaRegistro } from '../puertos/notificaciones.ts';
import type { PlazosRepository } from '../puertos/plazos.ts';
import type { TareasRepository } from '../puertos/tareas.ts';
import type { VacunasService } from './vacunas.ts';

export interface ResumenTareas {
  readonly vencimientos: number;
  readonly reinducciones: number;
  readonly recordatorios: number;
  /** Avisos del plazo de la capacitación por vencer o vencido (0033; solo a la persona). */
  readonly plazos: number;
  /** Avisos de dosis de vacuna atrasadas (0037; solo al contratista). */
  readonly vacunas: number;
  /** Empresas en las que algo falló (las demás siguen; se reintenta al día siguiente). */
  readonly fallidas: number;
}

export interface TareasDiariasService {
  ejecutar(): Promise<ResumenTareas>;
}

export interface TareasDiariasDeps {
  readonly tareas: TareasRepository;
  readonly plazos: Pick<PlazosRepository, 'find'>;
  readonly avisos: Pick<AvisosRepository, 'crear'>;
  readonly notificaciones: Pick<NotificacionesRepository, 'listReglas' | 'asegurarReglas' | 'listAdminsActivos' | 'crear'>;
  readonly vacunas: Pick<VacunasService, 'avisarAtrasadas'>;
  readonly ahora: () => Date;
}

/** Regla de cada evento con sus destinatarios: se leen una vez por empresa, no por persona. */
async function panelDe(deps: TareasDiariasDeps, empresaId: string) {
  await deps.notificaciones.asegurarReglas(empresaId);
  const [reglas, admins] = await Promise.all([deps.notificaciones.listReglas(empresaId), deps.notificaciones.listAdminsActivos(empresaId)]);
  const porEvento = new Map(reglas.map((r) => [r.evento, r]));
  return {
    regla: (evento: EventoNotificacion) => porEvento.get(evento) ?? null,
    /** Vacío si la regla está apagada: la campana calla, pero el aviso a la persona sale igual. */
    destinatarios: (regla: ReglaRegistro | null) => (regla?.activa ? destinatariosDe(regla, admins) : []),
  };
}

type Panel = Awaited<ReturnType<typeof panelDe>>;

/** La campana va primero y el aviso a la persona al final: es la marca de "ya avisado" que consulta la próxima corrida. */
async function avisarVencimientos(deps: TareasDiariasDeps, panel: Panel, empresaId: string, hoy: string, diasAviso: number) {
  const pendientes = await deps.tareas.vencimientos(empresaId, hoy, diasAviso);
  await deps.notificaciones.crear(
    pendientes.flatMap((v) => {
      const regla = panel.regla(eventoVencimiento(v));
      return regla ? notificacionesVencimiento(regla, panel.destinatarios(regla), v) : [];
    }),
  );
  await deps.avisos.crear(pendientes.map((v) => avisoVencimiento(empresaId, v, hoy)));
  return pendientes.length;
}

async function avisarPendientes(deps: TareasDiariasDeps, panel: Panel, empresaId: string, hoy: string, cadaDias: number) {
  const regla = panel.regla('inscripcion_estancada');
  const dias = regla ? diasEstancada(regla.parametros) : PLAZOS_POR_DEFECTO.diasSinAvance;
  const pendientes = await deps.tareas.recordatorios(empresaId, hoy, dias, cadaDias);
  if (regla) {
    const destinatarios = panel.destinatarios(regla);
    await deps.notificaciones.crear(pendientes.flatMap((r) => notificacionesRecordatorio(regla, destinatarios, r, hoy)));
  }
  await deps.avisos.crear(pendientes.map((r) => avisoRecordatorio(empresaId, r, hoy)));
  return pendientes.length;
}

/** Solo a la persona (decisión: sin correo ni campana); el panel los ve en el resumen y en la lista filtrada. */
async function avisarPlazos(deps: TareasDiariasDeps, empresaId: string, hoy: string) {
  const pendientes = await deps.tareas.plazos(empresaId, hoy);
  await deps.avisos.crear(pendientes.map((p) => avisoPlazo(empresaId, p, hoy)));
  return pendientes.length;
}

async function tareasDeEmpresa(deps: TareasDiariasDeps, empresaId: string, hoy: string) {
  const [panel, ajustes] = await Promise.all([panelDe(deps, empresaId), deps.plazos.find(empresaId)]);
  const { avisoVencimientoDias, repetirCadaDias } = ajustes ?? PLAZOS_POR_DEFECTO;
  // Antes de abrir el ciclo: después, el certificado vencido ya no es el del ciclo actual.
  const vencimientos = await avisarVencimientos(deps, panel, empresaId, hoy, avisoVencimientoDias);
  const reinducciones = await deps.tareas.abrirReinducciones(empresaId, hoy);
  const recordatorios = await avisarPendientes(deps, panel, empresaId, hoy, repetirCadaDias);
  const plazos = await avisarPlazos(deps, empresaId, hoy);
  const vacunas = await deps.vacunas.avisarAtrasadas(empresaId);
  return { vencimientos, reinducciones, recordatorios, plazos, vacunas };
}

export function createTareasDiariasService(deps: TareasDiariasDeps): TareasDiariasService {
  return {
    async ejecutar() {
      const hoy = fechaBogota(deps.ahora());
      await deps.tareas.fijarVencimientos();
      const total = { vencimientos: 0, reinducciones: 0, recordatorios: 0, plazos: 0, vacunas: 0, fallidas: 0 };
      for (const empresaId of await deps.tareas.listEmpresas()) {
        try {
          const hecho = await tareasDeEmpresa(deps, empresaId, hoy);
          total.vencimientos += hecho.vencimientos;
          total.reinducciones += hecho.reinducciones;
          total.recordatorios += hecho.recordatorios;
          total.plazos += hecho.plazos;
          total.vacunas += hecho.vacunas;
        } catch (error) {
          // Una empresa con problemas no deja sin avisos a las demás; lo pendiente sale en la próxima corrida.
          total.fallidas += 1;
          log.error('tareas_diarias_empresa_fallida', { empresaId, ...describirError(error) });
        }
      }
      log.info('tareas_diarias', { hoy, ...total });
      return total;
    },
  };
}
