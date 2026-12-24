import type { DetalleStream, StreamCliente } from '../../puertos/stream.ts';
import { recordar, type Memoria } from './memoria.ts';

/** Vida del estado de un video en proceso: la lista del panel no consulta la API de Stream en cada carga. */
export const VIDA_DETALLE_MS = 30_000;

/** `detalle(uid, { reciente: true })` acepta la última respuesta guardada; sin la opción pregunta siempre a Stream. */
export function streamConCache(stream: StreamCliente | null, memoria: Memoria<DetalleStream>): StreamCliente | null {
  if (!stream) return null;
  return {
    crearSubida: (input) => stream.crearSubida(input),
    async detalle(uid, opciones) {
      if (opciones?.reciente) return recordar(memoria, uid, () => stream.detalle(uid));
      const detalle = await stream.detalle(uid);
      if (detalle) memoria.guardar(uid, detalle);
      return detalle;
    },
  };
}
