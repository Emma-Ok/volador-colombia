import {
  EVENTOS_NOTIFICACION,
  type ActualizacionRegla,
  type ActualizarReglasPayload,
  type ConteoNotificaciones,
  type EventoNotificacion,
  type EventoSistema,
  type FiltrosNotificaciones,
  type ListaNotificaciones,
  type ReglaNotificacion,
  type ReglasNotificacion,
} from '@volador/shared';
import { ErrorNoEncontrado, ErrorSinPermiso, ErrorValidacion } from '../dominio/errores.ts';
import {
  construirAvisoRefuerzo,
  construirAvisoRestriccionMedica,
  construirAvisoSinImagen,
  construirNotificaciones,
  destinatariosDe,
  enlaceDePersona,
  valoresPlantilla,
  type AvisoRefuerzo,
  type AvisoRestriccionMedica,
  type AvisoSinImagen,
  type EntidadNotificacion,
  type ValoresEvento,
} from '../dominio/notificaciones.ts';
import {
  CATEGORIAS_NOTIFICACION,
  eventosDeCategoria,
  type CategoriaNotificacionValor,
} from '@volador/shared/notificaciones/categorias-reglas';
import { describirError, log } from '../lib/log.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type {
  AdminActivo,
  NotificacionNueva,
  NotificacionesRepository,
  PersonaNotificable,
  ReglaRegistro,
} from '../puertos/notificaciones.ts';
import { json } from './contenidoComun.ts';

export const erroresNotificaciones = {
  noEncontrada: () => new ErrorNoEncontrado('notificacion_no_encontrada', 'Esta notificación no existe.'),
  soloResponsableSst: () =>
    new ErrorSinPermiso('solo_responsable_sst', 'Tu rol es de consulta: solo el responsable SST puede configurar las notificaciones.'),
  reglaNoEncontrada: () => new ErrorNoEncontrado('regla_no_encontrada', 'Esta regla de notificación no existe.'),
  destinatarioInvalido: () =>
    new ErrorValidacion('destinatario_invalido', 'Uno de los administradores elegidos ya no está activo en tu empresa. Recarga la página.'),
};

/** Lo que aporta quien dispara el evento: la persona, lo que hizo y el registro al que se refiere. */
export interface ContextoNotificacion {
  readonly trabajadorId: string;
  readonly valores: ValoresEvento;
  readonly entidad: EntidadNotificacion | null;
  /** Ruta del panel a la que lleva la notificación; sin ella, la ficha de la persona. */
  readonly enlace?: string;
  /** Ancla de la ficha de la persona (`#induccion-titulo`) cuando no se da `enlace`. */
  readonly ancla?: string;
}

/** Puerto de entrada que usan los demás casos de uso. Nunca lanza: si algo falla, lo registra y sigue. */
export interface Notificador {
  notificar(evento: EventoNotificacion, contexto: ContextoNotificacion): Promise<void>;
  /**
   * Un certificado salió sin el logo o sin alguna firma: prioridad alta, a todos los responsables SST activos. No
   * depende de las reglas (no se puede apagar). Nunca lanza.
   */
  avisarSinImagen(aviso: AvisoSinImagen): Promise<void>;
  /** Alertas en un registro de asistencia: a los responsables SST activos, sin las respuestas. Nunca lanza. */
  avisarRefuerzo(aviso: AvisoRefuerzo): Promise<void>;
  /** Aptitud médica que no se puede aprobar: a los responsables SST, sin el concepto. Nunca lanza. */
  avisarRestriccionMedica(aviso: AvisoRestriccionMedica): Promise<void>;
}

/** Sin notificaciones (servicios que se arman sin la bandeja, p. ej. en pruebas aisladas). */
export const notificadorNulo: Notificador = {
  notificar: async () => {},
  avisarSinImagen: async () => {},
  avisarRefuerzo: async () => {},
  avisarRestriccionMedica: async () => {},
};

export interface NotificacionesService extends Notificador {
  /** Bandeja del admin (solo las suyas). */
  listar(admin: AdminSesionActiva, filtros: FiltrosNotificaciones): Promise<ListaNotificaciones>;
  conteo(admin: AdminSesionActiva): Promise<ConteoNotificaciones>;
  /** 404 si no existe o es de otro admin. Devuelve el nuevo conteo. */
  leer(admin: AdminSesionActiva, id: string): Promise<ConteoNotificaciones>;
  leerTodas(admin: AdminSesionActiva): Promise<ConteoNotificaciones>;
  /** Solo rol sst (403 al resto). */
  reglas(admin: AdminSesionActiva): Promise<ReglasNotificacion>;
  /** Solo rol sst; cada regla cambiada va a `audit_log` con antes y después. */
  actualizarReglas(admin: AdminSesionActiva, payload: ActualizarReglasPayload): Promise<ReglasNotificacion>;
}

