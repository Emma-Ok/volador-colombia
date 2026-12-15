import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { CABECERA_METADATOS, ClaveIdempotenciaSchema, NoPoseePayloadSchema, REGLAS_DOCUMENTOS, SubidaQuerySchema } from '@volador/shared';
import type { AppEnv } from '../../env.ts';
import { errores } from '../../dominio/errores.ts';
import { cabecerasArchivoSubido, responderResultado } from '../respuestas.ts';
import { RequisitoSchema, idDe, leerJson, parametro } from '../validacion.ts';
import { requireAudiencia } from '../middleware/auth.ts';
import { recorridoRoutes } from './recorrido.ts';

/** Ruta de la subida (fuera del límite general de 2 MB: tiene el suyo de 10 MB). */
export const RUTA_SUBIDA = /^\/api\/contratistas\/documentos\/[a-z_]+$/;

const soloContratista = requireAudiencia('contratista');
/** Tipos de archivo que se aceptan en la subida (el real se comprueba después por la firma de bytes). */
const TipoSubidaSchema = z.enum(REGLAS_DOCUMENTOS.tipos);

const requisitoDe = (raw: string) => parametro(RequisitoSchema, raw, errores.requisitoNoEncontrado);

/** Nombre original del archivo (cabecera `X-Nombre-Archivo`, codificada con `encodeURIComponent`). */
function nombreDe(raw: string | undefined): string | null {
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

/** Datos del soporte (cabecera, JSON con `encodeURIComponent`); los valida el servicio según el requisito. */
function metadatosDe(raw: string | undefined): unknown {
  if (raw === undefined) return null;
  try {
    return JSON.parse(decodeURIComponent(raw));
  } catch {
    throw errores.datosDocumentoInvalidos('Los datos del documento no son válidos.');
  }
}

/**
 * Recorrido del contratista, montado en `/api/contratistas`. El login es el común (`/api/sst/login`); todas estas
 * rutas exigen una sesión de audiencia `contratista` (un trabajador recibe 403).
 */
export const contratistasRoutes = new Hono<AppEnv>()
  .route('/', recorridoRoutes('contratista'))
  .get('/documentos', soloContratista, async (c) => c.json(await c.var.services.contratistas.documentos(c.var.sesion)))
  /**
   * Cuerpo = el archivo (no multipart), con su `Content-Type`: un formulario de otro sitio no puede enviarlo así
   * (defensa CSRF, igual que exigir JSON). El tipo real se comprueba por los primeros bytes.
   */
  .post(
    '/documentos/:requisito',
    soloContratista,
    bodyLimit({
      maxSize: REGLAS_DOCUMENTOS.maxBytes + 64 * 1024,
      onError: () => {
        throw errores.archivoDemasiadoGrande();
      },
    }),
    async (c) => {
      const tipo = c.req.header('content-type') ?? '';
      if (!TipoSubidaSchema.safeParse(tipo.split(';')[0]?.trim().toLowerCase()).success) throw errores.tipoArchivoNoPermitido();
      const query = SubidaQuerySchema.safeParse(c.req.query());
      if (!query.success) throw errores.datosDocumentoInvalidos('Revisa la dosis y las fechas del documento.');
      const claveRaw = c.req.header(REGLAS_DOCUMENTOS.cabeceraIdempotencia);
      const clave = claveRaw === undefined ? null : ClaveIdempotenciaSchema.safeParse(claveRaw.toLowerCase());
      if (clave !== null && !clave.success) throw errores.datosDocumentoInvalidos('La clave de la subida no es válida.');
      const contenido = new Uint8Array(await c.req.arrayBuffer());
      const resultado = await c.var.services.contratistas.subir(
        c.var.sesion,
        requisitoDe(c.req.param('requisito')),
        {
          contenido,
          tipoDeclarado: tipo,
          nombre: nombreDe(c.req.header('x-nombre-archivo')),
          clave: clave?.data ?? null,
          metadatos: metadatosDe(c.req.header(CABECERA_METADATOS)),
        },
        query.data,
      );
      return responderResultado(c, resultado);
    },
  )
  .post('/documentos/:requisito/no-posee', soloContratista, async (c) => {
    const { motivo } = await leerJson(c, NoPoseePayloadSchema);
    return c.json(await c.var.services.contratistas.noPosee(c.var.sesion, requisitoDe(c.req.param('requisito')), motivo));
  })
  .get('/archivos/:archivoId', soloContratista, async (c) => {
    const id = idDe(c.req.param('archivoId'), errores.archivoNoEncontrado);
    const archivo = await c.var.services.contratistas.archivo(c.var.sesion, id);
    return c.body(
      new Uint8Array(archivo.contenido),
      200,
      cabecerasArchivoSubido(archivo.tipo, archivo.nombre, archivo.contenido.byteLength),
    );
  });
