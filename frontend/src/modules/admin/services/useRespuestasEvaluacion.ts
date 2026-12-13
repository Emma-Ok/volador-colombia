import { useState } from 'react';
import type { RespuestasPersona } from '@volador/shared';
import { mensajeDeError } from '@core/api/mensajes';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { respuestasEvaluacion } from '@modules/admin/services/adminApi';

export type EstadoRespuestas =
  | { readonly tipo: 'inicial' }
  | { readonly tipo: 'cargando' }
  | { readonly tipo: 'listo'; readonly datos: RespuestasPersona }
  | { readonly tipo: 'error'; readonly mensaje: string };

/**
 * Carga las respuestas SOLO cuando el admin lo pide ("Ver respuestas"): cada consulta queda en la auditoría, así que
 * no se piden con la ficha.
 */
export function useRespuestasEvaluacion(personaId: string, networkError: string) {
  const [estado, setEstado] = useState<EstadoRespuestas>({ tipo: 'inicial' });

  const cargar = async () => {
    if (estado.tipo === 'cargando') return;
    setEstado({ tipo: 'cargando' });
    const result = await respuestasEvaluacion(personaId);
    if (result.ok) return setEstado({ tipo: 'listo', datos: result.data });
    if (result.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setEstado({ tipo: 'error', mensaje: mensajeDeError(result, { respaldo: networkError }) });
  };

  return { estado, cargar };
}
