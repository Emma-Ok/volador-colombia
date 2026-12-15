import { useState } from 'react';
import type { RangoAsistencias } from '@volador/shared';
import { mensajeDeError } from '@core/api/mensajes';
import { descargarBlob } from '@core/lib/descargarBlob';
import type { AdminAsistenciaTexts } from '@modules/admin/data/admin.asistencia.data';
import { hoyBogota, ingresarAdminHref } from '@modules/admin/lib/admin';
import { problemaRango, rangoDelMes } from '@modules/admin/lib/asistencia';
import { asistenciaAdminApi } from '@modules/admin/services/asistenciaAdminApi';

/** Rango de fechas (por defecto, el mes en curso) y descarga del CSV de un módulo. */
export function useDescargaAsistencia(cursoId: string, texts: AdminAsistenciaTexts['descarga']) {
  const [rango, setRango] = useState<RangoAsistencias>(() => rangoDelMes(hoyBogota()));
  const [error, setError] = useState<string | null>(null);
  const [descargando, setDescargando] = useState(false);

  const cambiar = (cambio: Partial<RangoAsistencias>) => {
    setError(null);
    setRango((r) => ({ ...r, ...cambio }));
  };

  const descargar = async () => {
    if (descargando) return;
    const problema = problemaRango(rango.desde, rango.hasta);
    if (problema) return setError(texts[problema]);
    setDescargando(true);
    setError(null);
    const result = await asistenciaAdminApi.csv(cursoId, rango.desde, rango.hasta);
    setDescargando(false);
    if (result.ok) return descargarBlob(result.data, `asistencia-${rango.desde}-a-${rango.hasta}.csv`);
    if (result.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setError(mensajeDeError(result, { respaldo: texts.error }));
  };

  return { rango, cambiar, error, descargando, descargar };
}
