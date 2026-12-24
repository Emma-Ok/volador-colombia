import { correoDeshabilitado } from '../../puertos/correo.ts';
import type { CorreoService } from '../../puertos/correo.ts';
/** Base64 sin `Buffer` (Workers): por bloques para no desbordar `String.fromCharCode`. */
export function aBase64(bytes: Uint8Array): string {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCodePoint(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

export interface ConfigCorreo {
  /** `EMAIL_ENABLED`: solo `"true"` exacto enciende el correo. */
  readonly interruptor: string | undefined;
  readonly apiKey: string | undefined;
  readonly remitente: string | undefined;
}

/** Correo por Resend. Apagado salvo que estén las tres cosas: cargar los secretos no basta para empezar a enviar. */
export function crearCorreoResend({ interruptor, apiKey, remitente }: ConfigCorreo, fetcher: typeof fetch = fetch): CorreoService {
  const clave = apiKey?.trim();
  const from = remitente?.trim();
  if (interruptor !== 'true' || !clave || !from) return correoDeshabilitado;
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
