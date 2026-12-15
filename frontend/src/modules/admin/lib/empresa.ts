import type { ConfiguracionEmpresa, MarcaEmpresaPayload } from '@volador/shared';
import {
  IMAGENES_EMPRESA,
  LIMITES_EMPRESA,
  TIPOS_IMAGEN_EMPRESA,
  listaImagenes,
  type EstadoImagenEmpresa,
  type ImagenEmpresa,
} from '@volador/shared/empresa-reglas';
import type { AdminEmpresaTexts } from '@modules/admin/data/admin.empresa.data';

/** Imagen elegida y aún sin guardar, como `data:`; `null` = quitarla al guardar; sin la clave no cambia. */
export interface BorradorEmpresa {
  readonly imagenes: Partial<Record<ImagenEmpresa, string | null>>;
  readonly proyectoNombre: string;
  readonly cargoResponsableSst: string;
  readonly cargoRepresentanteLegal: string;
}

export function esConfiguracionEmpresa(v: unknown): v is ConfiguracionEmpresa {
  return typeof v === 'object' && v !== null && 'imagenes' in v && 'responsableSst' in v && 'representanteLegal' in v;
}

export function borradorDe(config: ConfiguracionEmpresa): BorradorEmpresa {
  return {
    imagenes: {},
    proyectoNombre: config.proyectoNombre,
    cargoResponsableSst: config.responsableSst.cargo ?? '',
    cargoRepresentanteLegal: config.representanteLegal.cargo ?? '',
  };
}

const sinPrefijo = (dataUrl: string) => dataUrl.slice(dataUrl.indexOf(',') + 1);

/** Solo lo que cambió respecto a lo guardado; `null` si no hay nada que guardar. */
export function cambiosDe(config: ConfiguracionEmpresa, borrador: BorradorEmpresa): MarcaEmpresaPayload | null {
  const imagenes = Object.fromEntries(
    Object.entries(borrador.imagenes).map(([tipo, dataUrl]) => [tipo, dataUrl === null ? null : sinPrefijo(dataUrl)]),
  );
  const proyecto = borrador.proyectoNombre.trim();
  const sst = borrador.cargoResponsableSst.trim();
  const representante = borrador.cargoRepresentanteLegal.trim();
  const cambios: MarcaEmpresaPayload = {
    ...(Object.keys(imagenes).length > 0 ? { imagenes } : {}),
    // Vacío no se guarda: los formularios siempre nombran el proyecto.
    ...(proyecto && proyecto !== config.proyectoNombre ? { proyectoNombre: proyecto } : {}),
    ...(sst !== (config.responsableSst.cargo ?? '') ? { cargoResponsableSst: sst } : {}),
    ...(representante !== (config.representanteLegal.cargo ?? '') ? { cargoRepresentanteLegal: representante } : {}),
  };
  return Object.keys(cambios).length > 0 ? cambios : null;
}

/** Líneas del aviso permanente mientras falte alguna imagen (según lo guardado, no el borrador). */
export function avisosDeFaltantes(config: ConfiguracionEmpresa, texts: AdminEmpresaTexts['faltan']): string[] {
  const con = (estado: EstadoImagenEmpresa) => listaImagenes(IMAGENES_EMPRESA.filter((t) => config.imagenes[t].estado === estado));
  const sinCargar = con('sin_cargar');
  const noDisponible = con('no_disponible');
  return [
    ...(sinCargar ? [texts.sinCargar.replace('{lista}', () => sinCargar)] : []),
    ...(noDisponible ? [texts.noDisponible.replace('{lista}', () => noDisponible)] : []),
  ];
}

/** Medidas para que quepa en `ladoNavegador` sin agrandarla. */
export function medidasImagen(ancho: number, alto: number) {
  const escala = Math.min(1, LIMITES_EMPRESA.ladoNavegador / Math.max(ancho, alto, 1));
  return { ancho: Math.max(1, Math.round(ancho * escala)), alto: Math.max(1, Math.round(alto * escala)) };
}

const pesoDe = (dataUrl: string) => Math.floor((sinPrefijo(dataUrl).length * 3) / 4);

export type ImagenLeida = { readonly ok: true; readonly dataUrl: string } | { readonly ok: false; readonly motivo: 'imagen' | 'peso' };

/**
 * Archivo elegido → `data:` listo para enviar. Se vuelve a dibujar (máx. 1200 px, conserva la transparencia del PNG):
 * así pesa poco y se descartan los metadatos de la foto.
 */
export async function leerImagen(archivo: File): Promise<ImagenLeida> {
  if (!(TIPOS_IMAGEN_EMPRESA as readonly string[]).includes(archivo.type)) return { ok: false, motivo: 'imagen' };
  const url = URL.createObjectURL(archivo);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const { ancho, alto } = medidasImagen(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = ancho;
    canvas.height = alto;
    const ctx = canvas.getContext('2d');
    if (!ctx) return { ok: false, motivo: 'imagen' };
    ctx.drawImage(img, 0, 0, ancho, alto);
    const dataUrl = canvas.toDataURL(archivo.type, 0.9);
    return pesoDe(dataUrl) > LIMITES_EMPRESA.imagenBytes ? { ok: false, motivo: 'peso' } : { ok: true, dataUrl };
  } catch {
    return { ok: false, motivo: 'imagen' };
  } finally {
    URL.revokeObjectURL(url);
  }
}
