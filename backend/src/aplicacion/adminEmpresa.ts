/**
 * Logo, firmas y cargos de los certificados (`/admin/configuracion/empresa`). Todo es del rol `sst` (las firmas son
 * datos sensibles: también verlas). Un cambio solo aplica a los certificados y formatos nuevos: cada imagen es un
 * archivo nuevo y el certificado emitido conserva las rutas de las suyas.
 */
import {
  IMAGENES_EMPRESA,
  type CambiosMarcaEmpresa,
  type ConfiguracionEmpresa,
  type EstadoImagenEmpresa,
  type ImagenEmpresa,
  type TipoImagenEmpresa,
} from '@volador/shared';
import { PDFDocument } from 'pdf-lib';
import { INTENSIDAD_HORAS_INDUCCION, fechaBogota, urlVerificacion } from '../dominio/certificados.ts';
import { errores } from '../dominio/errores.ts';
import { EXTENSION_IMAGEN, erroresMarca, problemaImagen, tipoImagen } from '../dominio/marca.ts';
import { bytesSeguros } from '../lib/crypto.ts';
import type { EmpresasRepository } from '../puertos/acceso.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { DatosCertificado, EmpresaCertificado } from '../puertos/certificados.ts';
import type { CambiosMarca, MarcaRepository, RutasMarca } from '../puertos/marca.ts';
import { generarPdfCertificado, incrustar } from './certificadoPdf.ts';
import type { PdfCertificado } from './certificados.ts';
import { json } from './contenidoComun.ts';
import { base64ABytes } from './formatoPdf.ts';
import { cargarMarca } from './marca.ts';

export interface ImagenDescargada {
  readonly contenido: Uint8Array;
  readonly tipo: TipoImagenEmpresa;
}

export interface AdminEmpresaService {
  configuracion(admin: AdminSesionActiva): Promise<ConfiguracionEmpresa>;
  /** La imagen actual; abrir una firma queda en `audit_log`. */
  imagen(admin: AdminSesionActiva, tipo: ImagenEmpresa): Promise<ImagenDescargada>;
  guardar(admin: AdminSesionActiva, cambios: CambiosMarcaEmpresa): Promise<ConfiguracionEmpresa>;
  /** Certificado de muestra (persona ficticia, marca de agua) con los cambios sin guardar. No guarda nada. */
  vistaPrevia(admin: AdminSesionActiva, cambios: CambiosMarcaEmpresa): Promise<PdfCertificado>;
}

export interface AdminEmpresaServiceDeps {
  readonly empresas: Pick<EmpresasRepository, 'findParaCertificado'>;
  readonly marca: MarcaRepository;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
  readonly publicSiteUrl: string;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (bytes: Uint8Array) => hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(bytes))));

async function empresaDe(ctx: AdminEmpresaServiceDeps, admin: AdminSesionActiva): Promise<EmpresaCertificado> {
  if (admin.rol !== 'sst') throw erroresMarca.soloResponsableSst();
  const empresa = await ctx.empresas.findParaCertificado(admin.empresaId);
  if (!empresa) throw errores.baseDeDatos();
  return empresa;
}

/** Imagen recibida: `null` = quitarla. */
type ImagenNueva = ImagenDescargada | null;

/** Decodifica y comprueba cada imagen, hasta incrustarla en un PDF: lo que se guarda seguro se puede dibujar. */
async function leerImagenes(cambios: CambiosMarcaEmpresa): Promise<ReadonlyMap<ImagenEmpresa, ImagenNueva>> {
  const nuevas = new Map<ImagenEmpresa, ImagenNueva>();
  for (const clave of IMAGENES_EMPRESA) {
    const base64 = cambios.imagenes[clave];
    if (base64 === undefined) continue;
    if (base64 === null) {
      nuevas.set(clave, null);
      continue;
    }
    const contenido = base64ABytes(base64);
    const problema = problemaImagen(contenido);
    const tipo = tipoImagen(contenido);
    if (problema || !tipo) throw erroresMarca.imagenInvalida(clave, problema ?? 'debe ser PNG o JPG.');
    if (!(await incrustar(await PDFDocument.create(), contenido))) throw erroresMarca.imagenInvalida(clave, 'el archivo está dañado.');
    nuevas.set(clave, { contenido, tipo });
  }
  return nuevas;
}

