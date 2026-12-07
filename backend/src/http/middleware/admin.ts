import { COOKIE_ADMIN, REGLAS_ADMIN } from '@volador/shared';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../lib/errors.ts';

/**
 * Cookie del admin (`sst_admin`), separada de la del trabajador: httpOnly, Secure y SameSite=Strict (el panel no
 * se abre desde enlaces de otros sitios; una navegación entrante pide ingresar de nuevo).
 */
const OPCIONES_COOKIE = { httpOnly: true, secure: true, sameSite: 'Strict', path: '/' } as const;
const MAX_AGE_SEG = REGLAS_ADMIN.sesionHoras * 60 * 60;

export function escribirCookieAdmin(c: Context<AppEnv>, token: string, expiresAt: Date): void {
  setCookie(c, COOKIE_ADMIN, token, { ...OPCIONES_COOKIE, expires: expiresAt, maxAge: MAX_AGE_SEG });
}

export function borrarCookieAdmin(c: Context<AppEnv>): void {
  deleteCookie(c, COOKIE_ADMIN, OPCIONES_COOKIE);
}

export function leerTokenAdmin(c: Context<AppEnv>): string | undefined {
  const token = getCookie(c, COOKIE_ADMIN);
  return token && token.length > 0 ? token : undefined;
}

/**
 * Exige una sesión de admin vigente y deja al admin en `c.var.admin`. La cookie del trabajador (`sst_sesion`)
 * no sirve aquí: sin `sst_admin` válida, 401.
 */
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const token = leerTokenAdmin(c);
  const admin = token ? await c.var.services.adminAuth.sesionDesdeToken(token) : null;
  if (!admin) {
    if (token) borrarCookieAdmin(c);
    const error = errores.adminNoAutenticado();
    return c.json(error.toBody(), error.status);
  }
  c.set('admin', admin);
  await next();
  return undefined;
});
