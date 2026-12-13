import { useState } from 'react';
import type { PlazoCapacitacionEmpresa } from '@volador/shared';
import { API_ADMIN } from '@volador/shared/reglas';
import { json, pedir, type FalloApi } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import type { PlazoCapacitacionTexts } from '@modules/admin/data/admin.plazoCapacitacion.data';
import { formatTemplate, ingresarAdminHref } from '@modules/admin/lib/admin';
import {
  borradorPlazoCapacitacion,
  configDe,
  erroresPlazoCapacitacion,
  esAplicarPlazoResultado,
  esPlazoCapacitacionEmpresa,
  fechaCorta,
  type BorradorPlazoCapacitacion,
} from '@modules/admin/lib/plazoCapacitacion';
import type { AvisoConfig } from '@modules/admin/services/useConfigReportes';

/** Tarjeta del plazo de la capacitación en Plazos: guardar la configuración y aplicarla a las pendientes sin fecha. */
export function usePlazoCapacitacion(inicial: PlazoCapacitacionEmpresa, texts: PlazoCapacitacionTexts['config']) {
  const [guardado, setGuardado] = useState(inicial);
  const [borrador, setBorrador] = useState<BorradorPlazoCapacitacion>(() => borradorPlazoCapacitacion(inicial));
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);
  const [confirmando, setConfirmando] = useState(false);
  const errores = erroresPlazoCapacitacion(borrador, texts);
  const inicialBorrador = borradorPlazoCapacitacion(guardado);
  const hayCambios = borrador.dias.trim() !== inicialBorrador.dias || borrador.aviso.trim() !== inicialBorrador.aviso;
  const puedeGuardar = hayCambios && Object.keys(errores).length === 0 && !ocupado;
  /** El botón aparece con el plazo ya guardado (no con el borrador) y si hay a quién aplicarlo. */
  const puedeAplicar = guardado.diasParaCompletar !== null && guardado.pendientesSinFecha > 0 && !hayCambios;

  const fallo = (r: FalloApi) => {
    if (r.status === 401) return window.location.assign(ingresarAdminHref(window.location.pathname));
    setAviso({ tipo: 'error', texto: mensajeDeError(r, { respaldo: adminContent.errores.network }) });
  };

  const cambiar = (cambio: Partial<BorradorPlazoCapacitacion>) => {
    setBorrador((actual) => ({ ...actual, ...cambio }));
    setAviso(null);
  };

  const guardar = async () => {
    if (!puedeGuardar) return;
    setOcupado(true);
    const r = await pedir(API_ADMIN.plazoCapacitacion, json('PUT', configDe(borrador)), esPlazoCapacitacionEmpresa);
    setOcupado(false);
    if (!r.ok) return fallo(r);
    setGuardado(r.data);
    setBorrador(borradorPlazoCapacitacion(r.data));
    setAviso({ tipo: 'ok', texto: texts.guardado });
  };

  const aplicar = async () => {
    setOcupado(true);
    const r = await pedir(API_ADMIN.plazoCapacitacionAplicar, json('POST', {}), esAplicarPlazoResultado);
    setOcupado(false);
    setConfirmando(false);
    if (!r.ok) return fallo(r);
    setGuardado((g) => ({ ...g, pendientesSinFecha: 0 }));
    setAviso({ tipo: 'ok', texto: formatTemplate(texts.aplicado, { n: r.data.personas, fecha: fechaCorta(r.data.fechaLimite) }) });
  };

  return {
    guardado,
    borrador,
    errores,
    ocupado,
    aviso,
    puedeGuardar,
    puedeAplicar,
    confirmando,
    setConfirmando,
    cambiar,
    guardar,
    aplicar,
  };
}
