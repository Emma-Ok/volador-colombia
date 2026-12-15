import { useState } from 'react';
import type { AsistenciasPersona } from '@volador/shared';
import { mensajeDeError } from '@core/api/mensajes';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { asistenciaAdminApi } from '@modules/admin/services/asistenciaAdminApi';

export type EstadoAsistencias =
  | { readonly tipo: 'inicial' }
  | { readonly tipo: 'cargando' }
  | { readonly tipo: 'listo'; readonly datos: AsistenciasPersona }
  | { readonly tipo: 'error'; readonly mensaje: string };

/** Carga las asistencias solo con "Ver asistencias": cada consulta queda en la auditoría. */
export function useAsistenciasPersona(personaId: string, respaldo: string) {
  const [estado, setEstado] = useState<EstadoAsistencias>({ tipo: 'inicial' });

  const cargar = async () => {
    if (estado.tipo === 'cargando') return;
    setEstado({ tipo: 'cargando' });
    const result = await asistenciaAdminApi.dePersona(personaId);
    if (result.ok) return setEstado({ tipo: 'listo', datos: result.data });
    if (result.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setEstado({ tipo: 'error', mensaje: mensajeDeError(result, { respaldo }) });
  };

  return { estado, cargar };
}
