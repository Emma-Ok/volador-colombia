import type { PostgrestError } from '@supabase/supabase-js';
import type { Json } from './database.types.ts';
import { errores } from '../../dominio/errores.ts';
import { log } from '../../lib/log.ts';

/** Registra el detalle técnico (solo en logs del Worker) y responde un 500 genérico. */
export function fallo(operacion: string, error: PostgrestError): never {
  log.error('db_error', { operacion, codigo: error.code, detalle: error.message });
  throw errores.baseDeDatos();
}

/** Violación de una restricción única de Postgres. */
export const UNIQUE_VIOLATION = '23505';

/** PostgREST corta cada respuesta en `max_rows` (1000 por defecto en Supabase): las listas largas se paginan. */
export const PAGINA_DB = 1000;

export async function todasLasPaginas<T>(leer: (desde: number, hasta: number) => Promise<readonly T[]>): Promise<T[]> {
  const filas: T[] = [];
  for (let desde = 0; ; desde += PAGINA_DB) {
    const pagina = await leer(desde, desde + PAGINA_DB - 1);
    filas.push(...pagina);
    if (pagina.length < PAGINA_DB) return filas;
  }
}

/** Parte una inserción grande en lotes (una petición por lote). */
export function lotes<T>(filas: readonly T[], tamano = 500): T[][] {
  return Array.from({ length: Math.ceil(filas.length / tamano) }, (_, i) => filas.slice(i * tamano, (i + 1) * tamano));
}

// ── Versionado del contenido (0016–0017) ─────────────────────────────────────────────────────────────────────

/** `raise ... using errcode = 'P0002'` de las funciones `contenido_*`: la versión ya no es un borrador. */
export const NO_ES_BORRADOR = 'P0002';
export const FOREIGN_KEY_VIOLATION = '23503';

/** Objeto ya validado → `Json` de la base (pasa por JSON: sin `undefined` ni prototipos). */
export function aJson(valor: object): NonNullable<Json> {
  const parsed: unknown = JSON.parse(JSON.stringify(valor));
  if (parsed === null || !esJson(parsed)) throw errores.baseDeDatos();
  return parsed;
}

function esJson(v: unknown): v is Json {
  if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return true;
  if (Array.isArray(v)) return v.every(esJson);
  if (typeof v === 'object') return Object.values(v).every(esJson);
  return false;
}

export function statusDe(error: { message: string }): number | undefined {
  return 'status' in error && typeof error.status === 'number' ? error.status : undefined;
}
