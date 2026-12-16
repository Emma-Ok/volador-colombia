import { z } from 'zod';
import { CATEGORIAS_NOTIFICACION } from './categoriasReglas.ts';

export { categoriaDe, eventosDeCategoria, CATEGORIAS_NOTIFICACION } from './categoriasReglas.ts';

/** Categoría de una notificación (tabs de la bandeja y `?categoria=` de la API). En islas: `./categoriasReglas`. */
export const CategoriaNotificacion = z.enum(CATEGORIAS_NOTIFICACION);
export type CategoriaNotificacion = z.infer<typeof CategoriaNotificacion>;
