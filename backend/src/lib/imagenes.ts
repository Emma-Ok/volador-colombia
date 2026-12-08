import { describirError, log } from './log.ts';

/** Tope de tamaño de una imagen del certificado (logo o firma). */
const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Descarga una imagen del certificado (`empresas.logo_url`, `firma_*_url`). Solo https (http en localhost para
 * desarrollo), 5 s de tiempo máximo y 2 MB. Ante cualquier fallo devuelve `null`: el certificado se emite igual,
 * con el nombre de la empresa en lugar del logo o solo el nombre del firmante.
 */
export async function cargarImagenRemota(url: string): Promise<Uint8Array | null> {
  try {
    const destino = new URL(url);
    const local = destino.hostname === 'localhost' || destino.hostname === '127.0.0.1';
    if (destino.protocol !== 'https:' && !(local && destino.protocol === 'http:')) return null;
    const respuesta = await fetch(destino, { signal: AbortSignal.timeout(5000), redirect: 'follow' });
    if (!respuesta.ok) return null;
    const contenido = new Uint8Array(await respuesta.arrayBuffer());
    return contenido.byteLength > 0 && contenido.byteLength <= MAX_BYTES ? contenido : null;
  } catch (error) {
    log.warn('certificado_imagen_no_descargada', { url, ...describirError(error) });
    return null;
  }
}
