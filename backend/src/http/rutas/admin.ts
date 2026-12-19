import {
  AmpliarPlazoPayload,
  ConfirmarEnlacePayloadSchema,
  EnviarCertificadoPayloadSchema,
  FiltrosContratistasSchema,
  GenerarCertificadoPayloadSchema,
  MarcarPruebaPayloadSchema,
  ReactivarPayloadSchema,
  RetirarPayloadSchema,
  RechazoPayloadSchema,
  FiltrosTrabajadoresSchema,
  ImportarPayloadSchema,
  RevisarDosis,
  RevocarPayloadSchema,
  SinDatosPayloadSchema,
  SolicitarCodigoPayloadSchema,
  TrabajadorCambiosSchema,
  TrabajadorPayloadSchema,
  VerificarCodigoPayloadSchema,
} from '@volador/shared';
import { Hono } from 'hono';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';
import { cabecerasArchivoSubido, responderDescarga, responderPdf, responderResultado } from '../respuestas.ts';
import {
  AccionRequisitoSchema,
  RequisitoSchema,
  bandera,
  codigoCertificado,
  idDe,
  leerJson,
  leerQuery,
  parametro,
  tokenEnlace,
} from '../validacion.ts';
import { borrarCookieAdmin, escribirCookieAdmin, estadoSesionAdmin, leerTokenAdmin, requireAdmin } from '../middleware/admin.ts';
import type { Context } from 'hono';
import type { DatosTrabajador } from '../../puertos/admin.ts';
import { adminAsistenciaRoutes } from './adminAsistencia.ts';
import { adminEmpresaRoutes } from './adminEmpresa.ts';
import { adminInduccionRoutes } from './adminInduccion.ts';
import { adminVacunasRoutes } from './adminVacunas.ts';
import { adminPlazosRoutes } from './adminPlazos.ts';
import { adminReportesRoutes } from './adminReportes.ts';
import { contenidoRoutes } from './contenido.ts';
import { notificacionesRoutes } from './notificaciones.ts';

const trabajadorId = (raw: string) => idDe(raw, errores.trabajadorNoEncontrado);
const contratistaId = (raw: string) => idDe(raw, errores.contratistaNoEncontrado);
/** Aquí un id mal formado es 400 (entrada inválida), no 404. */
const personaId = (raw: string) => idDe(raw, errores.idInvalido);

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

