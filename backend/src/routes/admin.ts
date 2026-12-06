import {
  ConfirmarEnlacePayloadSchema,
  FiltrosTrabajadoresSchema,
  ImportarPayloadSchema,
  RevocarPayloadSchema,
  SinDatosPayloadSchema,
  SolicitarCodigoPayloadSchema,
  TrabajadorCambiosSchema,
  TrabajadorPayloadSchema,
  VerificarCodigoPayloadSchema,
} from '@volador/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { AppEnv } from '../env.ts';
import { AppError, errores } from '../lib/errors.ts';
import { responderDescarga, responderPdf } from '../lib/http.ts';
import { codigoCertificado, leerJson } from '../lib/validation.ts';
import { borrarCookieAdmin, escribirCookieAdmin, leerTokenAdmin, requireAdmin } from '../middleware/admin.ts';
import type { DatosTrabajador } from '../repositories/types.ts';

const IdSchema = z.uuid();

function trabajadorId(raw: string): string {
  const id = IdSchema.safeParse(raw);
  if (!id.success) throw errores.trabajadorNoEncontrado();
  return id.data;
}

/** Quita las claves `undefined` del PATCH (tipos con `exactOptionalPropertyTypes`). */
function soloDefinidos(cambios: { [K in keyof DatosTrabajador]?: DatosTrabajador[K] | undefined }): Partial<DatosTrabajador> {
  const limpio: { -readonly [K in keyof DatosTrabajador]?: DatosTrabajador[K] } = {};
  if (cambios.cedula !== undefined) limpio.cedula = cambios.cedula;
  if (cambios.nombre !== undefined) limpio.nombre = cambios.nombre;
  if (cambios.cargo !== undefined) limpio.cargo = cambios.cargo;
  if (cambios.tipo !== undefined) limpio.tipo = cambios.tipo;
  if (cambios.fechaExpedicion !== undefined) limpio.fechaExpedicion = cambios.fechaExpedicion;
  return limpio;
}

const CSV = 'text/csv; charset=utf-8';

/**
 * Panel admin del responsable SST, montado en `/api/admin`. Login sin sesión; todo lo demás exige `requireAdmin`
 * (cookie `sst_admin`) y se filtra por la empresa del admin en los servicios.
 */
