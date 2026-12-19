import { COOKIE_SESION, REGLAS_PROGRESO, type Audiencia } from '@volador/shared';
import type { MiddlewareHandler, Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';

/** Cookie de sesión: httpOnly (inaccesible para JS), Secure, SameSite=Lax y para todo el sitio. */
const OPCIONES_COOKIE = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const;

/** La cookie dura lo mismo que la sesión en la base (12 h); el servidor valida `expires_at` en cada petición. */
const MAX_AGE_SEG = REGLAS_PROGRESO.sesionHoras * 60 * 60;

export function escribirCookieSesion(c: Context<AppEnv>, token: string, expiresAt: Date): void {
  setCookie(c, COOKIE_SESION, token, { ...OPCIONES_COOKIE, expires: expiresAt, maxAge: MAX_AGE_SEG });
}

export function borrarCookieSesion(c: Context<AppEnv>): void {
  deleteCookie(c, COOKIE_SESION, OPCIONES_COOKIE);
}

export function leerTokenSesion(c: Context<AppEnv>): string | undefined {
  const token = getCookie(c, COOKIE_SESION);
  return token && token.length > 0 ? token : undefined;
}

/** Exige una sesión vigente y deja al trabajador en `c.var.sesion`. Si no hay, 401 y borra la cookie. */
export const requireSesion = createMiddleware<AppEnv>(async (c, next) => {
  const token = leerTokenSesion(c);
  const sesion = token ? await c.var.services.auth.sesionDesdeToken(token) : null;
  if (!sesion) {
    if (token) borrarCookieSesion(c);
    throw errores.noAutenticado();
  }
  c.set('sesion', sesion);
  await next();
});

/**
 * Exige la sesión y que sea de esa audiencia: un contratista nunca llama `/api/sst/*` del programa ni un trabajador
 * `/api/contratistas/*` (403 `audiencia_no_permitida`). Los servicios además filtran por el programa de la audiencia.
 */
export function requireAudiencia(audiencia: Audiencia): MiddlewareHandler<AppEnv> {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = leerTokenSesion(c);
    const sesion = token ? await c.var.services.auth.sesionDesdeToken(token) : null;
    if (!sesion) {
      if (token) borrarCookieSesion(c);
      throw errores.noAutenticado();
    }
    // El recorrido de inducción (`/api/induccion`) lo hacen las dos clases de persona: trabaja con su propio programa
    // (audiencia `induccion`) sin cambiar quién es la persona.
    if (audiencia !== 'induccion' && sesion.audiencia !== audiencia) {
      throw errores.audienciaNoPermitida();
    }
    c.set('sesion', audiencia === 'induccion' ? { ...sesion, audiencia } : sesion);
    await next();
  });
}
