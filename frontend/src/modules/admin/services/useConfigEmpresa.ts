import { useState } from 'react';
import type { ConfiguracionEmpresa } from '@volador/shared';
import type { ImagenEmpresa } from '@volador/shared/empresa-reglas';
import type { FalloApi } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { abrirPdf } from '@core/lib/abrirPdf';
import { adminContent } from '@modules/admin/data/admin.data';
import type { AdminEmpresaTexts } from '@modules/admin/data/admin.empresa.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { borradorDe, cambiosDe, leerImagen, type BorradorEmpresa } from '@modules/admin/lib/empresa';
import { empresaApi } from './empresaApi';
import type { AvisoConfig } from './useConfigReportes';

/** Borrador del logo, las firmas y los cargos: se previsualiza y se guarda todo junto. */
export function useConfigEmpresa(inicial: ConfiguracionEmpresa, texts: AdminEmpresaTexts) {
  const [config, setConfig] = useState(inicial);
  const [borrador, setBorrador] = useState<BorradorEmpresa>(() => borradorDe(inicial));
  const [ocupado, setOcupado] = useState<'guardando' | 'vista' | null>(null);
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);
  const cambios = cambiosDe(config, borrador);

  const fallar = (error: FalloApi, respaldo: string) => {
    if (error.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
    setAviso({ tipo: 'error', texto: mensajeDeError(error, { respaldo }) });
  };

  const cambiar = (parte: Partial<Omit<BorradorEmpresa, 'imagenes'>>) => {
    setAviso(null);
    setBorrador((b) => ({ ...b, ...parte }));
  };

  const ponerImagen = (tipo: ImagenEmpresa, valor: string | null) => {
    setAviso(null);
    setBorrador((b) => ({ ...b, imagenes: { ...b.imagenes, [tipo]: valor } }));
  };

  const deshacerImagen = (tipo: ImagenEmpresa) => {
    setAviso(null);
    setBorrador((b) => ({ ...b, imagenes: Object.fromEntries(Object.entries(b.imagenes).filter(([t]) => t !== tipo)) }));
  };

  const elegirArchivo = async (tipo: ImagenEmpresa, archivo: File) => {
    const leida = await leerImagen(archivo);
    if (leida.ok) return ponerImagen(tipo, leida.dataUrl);
    setAviso({ tipo: 'error', texto: leida.motivo === 'peso' ? texts.errorPeso : texts.errorImagen });
  };

  const guardar = async () => {
    if (!cambios || ocupado) return;
    setOcupado('guardando');
    setAviso(null);
    const result = await empresaApi.guardar(cambios);
    setOcupado(null);
    if (!result.ok) return fallar(result, adminContent.errores.network);
    setConfig(result.data);
    setBorrador(borradorDe(result.data));
    setAviso({ tipo: 'ok', texto: texts.guardado });
  };

  const verPrevia = async () => {
    if (ocupado) return;
    setOcupado('vista');
    setAviso(null);
    const ventana = window.open('', '_blank');
    const result = await empresaApi.vistaPrevia(cambios ?? {});
    setOcupado(null);
    if (result.ok) return abrirPdf(ventana, result.data, 'certificado-vista-previa.pdf');
    ventana?.close();
    fallar(result, texts.errorVista);
  };

  return { config, borrador, cambios, ocupado, aviso, cambiar, ponerImagen, deshacerImagen, elegirArchivo, guardar, verPrevia };
}
export type ControlEmpresa = ReturnType<typeof useConfigEmpresa>;