async function configuracion(ctx: AdminEmpresaServiceDeps, admin: AdminSesionActiva): Promise<ConfiguracionEmpresa> {
  const empresa = await empresaDe(ctx, admin);
  // Se leen de verdad: una ruta guardada no prueba que el archivo siga ahí.
  const { noDisponibles } = await cargarMarca(ctx.marca, empresa.imagenes);
  const estado = (tipo: ImagenEmpresa): { estado: EstadoImagenEmpresa; version: string | null } => {
    const ruta = empresa.imagenes[tipo];
    if (!ruta) return { estado: 'sin_cargar', version: null };
    return { estado: noDisponibles.includes(tipo) ? 'no_disponible' : 'cargada', version: ruta.split('/').pop() ?? ruta };
  };
  return {
    nombre: empresa.nombre,
    nit: empresa.nit,
    proyectoNombre: empresa.proyectoNombre,
    responsableSst: { nombre: empresa.responsableSst, cargo: empresa.responsableSstCargo },
    representanteLegal: { nombre: empresa.representanteLegal, cargo: empresa.representanteLegalCargo },
    imagenes: { logo: estado('logo'), firma_sst: estado('firma_sst'), firma_representante: estado('firma_representante') },
  };
}

async function imagen(ctx: AdminEmpresaServiceDeps, admin: AdminSesionActiva, clave: ImagenEmpresa): Promise<ImagenDescargada> {
  const empresa = await empresaDe(ctx, admin);
  const ruta = empresa.imagenes[clave];
  const contenido = ruta ? await ctx.marca.descargarImagen(ruta) : null;
  const tipo = contenido && tipoImagen(contenido);
  if (!contenido || !tipo) throw erroresMarca.imagenNoEncontrada();
  if (clave !== 'logo') {
    await ctx.auditoria.registrar({
      adminId: admin.adminId,
      empresaId: admin.empresaId,
      accion: 'empresa_firma_consultada',
      entidad: 'empresas',
      entidadId: admin.empresaId,
      detalle: { imagen: clave, ruta },
    });
  }
  return { contenido, tipo };
}

/** Cargos y nombre del proyecto que vienen en el cambio. */
function textosCambiados(cambios: CambiosMarcaEmpresa): Omit<CambiosMarca, 'imagenes'> {
  const { cargoResponsableSst, cargoRepresentanteLegal, proyectoNombre } = cambios;
  return {
    ...(cargoResponsableSst !== undefined ? { responsableSstCargo: cargoResponsableSst } : {}),
    ...(cargoRepresentanteLegal !== undefined ? { representanteLegalCargo: cargoRepresentanteLegal } : {}),
    ...(proyectoNombre !== undefined ? { proyectoNombre } : {}),
  };
}

async function guardar(
  ctx: AdminEmpresaServiceDeps,
  admin: AdminSesionActiva,
  cambios: CambiosMarcaEmpresa,
): Promise<ConfiguracionEmpresa> {
  const empresa = await empresaDe(ctx, admin);
  const nuevas = await leerImagenes(cambios);
  const textos = textosCambiados(cambios);
  if (nuevas.size === 0 && Object.keys(textos).length === 0) throw erroresMarca.sinCambios();

  const aleatorios = ctx.bytesAleatorios ?? bytesSeguros;
  const rutas: Partial<Record<ImagenEmpresa, string | null>> = {};
  const huellas: Record<string, string> = {};
  for (const [clave, nueva] of nuevas) {
    if (!nueva) {
      rutas[clave] = null;
      continue;
    }
    // Nombre nuevo siempre: el archivo anterior se conserva para los certificados que ya lo usan.
    const ruta = `${admin.empresaId}/${clave}-${hex(aleatorios(12))}.${EXTENSION_IMAGEN[nueva.tipo]}`;
    await ctx.marca.subirImagen(ruta, nueva.contenido, nueva.tipo);
    rutas[clave] = ruta;
    huellas[clave] = await sha256(nueva.contenido);
  }
  const guardados: CambiosMarca = { imagenes: rutas, ...textos };
  await ctx.marca.guardar(admin.empresaId, guardados);
  await ctx.auditoria.registrar({
    adminId: admin.adminId,
    empresaId: admin.empresaId,
    accion: 'empresa_marca_actualizada',
    entidad: 'empresas',
    entidadId: admin.empresaId,
    detalle: { antes: json(soloCambiados(empresa, guardados)), despues: json(guardados), sha256: json(huellas) },
  });
  return configuracion(ctx, admin);
}

