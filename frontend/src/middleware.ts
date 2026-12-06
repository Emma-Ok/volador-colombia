import { defineMiddleware, sequence } from 'astro:middleware';
import { aplicarCabeceras, esProduccion } from '@core/security/cabeceras';
import { COOKIE_ADMIN } from '@volador/shared/reglas';
import { adminContent } from '@modules/admin/data/admin.data';
import { ingresarAdminHref, safeAdminNext } from '@modules/admin/lib/admin';

const { routes } = adminContent;

function esPanel(pathname: string): boolean {
  return pathname === routes.inicio || pathname.startsWith(`${routes.inicio}/`);
}

/**
 * Middleware del panel `/admin/*` (separado del de la API `/api/admin/*`, que vive en el backend):
 * - noindex + sin caché compartida en todas sus respuestas;
 * - exige la sesión de admin (cookie `sst_admin`, validada por el backend en `/api/admin/me`): sin ella lleva a
 *   `/admin/ingresar?next=…`; con ella deja al admin en `Astro.locals.admin` para las páginas.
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
  const ingreso = pathname === routes.ingresar || pathname === `${routes.ingresar}/`;
  const confirmar = pathname === routes.confirmar || pathname === `${routes.confirmar}/`;
  const conCookie = context.cookies.has(COOKIE_ADMIN) && !confirmar;
  const sesion = conCookie ? await loadAdminSesion(context.request) : ({ kind: 'unauthenticated' } as const);

  let response: Response;
  if (confirmar) {
    response = await next();
  } else if (ingreso && sesion.kind === 'ok') {
    response = context.redirect(safeAdminNext(context.url.searchParams.get('next')));
  } else if (!ingreso && sesion.kind === 'unauthenticated') {
    response = context.redirect(ingresarAdminHref(`${pathname}${context.url.search}`));
  } else {
    if (sesion.kind === 'ok') context.locals.admin = sesion.data;
    // `unavailable`: la página muestra el aviso (sin `locals.admin`).
    response = await next();
  }
  response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  response.headers.set('Cache-Control', ADMIN_NO_STORE);
  response.headers.set('Referrer-Policy', confirmar ? 'no-referrer' : 'same-origin');
  return response;
});

/**
 * Cabeceras de seguridad (CSP, frame-ancestors, HSTS…) en todo lo que responde el Worker: páginas SSR, `/admin`
 * y `/api/*`. Las páginas estáticas las reciben de `_headers` (generado al compilar). Fuera de producción (QA),
 * además `X-Robots-Tag: noindex`.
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
