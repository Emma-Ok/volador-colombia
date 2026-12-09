import type { APIContext, MiddlewareNext } from 'astro';
import { defineMiddleware, sequence } from 'astro:middleware';
import { aplicarCabeceras, esProduccion } from '@core/security/cabeceras';
import { COOKIE_ADMIN, COOKIE_SESION } from '@volador/shared/reglas';
import { adminContent } from '@modules/admin/data/admin.data';
import { ingresarAdminHref, safeAdminNext } from '@modules/admin/lib/admin';

const { routes } = adminContent;

function esPanel(pathname: string): boolean {
  return pathname === routes.inicio || pathname.startsWith(`${routes.inicio}/`);
}

const enRuta = (pathname: string, ruta: string) => pathname === ruta || pathname === `${ruta}/`;

type SesionPanel =
  Awaited<ReturnType<typeof import('@modules/admin/services/adminServer').loadAdminSesion>> | { readonly kind: 'unauthenticated' };

/**
 * Ingreso con sesión → al panel; un trabajador (403 del backend) → la página "sin permiso" con estado 403; otra
 * página sin sesión → a ingresar; si no, la página (con `locals.admin`).
 */
async function respuestaPanel(context: APIContext, next: MiddlewareNext, sesion: SesionPanel, ingreso: boolean): Promise<Response> {
  const { pathname } = context.url;
  if (ingreso && sesion.kind === 'ok') return context.redirect(safeAdminNext(context.url.searchParams.get('next')));
  // `next(ruta)` reescribe sin volver a pasar por este middleware; la página fija el 403.
  if (!ingreso && sesion.kind === 'forbidden') return next(routes.sinPermiso);
  if (!ingreso && sesion.kind === 'unauthenticated') return context.redirect(ingresarAdminHref(`${pathname}${context.url.search}`));
  if (sesion.kind === 'ok') context.locals.admin = sesion.data;
  // `unavailable`: la página muestra el aviso (sin `locals.admin`).
  return next();
}

/**
 * Middleware del panel `/admin/*` (separado del de la API `/api/admin/*`, que vive en el backend):
 * - noindex + sin caché compartida en todas sus respuestas;
 * - exige la sesión de admin (cookie `sst_admin`, validada por el backend en `/api/admin/me`): sin ella lleva a
 *   `/admin/ingresar?next=…`; con ella deja al admin en `Astro.locals.admin` para las páginas.
 * - un trabajador con su sesión del portal (sin la del panel) recibe 403 con la página "sin permiso";
 * - `/admin/ingresar` con sesión vigente vuelve al panel.
 * - `/admin/auth/confirmar` (destino del enlace del correo) se abre sin sesión: la crea. Sin Referer (lleva el código).
 *
 * `adminServer` (Service Binding, `cloudflare:workers`) se importa de forma dinámica: este middleware también se
 * carga en el entorno Node del prerender (`prerenderEnvironment: 'node'`), donde ese módulo no existe.
 */
const panelAdmin = defineMiddleware(async (context, next) => {
  const { pathname } = context.url;
  if (!esPanel(pathname) || context.isPrerendered) return next();

  const { ADMIN_NO_STORE, loadAdminSesion } = await import('@modules/admin/services/adminServer');
  const confirmar = enRuta(pathname, routes.confirmar);
  const ingreso = enRuta(pathname, routes.ingresar);
  // Con la cookie del trabajador (y sin la del panel) también se pregunta: el backend decide 403 (`solo_admin`) o 401.
  const cookieTrabajador = context.cookies.has(COOKIE_SESION) && !ingreso;
  const conCookie = (context.cookies.has(COOKIE_ADMIN) || cookieTrabajador) && !confirmar;
  const sesion: SesionPanel = conCookie ? await loadAdminSesion(context.request) : { kind: 'unauthenticated' };
  const response = confirmar ? await next() : await respuestaPanel(context, next, sesion, ingreso);
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Cache-Control', ADMIN_NO_STORE);
  response.headers.set('Referrer-Policy', confirmar ? 'no-referrer' : 'same-origin');
  return response;
});

/**
 * Cabeceras de seguridad (CSP, frame-ancestors, HSTS…) en todo lo que responde el Worker: páginas SSR, `/admin`
 * y `/api/*`, más `no-transform` en el HTML (Cloudflare no le inyecta Web Analytics). Las páginas estáticas las
 * reciben de `_headers` (generado al compilar). Fuera de producción (QA), además `X-Robots-Tag: noindex`.
 */
const seguridad = defineMiddleware(async (_context, next) => {
  // En producción las páginas prerenderizadas no pasan por aquí (las sirve `_headers`); en `astro dev` sí, y así
  // el desarrollo ve las mismas cabeceras.
  return aplicarCabeceras(await next(), {
    conCsp: !import.meta.env.DEV,
    noindex: !esProduccion(import.meta.env.PUBLIC_DEPLOY_ENV),
  });
});

export const onRequest = sequence(seguridad, panelAdmin);
