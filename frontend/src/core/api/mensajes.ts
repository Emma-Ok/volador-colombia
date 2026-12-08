import type { CodigoCliente, ErrorApi } from './cliente';

/**
 * Catálogo de mensajes por `codigo` para lo que el servidor no explica: los errores del propio cliente (sin red,
 * tiempo agotado, cancelado, respuesta ilegible). El servidor ya manda su `mensaje` en español y ese se muestra tal
 * cual; cada pantalla puede reemplazar el de un código (`porCodigo`) o dar su texto de respaldo (`respaldo`), que
 * es lo que se mostraba antes en cada caso.
 */
export const MENSAJES_CLIENTE: Readonly<Record<CodigoCliente, string>> = {
  sin_red: 'No hay conexión con el servidor. Revisa tu señal e intenta de nuevo.',
  tiempo_agotado: 'No hay conexión con el servidor. Revisa tu señal e intenta de nuevo.',
  cancelado: 'Se canceló la solicitud.',
  respuesta_invalida: 'No pudimos procesar la respuesta del servidor. Intenta de nuevo.',
};

export interface TextosDeError {
  /** Texto de la pantalla cuando no hay mensaje del servidor (sin red, tiempo agotado, respuesta ilegible). */
  readonly respaldo?: string;
  /** Texto propio de la pantalla para un código (gana sobre el del servidor). */
  readonly porCodigo?: Readonly<Partial<Record<string, string>>>;
}

function esCodigoCliente(codigo: string): codigo is CodigoCliente {
  return codigo in MENSAJES_CLIENTE;
}

/** Mensaje para la persona: el de la pantalla para ese código, el del servidor, el respaldo o el del catálogo. */
export function mensajeDeError(error: ErrorApi, textos: TextosDeError = {}): string {
  const propio = textos.porCodigo?.[error.codigo];
  if (propio) return propio;
  if (error.status !== 0 && error.mensaje) return error.mensaje;
  if (textos.respaldo) return textos.respaldo;
  return esCodigoCliente(error.codigo) ? MENSAJES_CLIENTE[error.codigo] : MENSAJES_CLIENTE.respuesta_invalida;
}
