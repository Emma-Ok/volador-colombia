import { LoginPayloadSchema } from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { origenDe } from '../respuestas.ts';
import { leerJson } from '../validacion.ts';
import { leerTokenAdmin } from '../middleware/admin.ts';
import { borrarCookieSesion, escribirCookieSesion, leerTokenSesion, requireAudiencia, requireSesion } from '../middleware/auth.ts';
import { recorridoRoutes } from './recorrido.ts';

/**
 * Controladores delgados: validan la entrada, llaman al servicio y responden. Montados en `/api/sst`. El login,
 * `/me`, `/cuenta` y `/logout` son comunes a las dos audiencias (la sesión trae la `audiencia`); el recorrido
 * (`recorridoRoutes`) solo responde a los trabajadores.
 */
export const sstRoutes = new Hono<AppEnv>()
  .post('/login', async (c) => {
    const payload = await leerJson(c, LoginPayloadSchema);
    const { token, expiresAt, sesion } = await c.var.services.auth.login(payload, origenDe(c));
    escribirCookieSesion(c, token, expiresAt);
    return c.json(sesion);
  })

  .post('/logout', async (c) => {
    const token = leerTokenSesion(c);
    if (token) await c.var.services.auth.logout(token);
    borrarCookieSesion(c);
    return c.body(null, 204);
  })

  .get('/me', requireSesion, (c) => c.json(c.var.sesion))

  /**
   * Saludo del header en todo el portal: siempre 200 (sin sesión, `null`), así las páginas públicas no generan
   * errores 401 en la consola. No expone más que el nombre y la audiencia (a qué recorrido vuelve).
   */
  .get('/cuenta', async (c) => {
    const tokenTrabajador = leerTokenSesion(c);
    const tokenAdmin = leerTokenAdmin(c);
    const [trabajador, admin] = await Promise.all([
      tokenTrabajador ? c.var.services.auth.sesionDesdeToken(tokenTrabajador) : Promise.resolve(null),
      tokenAdmin ? c.var.services.adminAuth.sesionDesdeToken(tokenAdmin) : Promise.resolve(null),
    ]);
    c.header('Cache-Control', 'private, no-store');
    return c.json({
      trabajador: trabajador && { nombre: trabajador.nombre, audiencia: trabajador.audiencia },
      admin: admin && { nombre: admin.nombre },
    });
  })

  .get('/cursos', requireAudiencia('trabajador'), async (c) => c.json(await c.var.services.cursos.listar(c.var.sesion)))

  // Recorrido del trabajador: un contratista recibe 403 en todas estas rutas.
  .route('/', recorridoRoutes('trabajador'));
