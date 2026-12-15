import { useState } from 'react';
import type { PreregistroPersona } from '@volador/shared';
import type { ApiResult } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import type { AdminAsistenciaTexts } from '@modules/admin/data/admin.asistencia.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { borradorDeFicha, cambiosDeFicha, type BorradorFicha, type ErroresFicha } from '@modules/admin/lib/asistencia';
import { asistenciaAdminApi } from './asistenciaAdminApi';
import type { AvisoConfig } from './useConfigReportes';

interface Editando {
  readonly persona: PreregistroPersona;
  readonly borrador: BorradorFicha;
}

/** Corrección del pre-registro en la ficha: se carga al abrirla y solo se envía lo que cambió. */
export function usePreregistro(personaId: string, texts: AdminAsistenciaTexts['preregistro']) {
  const [editando, setEditando] = useState<Editando | null>(null);
  const [errores, setErrores] = useState<ErroresFicha>({});
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);

  const aplicar = async (pedido: Promise<ApiResult<PreregistroPersona>>, exito: AvisoConfig | null) => {
    setOcupado(true);
    setAviso(null);
    const result = await pedido;
    setOcupado(false);
    if (result.ok) {
      setEditando({ persona: result.data, borrador: borradorDeFicha(result.data) });
      return setAviso(exito);
    }
    if (result.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
    setAviso({ tipo: 'error', texto: mensajeDeError(result, { respaldo: texts.error }) });
  };

  const guardar = () => {
    if (!editando || ocupado) return;
    const r = cambiosDeFicha(editando.persona, editando.borrador);
    if ('errores' in r) return setErrores(r.errores);
    if (!r.cambios) return setAviso({ tipo: 'ok', texto: texts.sinCambios });
    void aplicar(asistenciaAdminApi.corregirPreregistro(personaId, r.cambios), { tipo: 'ok', texto: texts.guardado });
  };

  const cambiar = (cambio: Partial<BorradorFicha>) => {
    setErrores({});
    setAviso(null);
    setEditando((e) => e && { ...e, borrador: { ...e.borrador, ...cambio } });
  };

  return {
    editando,
    errores,
    ocupado,
    aviso,
    cargar: () => void aplicar(asistenciaAdminApi.preregistro(personaId), null),
    cambiar,
    guardar,
  };
}

export type ControlPreregistro = ReturnType<typeof usePreregistro>;
