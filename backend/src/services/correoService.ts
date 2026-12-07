/**
 * Envío de correo, independiente del proveedor. Hoy: Resend (`RESEND_API_KEY` + `RESEND_FROM`). Sin la clave el
 * servicio queda deshabilitado (`habilitado = false`): el panel lo muestra como "Correo pendiente de configurar" y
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

/** Base64 sin `Buffer` (Workers): por bloques para no desbordar `String.fromCharCode`. */
export function aBase64(bytes: Uint8Array): string {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

/** Escapa texto para insertarlo en el HTML del correo. */
export function escaparHtml(valor: string): string {
  return valor.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);
}

export function crearCorreoResend(
  apiKey: string | undefined,
  remitente: string | undefined,
  fetcher: typeof fetch = fetch,
): CorreoService {
  const clave = apiKey?.trim();
  const from = remitente?.trim();
  if (!clave || !from) return correoDeshabilitado;
  return {
    habilitado: true,
    async enviar(mensaje) {
      const respuesta = await fetcher('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${clave}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          from,
          to: mensaje.para,
          subject: mensaje.asunto,
          text: mensaje.texto,
          html: mensaje.html,
          attachments: (mensaje.adjuntos ?? []).map((a) => ({ filename: a.nombre, content: aBase64(a.contenido) })),
        }),
      });
      if (!respuesta.ok) {
        // Sin destinatarios ni contenido en el log: solo el estado del proveedor.
        throw new Error(`Resend respondió ${respuesta.status}`);
      }
    },
  };
}
