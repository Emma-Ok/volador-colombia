import { useState } from 'react';
import type { AdminContratistaDetalleTexts } from '@modules/admin/domain/types';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { enlaceArchivoContratista } from '@modules/admin/services/adminApi';

/** Error para mostrar de una respuesta fallida (la sesión vencida lleva a ingresar). */
export function problemaDe(
  result: { readonly status: number; readonly message?: string | undefined },
  texts: AdminContratistaDetalleTexts,
): string {
  if (result.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
  return result.status === 0 || !result.message ? texts.networkError : result.message;
}

/** Abre un soporte con su enlace firmado de 60 s (queda en la auditoría). */
export function useSoporteContratista(texts: AdminContratistaDetalleTexts, onError: (error: string) => void) {
  const [abriendo, setAbriendo] = useState<string | null>(null);

  const abrir = async (archivoId: string) => {
    if (abriendo) return;
    setAbriendo(archivoId);
    const result = await enlaceArchivoContratista(archivoId);
    setAbriendo(null);
    if (result.ok) {
      window.open(result.data.url, '_blank', 'noopener,noreferrer');
      return;
    }
    const problema = problemaDe(result, texts);
    if (result.status !== 401) onError(problema);
  };

  return { abriendo, abrir };
}
