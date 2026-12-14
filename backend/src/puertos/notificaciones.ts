import type {
  AdminDestino,
  DestinatariosNotificacion,
  EventoNotificacion,
  EventoSistema,
  FiltrosNotificaciones,
  Notificacion,
  ParametrosNotificacion,
  PrioridadNotificacion,
} from '@volador/shared';

/** Regla de un evento en una empresa (`notificacion_reglas`). */
export interface ReglaRegistro {
  readonly id: string;
  readonly empresaId: string;
  readonly evento: EventoNotificacion;
  readonly activa: boolean;
  readonly prioridad: PrioridadNotificacion;
  readonly tituloPlantilla: string;
  readonly mensajePlantilla: string;
  readonly parametros: ParametrosNotificacion;
  readonly destinatarios: DestinatariosNotificacion;
  readonly adminsDestino: readonly string[];
  readonly updatedAt: string;
}

/** Lo que el panel puede cambiar de una regla. */
export type CambiosRegla = Pick<
  ReglaRegistro,
  'activa' | 'prioridad' | 'tituloPlantilla' | 'mensajePlantilla' | 'parametros' | 'destinatarios' | 'adminsDestino'
>;

/** Una fila de la bandeja por destinatario, con el texto ya renderizado. */
export interface NotificacionNueva {
  readonly empresaId: string;
  readonly adminId: string;
  /** `null` en los avisos del sistema (no tienen regla). */
  readonly reglaId: string | null;
  readonly evento: EventoNotificacion | EventoSistema;
  readonly prioridad: PrioridadNotificacion;
  readonly titulo: string;
  readonly mensaje: string;
  readonly enlace: string | null;
  readonly entidadTipo: string | null;
  readonly entidadId: string | null;
  /** Con clave, la misma notificación no se repite para el mismo admin (tareas diarias). */
  readonly clave?: string | undefined;
}

/** Datos de la persona que se pueden poner en una notificación (sin cédula ni datos de salud). */
export interface PersonaNotificable {
  readonly empresaId: string;
  readonly nombre: string;
  readonly sede: string | null;
  /** 'Trabajador' | 'Contratista': decide a qué ficha del panel lleva el enlace. */
  readonly tipo: string | null;
}

/** Admin activo de la empresa, con su rol (los destinatarios se eligen entre ellos). */
export type AdminActivo = AdminDestino;

export interface NotificacionesRepository {
  findRegla(empresaId: string, evento: EventoNotificacion): Promise<ReglaRegistro | null>;
  listReglas(empresaId: string): Promise<ReglaRegistro[]>;
  /** Actualiza la regla del evento en la empresa; `null` si no existe. */
  actualizarRegla(empresaId: string, evento: EventoNotificacion, cambios: CambiosRegla, updatedAt: string): Promise<ReglaRegistro | null>;
  /** Crea las reglas por defecto que falten (idempotente). */
  asegurarReglas(empresaId: string): Promise<void>;
  listAdminsActivos(empresaId: string): Promise<AdminActivo[]>;
  /** `null` si no existe, está retirada o es una cuenta de prueba: no genera notificaciones. */
  findPersona(trabajadorId: string): Promise<PersonaNotificable | null>;
  crear(filas: readonly NotificacionNueva[]): Promise<void>;
  /** Bandeja del admin (más recientes primero) y el total con esos filtros (`categoria` incluida). */
  listar(adminId: string, filtros: FiltrosNotificaciones): Promise<{ readonly items: Notificacion[]; readonly total: number }>;
  /** No leídas del admin; con `eventos`, solo las de esos eventos (contador de un tab de la bandeja). */
  contarNoLeidas(adminId: string, eventos?: readonly string[]): Promise<number>;
  /** `false` si no existe o es de otro admin. Marcar una ya leída no cambia su fecha. */
  marcarLeida(adminId: string, id: string, momento: string): Promise<boolean>;
  /** Cuántas marcó. */
  marcarTodas(adminId: string, momento: string): Promise<number>;
}
