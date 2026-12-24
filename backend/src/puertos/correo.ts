/**
 * Envío de correo, independiente del proveedor. Hoy: Resend (`RESEND_API_KEY` + `RESEND_FROM`), solo con
 * `EMAIL_ENABLED="true"`. Si falta algo, el servicio queda deshabilitado (`habilitado = false`): el panel lo muestra como "Correo pendiente de configurar" y
 * deja solo la descarga.
 */
export interface AdjuntoCorreo {
  readonly nombre: string;
  readonly contenido: Uint8Array;
}

export interface MensajeCorreo {
  readonly para: readonly string[];
  readonly asunto: string;
  readonly texto: string;
  readonly html: string;
  readonly adjuntos?: readonly AdjuntoCorreo[];
}

export interface CorreoService {
  readonly habilitado: boolean;
  /** Lanza un error si el proveedor rechaza el envío (o si está deshabilitado). */
  enviar(mensaje: MensajeCorreo): Promise<void>;
}

export const correoDeshabilitado: CorreoService = {
  habilitado: false,
  async enviar() {
    throw new Error('correo deshabilitado');
  },
};
