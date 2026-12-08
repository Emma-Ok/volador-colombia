import { useState, type SubmitEvent } from 'react';
import type { VideosContenido } from '@volador/shared';
import { REGLAS_VIDEO } from '@volador/shared/reglas';
import type { AdminVideosTexts } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import { subirAStream, videosApi, type AdminResult } from '@modules/admin/services/adminApi';
import { mensajeDeError } from '@core/api/mensajes';

export const MAX_MB = Math.round(REGLAS_VIDEO.maxBytes / (1024 * 1024));

/** Estado del gestor de videos: datos del servidor, ocupado, error, aviso y progreso de la subida a Stream. */
export function useVideosPanel(inicial: VideosContenido, t: AdminVideosTexts, networkError: string) {
  const [datos, setDatos] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<number | null>(null);
  async function ejecutar(accion: () => Promise<AdminResult<VideosContenido>>, mensaje: string | null): Promise<boolean> {
    setOcupado(true);
    setError(null);
    setAviso(null);
    const r = await accion();
    setOcupado(false);
    if (r.ok) {
      setDatos(r.data);
      setAviso(mensaje);
      return true;
    }
    if (r.status === 401) window.location.reload();
    setError(mensajeDeError(r, { respaldo: networkError }));
    return false;
  }

  const subir = async (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const titulo = String(new FormData(form).get('titulo') ?? '').trim();
    const archivo = (form.elements.namedItem('archivo') as HTMLInputElement | null)?.files?.[0];
    setError(null);
    setAviso(null);
    if (!archivo) return setError(t.subir.sinArchivo);
    if (archivo.size > REGLAS_VIDEO.maxBytes) return setError(formatTemplate(t.subir.muyGrande, { mb: MAX_MB }));
    setOcupado(true);
    const pedido = await videosApi.crearSubida(titulo);
    if (!pedido.ok) {
      setOcupado(false);
      if (pedido.status === 401) window.location.reload();
      return setError(mensajeDeError(pedido, { respaldo: networkError }));
    }
    setProgreso(0);
    const subido = await subirAStream(pedido.data.uploadUrl, archivo, setProgreso);
    setProgreso(null);
    if (!subido) {
      setOcupado(false);
      return setError(t.subir.fallo);
    }
    form.reset();
    await ejecutar(() => videosApi.listar(), t.subir.listo);
  };

  const registrar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const f = new FormData(form);
    const duracion = Number(f.get('duracion'));
    void ejecutar(
      () =>
        videosApi.registrarManual({
          titulo: String(f.get('titulo') ?? '').trim(),
          streamUid: String(f.get('streamUid') ?? '')
            .trim()
            .toLowerCase(),
          duracionSeg: Number.isInteger(duracion) && duracion > 0 ? duracion : null,
          porcentajeMinimo: Number(f.get('porcentaje')) || REGLAS_VIDEO.porcentajeMinimo.defecto,
        }),
      t.guardado,
    ).then((ok) => ok && form.reset());
  };

  return { datos, ocupado, error, aviso, progreso, ejecutar, subir, registrar };
}