export interface NotificacionesServiceDeps {
  readonly notificaciones: NotificacionesRepository;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
}

/** Vista de la regla para la API y para el antes/después de la auditoría. */
function aPublica(regla: ReglaRegistro): ReglaNotificacion {
  return {
    id: regla.id,
    evento: regla.evento,
    activa: regla.activa,
    prioridad: regla.prioridad,
    tituloPlantilla: regla.tituloPlantilla,
    mensajePlantilla: regla.mensajePlantilla,
    parametros: regla.parametros,
    destinatarios: regla.destinatarios,
    adminsDestino: [...regla.adminsDestino],
    updatedAt: regla.updatedAt,
  };
}

const ordenEvento = (evento: EventoNotificacion) => EVENTOS_NOTIFICACION.indexOf(evento);

function exigirSst(admin: AdminSesionActiva): void {
  if (admin.rol !== 'sst') throw erroresNotificaciones.soloResponsableSst();
}

/** Contexto común de los casos de uso del servicio. */
function contextoNotificaciones(deps: NotificacionesServiceDeps) {
  const { notificaciones, auditoria, ahora } = deps;

  /** Una regla por evento (crea las que falten, p. ej. en una empresa anterior a la 0028). */
  async function reglasCompletas(empresaId: string): Promise<ReglaRegistro[]> {
    let reglas = await notificaciones.listReglas(empresaId);
    if (reglas.length < EVENTOS_NOTIFICACION.length) {
      await notificaciones.asegurarReglas(empresaId);
      reglas = await notificaciones.listReglas(empresaId);
    }
    return [...reglas].sort((a, b) => ordenEvento(a.evento) - ordenEvento(b.evento));
  }

  async function vistaReglas(admin: AdminSesionActiva): Promise<ReglasNotificacion> {
    const [reglas, admins] = await Promise.all([reglasCompletas(admin.empresaId), notificaciones.listAdminsActivos(admin.empresaId)]);
    return { reglas: reglas.map(aPublica), admins };
  }

  return { notificaciones, auditoria, ahora, reglasCompletas, vistaReglas };
}

type ContextoNotificaciones = ReturnType<typeof contextoNotificaciones>;

async function notificar(ctx: ContextoNotificaciones, evento: EventoNotificacion, contexto: ContextoNotificacion): Promise<void> {
  const { notificaciones } = ctx;
  try {
    const persona = await notificaciones.findPersona(contexto.trabajadorId);
    // No existe, está retirada o es una cuenta de prueba.
    if (!persona) {
      log.info('notificacion_sin_persona', { notificacion: evento });
      return;
    }
    const regla = await notificaciones.findRegla(persona.empresaId, evento);
    if (!regla?.activa) return;
    const destinatarios = destinatariosDe(regla, await notificaciones.listAdminsActivos(persona.empresaId));
    if (destinatarios.length === 0) {
      log.info('notificacion_sin_destinatarios', { notificacion: evento, reglaId: regla.id });
      return;
    }
    await notificaciones.crear(
      construirNotificaciones(regla, destinatarios, {
        valores: valoresPlantilla(persona, contexto.valores, regla.parametros),
        enlace: contexto.enlace ?? `${enlaceDePersona(contexto.trabajadorId, persona.tipo)}${contexto.ancla ?? ''}`,
        entidad: contexto.entidad,
      }),
    );
  } catch (error) {
    // La acción que disparó el evento (firma, certificado, evaluación…) ya ocurrió: la notificación no la deshace.
    log.error('notificacion_fallida', { notificacion: evento, ...describirError(error) });
  }
}

/** Aviso del sistema (sin regla) a los responsables SST de la empresa de la persona. Nunca lanza. */
async function avisarSistema(
  { notificaciones }: ContextoNotificaciones,
  evento: EventoSistema,
  trabajadorId: string,
  construir: (persona: PersonaNotificable, admins: readonly AdminActivo[]) => NotificacionNueva[],
): Promise<void> {
  try {
    const persona = await notificaciones.findPersona(trabajadorId);
    if (!persona) {
      log.info('notificacion_sin_persona', { notificacion: evento });
      return;
    }
    await notificaciones.crear(construir(persona, await notificaciones.listAdminsActivos(persona.empresaId)));
  } catch (error) {
    // Lo que se avisa (certificado emitido, asistencia registrada, soporte subido) ya quedó guardado.
    log.error('notificacion_fallida', { notificacion: evento, ...describirError(error) });
  }
}

async function avisarSinImagen(ctx: ContextoNotificaciones, aviso: AvisoSinImagen): Promise<void> {
  if (aviso.sinCargar.length + aviso.noDisponibles.length === 0) return;
  await avisarSistema(ctx, 'certificado_sin_imagen', aviso.trabajadorId, (p, admins) => construirAvisoSinImagen(p, admins, aviso));
}

