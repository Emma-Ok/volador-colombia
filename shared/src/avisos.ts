/**
 * Bandeja del trabajador y del contratista (0032): recordatorios y vencimientos de su certificado. Solo las suyas; el
 * texto llega armado desde el servidor. En el navegador: `import type` (sin cargar zod).
 */
import { z } from 'zod';
import { EVENTOS_AVISO } from './reglas.ts';

export const AvisoTrabajadorSchema = z.object({
  id: z.uuid(),
  evento: z.enum(EVENTOS_AVISO),
  titulo: z.string(),
  mensaje: z.string(),
  /** Ruta interna del recorrido (`/sst…`, `/contratistas…`) o `null`. */
  enlace: z.string().nullable(),
  /** Instante ISO en que lo leyó, o `null`. */
  leidoEn: z.string().nullable(),
  creadoEn: z.string(),
});
export type AvisoTrabajador = z.infer<typeof AvisoTrabajadorSchema>;

/** `GET /avisos` del recorrido: los más recientes primero (`LIMITE_AVISOS`) y cuántos faltan por leer. */
export const BandejaAvisosSchema = z.object({
  items: z.array(AvisoTrabajadorSchema),
  noLeidos: z.number().int().min(0),
});
export type BandejaAvisos = z.infer<typeof BandejaAvisosSchema>;
