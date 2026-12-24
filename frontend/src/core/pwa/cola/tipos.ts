import type { ApiResult, ErrorApi } from '@core/api/cliente';

/**
 * Cola de escritura sin conexión: lo que la persona envió sin señal (formatos, respuestas, subidas…) se guarda en
 * el celular (IndexedDB) y se envía solo al volver la red. Genérica: los módulos ponen qué se envía (`datos`) y
 * cómo (`Ejecutor`).
 */
export interface DatosPendiente {
  readonly tipo: string;
}

export interface Pendiente<D extends DatosPendiente = DatosPendiente> {
  /** UUID. Es la clave de idempotencia del envío (la misma en cada reintento). */
  readonly id: string;
  /** Identidad lógica (`formato:<actividad>`): una sola pendiente por `ref` (no se duplica un envío). */
  readonly ref: string;
  /** `trabajadorId` de quien lo envió: nunca se manda con la sesión de otra persona. */
  readonly dueno: string;
  /** Texto para la persona ("Formato SST-FOR-057"). */
  readonly etiqueta: string;
  /** Epoch ms. */
  readonly creado: number;
  /** Reintentos fallidos (sin red o falla del servidor). */
  readonly intentos: number;
  /** No antes de este momento (epoch ms): espera creciente entre reintentos. */
  readonly proximoIntento: number;
  /**
   * El servidor lo rechazó (validación, bloqueada…). Ya no sale solo, pero no se borra: la persona ve el motivo y
   * decide si lo reintenta, lo corrige (un envío nuevo con la misma `ref` lo reemplaza) o lo quita.
   */
  readonly rechazo?: ErrorApi;
  readonly datos: D;
}

/** Dónde vive la cola (IndexedDB en el navegador; memoria en las pruebas). */
export interface AlmacenCola<D extends DatosPendiente = DatosPendiente> {
  todos(): Promise<Pendiente<D>[]>;
  guardar(pendiente: Pendiente<D>): Promise<void>;
  borrar(id: string): Promise<void>;
  vaciar(): Promise<void>;
  /** `trabajadorId` de la sesión con la que se encola (lo fija el login). */
  leerDueno(): Promise<string | null>;
  guardarDueno(dueno: string | null): Promise<void>;
}

/** Envía una pendiente (con `pendiente.id` como clave de idempotencia si la ruta la acepta). */
export type Ejecutor<D extends DatosPendiente> = (pendiente: Pendiente<D>) => Promise<ApiResult<unknown>>;

/** `true` si el error dice que el servidor ya lo tenía (p. ej. 409 `formato_enviado`): cuenta como enviado. */
export type EsDuplicado<D extends DatosPendiente> = (pendiente: Pendiente<D>, error: ErrorApi) => boolean;

export type Desenlace<D extends DatosPendiente = DatosPendiente> =
  | { readonly tipo: 'enviado'; readonly pendiente: Pendiente<D>; readonly data: unknown }
  /** El servidor ya lo tenía (un reintento de algo que sí llegó): sale de la cola. */
  | { readonly tipo: 'ya_enviado'; readonly pendiente: Pendiente<D> }
  /** El servidor lo rechazó (validación, bloqueada…): queda guardado con su `rechazo` y se avisa con su mensaje. */
  | { readonly tipo: 'rechazado'; readonly pendiente: Pendiente<D>; readonly error: ErrorApi }
  /** Era de otra persona (otra sesión en el mismo celular): se borra sin enviarse. */
  | { readonly tipo: 'descartado'; readonly pendiente: Pendiente<D> };

export interface ResumenProceso<D extends DatosPendiente = DatosPendiente> {
  readonly desenlaces: readonly Desenlace<D>[];
  /** Por qué se cortó la vuelta: sin red (se reintenta después) o sin sesión (hay que ingresar). */
  readonly detenido: 'sin_red' | 'sin_sesion' | null;
}