/** Valida todas las reglas antes de escribir: los destinatarios específicos deben ser admins activos de la empresa. */
async function validarDestinos(
  ctx: ContextoNotificaciones,
  admin: AdminSesionActiva,
  reglas: readonly ActualizacionRegla[],
): Promise<void> {
  const activos = new Set((await ctx.notificaciones.listAdminsActivos(admin.empresaId)).map((a) => a.id));
  if (reglas.some((r) => r.adminsDestino.some((id) => !activos.has(id)))) throw erroresNotificaciones.destinatarioInvalido();
}

async function actualizarReglas(
  ctx: ContextoNotificaciones,
  admin: AdminSesionActiva,
  payload: ActualizarReglasPayload,
): Promise<ReglasNotificacion> {
  const { notificaciones, auditoria, ahora, reglasCompletas, vistaReglas } = ctx;
  exigirSst(admin);
  await validarDestinos(ctx, admin, payload.reglas);
  const actuales = new Map((await reglasCompletas(admin.empresaId)).map((r) => [r.evento, r]));

  for (const { evento, ...cambios } of payload.reglas) {
    const antes = actuales.get(evento);
    if (!antes) throw erroresNotificaciones.reglaNoEncontrada();
    const despues = await notificaciones.actualizarRegla(admin.empresaId, evento, cambios, ahora().toISOString());
    if (!despues) throw erroresNotificaciones.reglaNoEncontrada();
    await auditoria.registrar({
      adminId: admin.adminId,
      empresaId: admin.empresaId,
      accion: 'notificacion_regla_actualizada',
      entidad: 'notificacion_regla',
      entidadId: despues.id,
      detalle: { evento, antes: json(aPublica(antes)), despues: json(aPublica(despues)) },
    });
  }
  return vistaReglas(admin);
}

/** Contador de cada tab de la bandeja: una consulta por categoría; `otras` es lo que no cae en ninguna. */
async function contarPorCategoria(
  notificaciones: NotificacionesRepository,
  adminId: string,
): Promise<Record<CategoriaNotificacionValor, number>> {
  const conocidas = CATEGORIAS_NOTIFICACION.filter((c) => c !== 'otras');
  const [total, ...conteos] = await Promise.all([
    notificaciones.contarNoLeidas(adminId),
    ...conocidas.map((c) => notificaciones.contarNoLeidas(adminId, eventosDeCategoria(c))),
  ]);
  const porCategoria = Object.fromEntries(conocidas.map((c, i) => [c, conteos[i] ?? 0])) as Record<CategoriaNotificacionValor, number>;
  const clasificadas = conteos.reduce((suma, n) => suma + n, 0);
  return { ...porCategoria, otras: Math.max(0, total - clasificadas) };
}

export function createNotificacionesService(deps: NotificacionesServiceDeps): NotificacionesService {
  const ctx = contextoNotificaciones(deps);
  const { notificaciones, ahora } = ctx;
  const conteo = async (admin: AdminSesionActiva) => ({ noLeidas: await notificaciones.contarNoLeidas(admin.adminId) });

  return {
    notificar: (evento, contexto) => notificar(ctx, evento, contexto),
    avisarSinImagen: (aviso) => avisarSinImagen(ctx, aviso),
    avisarRefuerzo: (aviso) =>
      avisarSistema(ctx, 'asistencia_refuerzo', aviso.trabajadorId, (p, admins) => construirAvisoRefuerzo(p, admins, aviso)),
    avisarRestriccionMedica: (aviso) =>
      avisarSistema(ctx, 'aptitud_medica_restriccion', aviso.trabajadorId, (p, admins) =>
        construirAvisoRestriccionMedica(p, admins, aviso),
      ),

    async listar(admin, filtros) {
      const [{ items, total }, noLeidas, noLeidasPorCategoria] = await Promise.all([
        notificaciones.listar(admin.adminId, filtros),
        notificaciones.contarNoLeidas(admin.adminId),
        contarPorCategoria(notificaciones, admin.adminId),
      ]);
      return { items, total, pagina: filtros.pagina, porPagina: filtros.porPagina, noLeidas, noLeidasPorCategoria };
    },

    conteo,

    async leer(admin, id) {
      if (!(await notificaciones.marcarLeida(admin.adminId, id, ahora().toISOString()))) throw erroresNotificaciones.noEncontrada();
      return conteo(admin);
    },

    async leerTodas(admin) {
      await notificaciones.marcarTodas(admin.adminId, ahora().toISOString());
      return conteo(admin);
    },

    async reglas(admin) {
      exigirSst(admin);
      return ctx.vistaReglas(admin);
    },

    actualizarReglas: (admin, payload) => actualizarReglas(ctx, admin, payload),
  };
}
