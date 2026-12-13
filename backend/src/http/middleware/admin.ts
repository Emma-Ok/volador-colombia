import { COOKIE_ADMIN, REGLAS_ADMIN } from '@volador/shared';
import type { Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';
import { leerTokenSesion } from './auth.ts';

/**
 * Cookie del admin (`sst_admin`), separada de la del trabajador: httpOnly, Secure y SameSite=Lax, con Max-Age (sigue
 * al cerrar el navegador). Lax para que abrir el panel desde un enlace externo (correo, WhatsApp) no pida ingresar
 * de nuevo; los POST siguen protegidos por el `Content-Type: application/json` obligatorio. El límite real de 24 h
 * lo decide el servidor (`sesionAdminVigente`), no la cookie.
 */
const OPCIONES_COOKIE = { httpOnly: true, secure: true, sameSite: 'Lax', path: '/' } as const;
const MAX_AGE_SEG = REGLAS_ADMIN.sesionHoras * 60 * 60;

export function escribirCookieAdmin(c: Context<AppEnv>, token: string, expiresAt: Date): void {
  setCookie(c, COOKIE_ADMIN, token, { ...OPCIONES_COOKIE, expires: expiresAt, maxAge: MAX_AGE_SEG });
}

/** El token del panel en la cookie: si ya no sirve, la borra. Para `GET /auth/sesion`. */
export async function estadoSesionAdmin(c: Context<AppEnv>) {
  const token = leerTokenAdmin(c);
  const estado = await c.var.services.adminAuth.estado(token);
  if (token && !estado.autenticado) borrarCookieAdmin(c);
  return estado;
}

export function borrarCookieAdmin(c: Context<AppEnv>): void {
  deleteCookie(c, COOKIE_ADMIN, OPCIONES_COOKIE);
}

export function leerTokenAdmin(c: Context<AppEnv>): string | undefined {
  const token = getCookie(c, COOKIE_ADMIN);
  return token && token.length > 0 ? token : undefined;
}

/**
 * Sin sesión de admin: un trabajador con su sesión del portal vigente (y sin cookie del panel) está autenticado
 * pero no tiene permiso → 403. Cualquier otro caso (nadie, o una sesión de admin vencida) → 401, a ingresar.
 */
async function rechazoSinAdmin(c: Context<AppEnv>, tokenAdmin: string | undefined): Promise<never> {
  const tokenTrabajador = tokenAdmin ? undefined : leerTokenSesion(c);
  const trabajador = tokenTrabajador ? await c.var.services.auth.sesionDesdeToken(tokenTrabajador) : null;
  if (trabajador) throw errores.soloAdmin();
  throw errores.adminNoAutenticado();
}

/**
 * Exige una sesión de admin vigente y deja al admin en `c.var.admin`. La cookie del trabajador (`sst_sesion`)
 * no sirve aquí: sin `sst_admin` válida, 401 (o 403 si es un trabajador con sesión, ver `rechazoSinAdmin`).
 */
export const requireAdmin = createMiddleware<AppEnv>(async (c, next) => {
  const token = leerTokenAdmin(c);
  const admin = token ? await c.var.services.adminAuth.sesionDesdeToken(token) : null;
  if (!admin) {
    if (token) borrarCookieAdmin(c);
    return rechazoSinAdmin(c, token);
  }
  c.set('admin', admin);
  await next();
});
