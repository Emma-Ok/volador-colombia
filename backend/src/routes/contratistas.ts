import { Hono } from 'hono';
import type { AppEnv } from '../env.ts';
import { recorridoRoutes } from './recorrido.ts';

/**
 * Recorrido del contratista, montado en `/api/contratistas`. El login es el común (`/api/sst/login`); todas estas
 * rutas exigen una sesión de audiencia `contratista` (un trabajador recibe 403).
 */
export const contratistasRoutes = new Hono<AppEnv>().route('/', recorridoRoutes('contratista'));