/** Los valores anteriores de lo que cambió (con la misma forma que el después). */
function soloCambiados(empresa: EmpresaCertificado, cambios: CambiosMarca): CambiosMarca {
  return {
    imagenes: Object.fromEntries(IMAGENES_EMPRESA.filter((t) => cambios.imagenes[t] !== undefined).map((t) => [t, empresa.imagenes[t]])),
    ...(cambios.responsableSstCargo !== undefined ? { responsableSstCargo: empresa.responsableSstCargo } : {}),
    ...(cambios.representanteLegalCargo !== undefined ? { representanteLegalCargo: empresa.representanteLegalCargo } : {}),
    ...(cambios.proyectoNombre !== undefined ? { proyectoNombre: empresa.proyectoNombre } : {}),
  };
}

/** Código que no existe: el QR de la muestra lleva a "certificado no encontrado". */
const CODIGO_MUESTRA = 'VISTA-PREVIA';

function datosDeMuestra(empresa: EmpresaCertificado, cambios: CambiosMarcaEmpresa, fecha: string): DatosCertificado {
  const { cargoResponsableSst: sst, cargoRepresentanteLegal: representante } = cambios;
  return {
    empresa: empresa.nombre,
    nit: empresa.nit,
    nombre: 'Persona de Ejemplo',
    cedula: '1234567890',
    cargo: 'Auxiliar de obra',
    tipo: 'Trabajador',
    curso: 'Inducción SG-SST',
    puntaje: 10,
    total: 10,
    fecha,
    responsable_sst: empresa.responsableSst,
    representante_legal: empresa.representanteLegal,
    responsable_sst_cargo: sst === undefined ? empresa.responsableSstCargo : sst,
    representante_legal_cargo: representante === undefined ? empresa.representanteLegalCargo : representante,
    requiere_peligros: true,
    intensidad_horas: INTENSIDAD_HORAS_INDUCCION,
  };
}

async function vistaPrevia(ctx: AdminEmpresaServiceDeps, admin: AdminSesionActiva, cambios: CambiosMarcaEmpresa): Promise<PdfCertificado> {
  const empresa = await empresaDe(ctx, admin);
  const nuevas = await leerImagenes(cambios);
  // Solo se leen de Storage las que no cambian.
  const rutas: RutasMarca = {
    logo: nuevas.has('logo') ? null : empresa.imagenes.logo,
    firma_sst: nuevas.has('firma_sst') ? null : empresa.imagenes.firma_sst,
    firma_representante: nuevas.has('firma_representante') ? null : empresa.imagenes.firma_representante,
  };
  const { imagenes } = await cargarMarca(ctx.marca, rutas);
  const contenido = await generarPdfCertificado({
    codigo: CODIGO_MUESTRA,
    datos: datosDeMuestra(empresa, cambios, fechaBogota(ctx.ahora())),
    urlVerificacion: urlVerificacion(ctx.publicSiteUrl, CODIGO_MUESTRA),
    imagenes: {
      logo: nuevas.get('logo')?.contenido ?? imagenes.logo,
      firmaSst: nuevas.get('firma_sst')?.contenido ?? imagenes.firmaSst,
      firmaRepresentante: nuevas.get('firma_representante')?.contenido ?? imagenes.firmaRepresentante,
    },
    muestra: true,
  });
  return { contenido, nombreArchivo: 'certificado-vista-previa.pdf' };
}

export function createAdminEmpresaService(deps: AdminEmpresaServiceDeps): AdminEmpresaService {
  return {
    configuracion: (admin) => configuracion(deps, admin),
    imagen: (...args) => imagen(deps, ...args),
    guardar: (...args) => guardar(deps, ...args),
    vistaPrevia: (...args) => vistaPrevia(deps, ...args),
  };
}