export const adminRoutes = new Hono<AppEnv>()
  .post('/login/solicitar', async (c) => {
    const { email } = await leerJson(c, SolicitarCodigoPayloadSchema);
    return c.json(await c.var.services.adminAuth.solicitarCodigo(email));
  })

  .post('/login/verificar', async (c) => {
    const { email, codigo } = await leerJson(c, VerificarCodigoPayloadSchema);
    const { token, expiresAt, sesion } = await c.var.services.adminAuth.verificarCodigo(email, codigo);
    escribirCookieAdmin(c, token, expiresAt);
    return c.json(c.var.services.admin.me(sesion));
  })

  /**
   * Canje del enlace del correo (lo llama la página `/admin/auth/confirmar` por el Service Binding). Misma cookie
   * que el código. La respuesta no lleva ningún destino: la página siempre lleva a `/admin`.
   */
  .post('/login/enlace', async (c) => {
    const { solicitud, code } = await leerJson(c, ConfirmarEnlacePayloadSchema);
    const { token, expiresAt, sesion } = await c.var.services.adminAuth.confirmarEnlace(solicitud, code);
    escribirCookieAdmin(c, token, expiresAt);
    return c.json(c.var.services.admin.me(sesion));
  })

  .post('/logout', async (c) => {
    const token = leerTokenAdmin(c);
    if (token) await c.var.services.adminAuth.logout(token);
    borrarCookieAdmin(c);
    return c.body(null, 204);
  })

  .get('/me', requireAdmin, (c) => c.json(c.var.services.admin.me(c.var.admin)))

  .get('/resumen', requireAdmin, async (c) => c.json(await c.var.services.admin.resumen(c.var.admin)))

  .get('/trabajadores', requireAdmin, async (c) => {
    const filtros = FiltrosTrabajadoresSchema.safeParse(c.req.query());
    if (!filtros.success) throw new AppError(400, 'datos_invalidos', filtros.error.issues[0]?.message ?? 'Filtros inválidos.');
    return c.json(await c.var.services.admin.listar(c.var.admin, filtros.data));
  })

  .post('/trabajadores', requireAdmin, async (c) => {
    const payload = await leerJson(c, TrabajadorPayloadSchema);
    return c.json(await c.var.services.admin.crear(c.var.admin, payload), 201);
  })

  .post('/trabajadores/importar', requireAdmin, async (c) => {
    const { csv } = await leerJson(c, ImportarPayloadSchema);
    return c.json(await c.var.services.admin.importar(c.var.admin, csv));
  })

  .get('/trabajadores/:id', requireAdmin, async (c) =>
    c.json(await c.var.services.admin.detalle(c.var.admin, trabajadorId(c.req.param('id')))),
  )

  .patch('/trabajadores/:id', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    const cambios = await leerJson(c, TrabajadorCambiosSchema);
    return c.json(await c.var.services.admin.editar(c.var.admin, id, soloDefinidos(cambios)));
  })

  .post('/trabajadores/:id/reiniciar', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.admin.reiniciar(c.var.admin, id));
  })

  .post('/certificados/:codigo/revocar', requireAdmin, async (c) => {
    const codigo = codigoCertificado(c.req.param('codigo'));
    const { motivo } = await leerJson(c, RevocarPayloadSchema);
    await c.var.services.admin.revocar(c.var.admin, codigo, motivo);
    return c.body(null, 204);
  })

  .get('/certificados/:codigo/pdf', requireAdmin, async (c) => {
    const pdf = await c.var.services.admin.pdf(c.var.admin, codigoCertificado(c.req.param('codigo')));
    return responderPdf(c, pdf, c.req.query('vista') === '1');
  })

  .get('/exportar/cumplimiento.csv', requireAdmin, async (c) => {
    const { contenido, nombreArchivo } = await c.var.services.admin.exportarCumplimiento(c.var.admin);
    return responderDescarga(c, contenido, CSV, nombreArchivo);
  })

  .get('/exportar/peligros.csv', requireAdmin, async (c) => {
    const { contenido, nombreArchivo } = await c.var.services.admin.exportarPeligros(c.var.admin);
    return responderDescarga(c, contenido, CSV, nombreArchivo);
  })

  // Matriz SST-FOR-011 (.xlsx generado aquí sobre la plantilla oficial): datos sensibles, sin caché.
  .get('/exportar/matriz-sociodemografica.xlsx', requireAdmin, async (c) => {
    const { contenido, nombreArchivo } = await c.var.services.admin.matrizSociodemografica(c.var.admin);
    return c.body(new Uint8Array(contenido), 200, {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${nombreArchivo}"`,
      'Content-Length': String(contenido.byteLength),
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
  })

  .get('/peligros', requireAdmin, async (c) => c.json(await c.var.services.admin.consolidadoPeligros(c.var.admin)))

  // Formatos digitales: enlace firmado de 60 s (auditado; los de salud, solo el rol SST) y su descarga.
  .post('/trabajadores/:id/formatos/:formatoId/enlace', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    const formatoId = IdSchema.safeParse(c.req.param('formatoId'));
    if (!formatoId.success) throw errores.formatoNoEnviado();
    await leerJson(c, SinDatosPayloadSchema);
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.admin.enlaceFormato(c.var.admin, id, formatoId.data));
  })

  .get('/formatos/archivo', requireAdmin, async (c) => {
    const token = c.req.query('t') ?? '';
    if (token.length > 300) throw errores.enlaceVencido();
    const pdf = await c.var.services.admin.archivoFormato(c.var.admin, token);
    c.header('Cache-Control', 'private, no-store');
    c.header('Referrer-Policy', 'no-referrer');
    return responderPdf(c, pdf, c.req.query('vista') === '1');
  })

  .get('/qr-acceso.svg', requireAdmin, (c) => {
    const nombre = `qr-acceso-${c.var.admin.codigoEmpresa.toLowerCase()}.svg`;
    return responderDescarga(c, c.var.services.admin.qrAcceso(c.var.admin), 'image/svg+xml', nombre, c.req.query('descargar') !== '1');
  });
