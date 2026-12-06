import { env } from 'cloudflare:workers';

/**
 * Acceso al Worker del backend por el Service Binding `API`. SOLO en el servidor (endpoints y páginas con
 * `prerender = false`): en el navegador se usa `fetch('/api/...')`, que llega al mismo proxy.
 * El frontend nunca habla con la base de datos: todo dato pasa por aquí.
 */

/** Reenvía la petición completa (método, URL, headers con cookies y cuerpo) y devuelve la respuesta del backend. */
export async function forwardToApi(request: Request): Promise<Response> {
  const response = await env.API.fetch(request);
  // Copia mutable: Astro puede añadir headers a la respuesta de un endpoint.
  return new Response(response.body, response);
}

/** GET interno a la API en nombre del visitante (reenvía solo su cookie). Para páginas renderizadas en el servidor. */
export function getFromApi(path: string, from: Request): Promise<Response> {
  const headers = new Headers({ accept: 'application/json' });
  const cookie = from.headers.get('cookie');
  if (cookie) headers.set('cookie', cookie);
  return env.API.fetch(new Request(new URL(path, from.url), { method: 'GET', headers }));
}

/**
 * POST JSON interno a la API desde una página SSR, SIN la cookie del visitante (p. ej. canjear el enlace del correo
 * del admin). La respuesta trae los `Set-Cookie` que la página debe reenviar.
 */
export function postJsonToApi(path: string, body: unknown, from: Request): Promise<Response> {
  return env.API.fetch(
    new Request(new URL(path, from.url), {
      method: 'POST',
      headers: { accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

/** GET interno a una ruta pública de la API, SIN la cookie del visitante (p. ej. verificación de certificados). */
export function getPublicFromApi(path: string, from: Request): Promise<Response> {
  return env.API.fetch(new Request(new URL(path, from.url), { method: 'GET', headers: { accept: 'application/json' } }));
}
