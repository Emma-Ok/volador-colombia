
/** Manifiesto HLS público de un video de Stream (reproductor propio con hls.js o HLS nativo). */
export function urlHlsStream(codigoCliente: string, streamId: string): string {
  return `https://${codigoCliente}.cloudflarestream.com/${streamId}/manifest/video.m3u8`;
}
