import { useState } from 'react';
import type { PlazosEmpresa } from '@volador/shared';
import { API_ADMIN } from '@volador/shared/reglas';
import { json, pedir } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import type { AdminPlazosTexts } from '@modules/admin/data/admin.plazos.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { borradorPlazos, erroresPlazos, esPlazosEmpresa, hayCambiosPlazos, plazosDe, type BorradorPlazos } from '@modules/admin/lib/plazos';
import type { AvisoConfig } from '@modules/admin/services/useConfigReportes';

/** Plazos de la empresa: se editan juntos y se guardan de una vez (`PUT /api/admin/plazos`). */
export function useConfigPlazos(inicial: PlazosEmpresa, texts: AdminPlazosTexts) {
  const [guardado, setGuardado] = useState(inicial);
  const [borrador, setBorrador] = useState<BorradorPlazos>(() => borradorPlazos(inicial));
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);
  const errores = erroresPlazos(borrador, texts);
  const puedeGuardar = hayCambiosPlazos(guardado, borrador) && Object.keys(errores).length === 0 && !ocupado;

  const cambiar = (cambio: Partial<BorradorPlazos>) => {
    setBorrador((actual) => ({ ...actual, ...cambio }));
    setAviso(null);
  };

  const guardar = async () => {
    if (!puedeGuardar) return;
    setOcupado(true);
    const r = await pedir(API_ADMIN.plazos, json('PUT', plazosDe(borrador)), esPlazosEmpresa);
    setOcupado(false);
    if (r.ok) {
      setGuardado(r.data);
      setBorrador(borradorPlazos(r.data));
      return setAviso({ tipo: 'ok', texto: texts.guardado });
    }
    if (r.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setAviso({ tipo: 'error', texto: mensajeDeError(r, { respaldo: adminContent.errores.network }) });
  };

  return { guardado, borrador, errores, ocupado, aviso, puedeGuardar, cambiar, guardar };
}
