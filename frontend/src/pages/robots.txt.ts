import type { APIRoute } from 'astro';
import { esProduccion } from '@core/security/cabeceras';

/** robots.txt por ambiente (se compila por ambiente): QA fuera de los buscadores; producción sin /admin ni /api. */
export const prerender = true;

export const GET: APIRoute = () => {
  const cuerpo = esProduccion(import.meta.env.PUBLIC_DEPLOY_ENV)
    ? 'User-agent: *\nDisallow: /admin\nDisallow: /api/\nDisallow: /sst/actividad/\nDisallow: /verificar/\n'
    : 'User-agent: *\nDisallow: /\n';
  return new Response(cuerpo, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