/** Cierra la sesión del panel en este navegador (`/auth/salir` y el alias viejo `/logout`). */
async function salir(c: Context<AppEnv>) {
  const token = leerTokenAdmin(c);
  if (token) await c.var.services.adminAuth.logout(token);
  borrarCookieAdmin(c);
  return c.body(null, 204);
}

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

  /** Siempre 200: `{ autenticado: false }` sin sesión (y borra una cookie que ya no sirve). */
  .get('/auth/sesion', async (c) => c.json(await estadoSesionAdmin(c)))

  .post('/auth/salir', salir)

  /** Alias de `/auth/salir` para pestañas abiertas antes del cambio de ruta. */
  .post('/logout', salir)

  .get('/me', requireAdmin, (c) => c.json(c.var.services.admin.me(c.var.admin)))

  .get('/resumen', requireAdmin, async (c) => c.json(await c.var.services.admin.resumen(c.var.admin)))

  .get('/trabajadores', requireAdmin, async (c) => {
    return c.json(await c.var.services.admin.listar(c.var.admin, leerQuery(c, FiltrosTrabajadoresSchema)));
  })

  .post('/trabajadores', requireAdmin, async (c) => {
    const payload = await leerJson(c, TrabajadorPayloadSchema);
    return responderResultado(c, await c.var.services.admin.crear(c.var.admin, payload), 201);
  })

  .post('/trabajadores/importar', requireAdmin, async (c) => {
    const { csv } = await leerJson(c, ImportarPayloadSchema);
    return responderResultado(c, await c.var.services.admin.importar(c.var.admin, csv));
  })

  .get('/trabajadores/:id', requireAdmin, async (c) =>
    c.json(await c.var.services.admin.detalle(c.var.admin, trabajadorId(c.req.param('id')))),
  )

  .patch('/trabajadores/:id', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    const cambios = await leerJson(c, TrabajadorCambiosSchema);
    return responderResultado(c, await c.var.services.admin.editar(c.var.admin, id, soloDefinidos(cambios)));
  })

  .post('/trabajadores/:id/reiniciar', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    await leerJson(c, SinDatosPayloadSchema);
    return c.json(await c.var.services.admin.reiniciar(c.var.admin, id));
  })

  // Situación (trabajadores y contratistas): el rol `sst` se exige en el servicio, que también audita la negación.
  .post('/trabajadores/:id/retirar', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    const { motivo } = await leerJson(c, RetirarPayloadSchema);
    return c.json(await c.var.services.situacion.retirar(c.var.admin, id, motivo));
  })

  .post('/trabajadores/:id/reactivar', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    await leerJson(c, ReactivarPayloadSchema);
    return c.json(await c.var.services.situacion.reactivar(c.var.admin, id));
  })

  .patch('/trabajadores/:id/prueba', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    const { esPrueba } = await leerJson(c, MarcarPruebaPayloadSchema);
    return c.json(await c.var.services.situacion.marcarPrueba(c.var.admin, id, esPrueba));
  })

  // Respuestas de las evaluaciones (trabajador o contratista): solo `sst`, auditado en el servicio, sin caché.
  .get('/personas/:id/evaluaciones/respuestas', requireAdmin, async (c) => {
    const id = personaId(c.req.param('id'));
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.respuestasEvaluacion.dePersona(c.var.admin, id));
  })

  // Plazo de la capacitación (0033): verlo, cualquier admin; ampliarlo, solo `sst` (403, auditado en el servicio).
  .get('/trabajadores/:id/plazo', requireAdmin, async (c) =>
    c.json(await c.var.services.plazoCapacitacion.dePersona(c.var.admin, trabajadorId(c.req.param('id')))),
  )

  .post('/trabajadores/:id/plazo', requireAdmin, async (c) => {
    const id = trabajadorId(c.req.param('id'));
    const { fechaLimite } = await leerJson(c, AmpliarPlazoPayload);
    return c.json(await c.var.services.plazoCapacitacion.ampliar(c.var.admin, id, fechaLimite));
  })

  .post('/certificados/:codigo/revocar', requireAdmin, async (c) => {
    const codigo = codigoCertificado(c.req.param('codigo'));
    const { motivo } = await leerJson(c, RevocarPayloadSchema);
    await c.var.services.admin.revocar(c.var.admin, codigo, motivo);
    return c.body(null, 204);
  })

  .get('/certificados/:codigo/pdf', requireAdmin, async (c) => {
    const pdf = await c.var.services.admin.pdf(c.var.admin, codigoCertificado(c.req.param('codigo')));
    return responderPdf(c, pdf, bandera(c, 'vista'));
  })

  .get('/exportar/cumplimiento.csv', requireAdmin, async (c) => {
    const { contenido, nombreArchivo } = await c.var.services.admin.exportarCumplimiento(c.var.admin);
    return responderDescarga(c, contenido, CSV, nombreArchivo);
  })

  .get('/exportar/peligros.csv', requireAdmin, async (c) => {
    // `?programa=induccion`: las respuestas abiertas de la inducción (mismo CSV, columna «Programa»; solo `sst`).
    const { contenido, nombreArchivo } = await (c.req.query('programa') === 'induccion'
      ? c.var.services.adminInduccion.exportarPeligros(c.var.admin)
      : c.var.services.admin.exportarPeligros(c.var.admin));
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
    const formatoId = idDe(c.req.param('formatoId'), errores.formatoNoEnviado);
    await leerJson(c, SinDatosPayloadSchema);
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.admin.enlaceFormato(c.var.admin, id, formatoId));
  })

  .get('/formatos/archivo', requireAdmin, async (c) => {
    const token = tokenEnlace(c);
    const pdf = await c.var.services.admin.archivoFormato(c.var.admin, token);
    c.header('Cache-Control', 'private, no-store');
    c.header('Referrer-Policy', 'no-referrer');
    return responderPdf(c, pdf, bandera(c, 'vista'));
  })

  // ── Contratistas (0014) ──
  .get('/contratistas', requireAdmin, async (c) => {
    return c.json(await c.var.services.adminContratistas.listar(c.var.admin, leerQuery(c, FiltrosContratistasSchema)));
  })

  /** Antes de `/contratistas/:id` (si no, `archivo` se tomaría como id). */
  .get('/contratistas/archivo', requireAdmin, async (c) => {
    const token = tokenEnlace(c);
    const archivo = await c.var.services.adminContratistas.archivo(c.var.admin, token);
    return c.body(
      new Uint8Array(archivo.contenido),
      200,
      cabecerasArchivoSubido(archivo.tipo, archivo.nombreArchivo, archivo.contenido.byteLength, bandera(c, 'descargar')),
    );
  })

  .post('/contratistas/archivos/:archivoId/enlace', requireAdmin, async (c) => {
    const id = idDe(c.req.param('archivoId'), errores.archivoNoEncontrado);
    await leerJson(c, SinDatosPayloadSchema);
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.adminContratistas.enlaceArchivo(c.var.admin, id));
  })

  .post('/contratistas/archivos/:archivoId/concepto', requireAdmin, async (c) => {
    const id = idDe(c.req.param('archivoId'), errores.archivoNoEncontrado);
    await leerJson(c, SinDatosPayloadSchema);
    c.header('Cache-Control', 'no-store');
    return c.json(await c.var.services.adminContratistas.conceptoMedico(c.var.admin, id));
  })

  .get('/contratistas/:id', requireAdmin, async (c) =>
    c.json(await c.var.services.adminContratistas.detalle(c.var.admin, contratistaId(c.req.param('id')))),
  )

  .post('/contratistas/:id/requisitos/:requisito/:accion', requireAdmin, async (c) => {
    const id = contratistaId(c.req.param('id'));
    const requisito = parametro(RequisitoSchema, c.req.param('requisito'), errores.requisitoNoEncontrado);
    const servicio = c.var.services.adminContratistas;
    switch (parametro(AccionRequisitoSchema, c.req.param('accion'), errores.requisitoNoEncontrado)) {
      case 'aprobar':
        await leerJson(c, SinDatosPayloadSchema);
        return c.json(await servicio.aprobar(c.var.admin, id, requisito));
      case 'aceptar-novedad':
        await leerJson(c, SinDatosPayloadSchema);
        return c.json(await servicio.aceptarNovedad(c.var.admin, id, requisito));
      case 'rechazar': {
        const { motivo } = await leerJson(c, RechazoPayloadSchema);
        return c.json(await servicio.rechazar(c.var.admin, id, requisito, motivo));
      }
    }
  })

  .post('/contratistas/:id/vacunas/dosis/:archivoId/revision', requireAdmin, async (c) => {
    const id = contratistaId(c.req.param('id'));
    const archivoId = idDe(c.req.param('archivoId'), errores.archivoNoEncontrado);
    const revision = await leerJson(c, RevisarDosis);
    return c.json(await c.var.services.adminContratistas.revisarDosis(c.var.admin, id, archivoId, revision));
  })

  .post('/contratistas/:id/certificado', requireAdmin, async (c) => {
    const id = contratistaId(c.req.param('id'));
    const { vigenciaMeses } = await leerJson(c, GenerarCertificadoPayloadSchema);
    return c.json(await c.var.services.adminContratistas.generarCertificado(c.var.admin, id, vigenciaMeses));
  })

  .post('/contratistas/:id/certificado/enviar', requireAdmin, async (c) => {
    const id = contratistaId(c.req.param('id'));
    const { correos } = await leerJson(c, EnviarCertificadoPayloadSchema);
    return c.json(await c.var.services.adminContratistas.enviarCertificado(c.var.admin, id, correos));
  })

  .get('/exportar/contratistas.csv', requireAdmin, async (c) => {
    const { contenido, nombreArchivo } = await c.var.services.adminContratistas.exportarCsv(c.var.admin);
    return responderDescarga(c, contenido, CSV, nombreArchivo);
  })

  .route('/', adminAsistenciaRoutes)
  .route('/contenido', contenidoRoutes)
  .route('/notificaciones', notificacionesRoutes)
  .route('/reportes', adminReportesRoutes)
  .route('/empresa', adminEmpresaRoutes)
  .route('/induccion', adminInduccionRoutes)
  .route('/plazos', adminPlazosRoutes)
  .route('/configuracion/vacunas', adminVacunasRoutes)

  .get('/qr-acceso.svg', requireAdmin, (c) => {
    const nombre = `qr-acceso-${c.var.admin.codigoEmpresa.toLowerCase()}.svg`;
    return responderDescarga(c, c.var.services.admin.qrAcceso(c.var.admin), 'image/svg+xml', nombre, !bandera(c, 'descargar'));
  });
