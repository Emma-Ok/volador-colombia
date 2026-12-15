import { z } from 'zod';
import { LIMITES_ASISTENCIA } from './asistencia/formularioReglas.ts';
import { ESTADOS_IMAGEN_EMPRESA, IMAGENES_EMPRESA, LIMITES_EMPRESA } from './empresaReglas.ts';

/** Logo, firmas y cargos de la empresa (`/admin/configuracion/empresa`, solo rol `sst`). Reglas sin zod: `empresa-reglas`. */

export const ImagenEmpresaSchema = z.enum(IMAGENES_EMPRESA);

const EstadoImagenSchema = z.object({
  estado: z.enum(ESTADOS_IMAGEN_EMPRESA),
  /** Cambia con cada archivo nuevo (evita ver la imagen anterior en caché); `null` sin imagen. */
  version: z.string().nullable(),
});

const FirmanteSchema = z.object({ nombre: z.string().nullable(), cargo: z.string().nullable() });

export const ConfiguracionEmpresaSchema = z.object({
  nombre: z.string(),
  nit: z.string().nullable(),
  /** Reemplaza `{proyecto}` en los formularios de asistencia. */
  proyectoNombre: z.string(),
  responsableSst: FirmanteSchema,
  representanteLegal: FirmanteSchema,
  imagenes: z.object({ logo: EstadoImagenSchema, firma_sst: EstadoImagenSchema, firma_representante: EstadoImagenSchema }),
});
export type ConfiguracionEmpresa = z.infer<typeof ConfiguracionEmpresaSchema>;

/** Imagen nueva en base64 (sin `data:`); `null` la quita; sin la clave no cambia. El tipo real lo decide el servidor. */
const imagen = z
  .base64('La imagen no llegó bien. Vuelve a elegirla.')
  .min(1, 'La imagen está vacía.')
  .max(Math.ceil(LIMITES_EMPRESA.imagenBytes / 3) * 4, 'Cada imagen puede pesar hasta 500 KB.')
  .nullable()
  .optional();

/** Cargo bajo el nombre del firmante; vacío o `null` lo quita. */
const cargo = z
  .string()
  .trim()
  .max(LIMITES_EMPRESA.cargo, `El cargo admite hasta ${LIMITES_EMPRESA.cargo} caracteres.`)
  .transform((v) => (v === '' ? null : v))
  .nullable()
  .optional();

/** `PUT /api/admin/empresa` y `POST /api/admin/empresa/vista-previa`: solo lo que cambia. */
export const MarcaEmpresaPayloadSchema = z
  .object({
    imagenes: z.object({ logo: imagen, firma_sst: imagen, firma_representante: imagen }).strict().default({}),
    cargoResponsableSst: cargo,
    cargoRepresentanteLegal: cargo,
    proyectoNombre: z
      .string()
      .trim()
      .min(1, 'Escribe el nombre del proyecto.')
      .max(LIMITES_ASISTENCIA.proyecto, `El nombre del proyecto admite hasta ${LIMITES_ASISTENCIA.proyecto} caracteres.`)
      .optional(),
  })
  .strict();
export type MarcaEmpresaPayload = z.input<typeof MarcaEmpresaPayloadSchema>;
export type CambiosMarcaEmpresa = z.output<typeof MarcaEmpresaPayloadSchema>;
