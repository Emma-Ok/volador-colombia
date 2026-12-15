import { useState } from 'react';
import type { EmpresaOrigen, EmpresasOrigen } from '@volador/shared';
import type { ApiResult } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { adminContent } from '@modules/admin/data/admin.data';
import { ingresarAdminHref } from '@modules/admin/lib/admin';
import { nuevoOrden } from '@modules/admin/lib/asistencia';
import { asistenciaAdminApi } from './asistenciaAdminApi';
import type { AvisoConfig } from './useConfigReportes';

/** Qué formulario está abierto: el de una empresa, el de una nueva o ninguno. */
type Abierto = { readonly tipo: 'editar'; readonly id: string } | { readonly tipo: 'nueva' } | null;

/** Catálogo de empresas: cada cambio se guarda por separado y la respuesta trae la lista completa en orden. */
export function useEmpresasOrigen(inicial: readonly EmpresaOrigen[], guardado: string) {
  const [empresas, setEmpresas] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [abierto, setAbierto] = useState<Abierto>(null);
  const [aviso, setAviso] = useState<AvisoConfig | null>(null);

  const aplicar = async (pedido: Promise<ApiResult<EmpresasOrigen>>) => {
    setOcupado(true);
    setAviso(null);
    const result = await pedido;
    setOcupado(false);
    if (result.ok) {
      setEmpresas(result.data.empresas);
      setAbierto(null);
      return setAviso({ tipo: 'ok', texto: guardado });
    }
    if (result.status === 401) window.location.assign(ingresarAdminHref(window.location.pathname));
    setAviso({ tipo: 'error', texto: mensajeDeError(result, { respaldo: adminContent.errores.network }) });
  };

  return {
    empresas,
    ocupado,
    abierto,
    aviso,
    abrir: (siguiente: Abierto) => {
      setAviso(null);
      setAbierto(siguiente);
    },
    crear: (nombre: string) => void aplicar(asistenciaAdminApi.crearEmpresa({ nombre })),
    renombrar: (id: string, nombre: string) => void aplicar(asistenciaAdminApi.cambiarEmpresa(id, { nombre })),
    activar: (id: string, activo: boolean) => void aplicar(asistenciaAdminApi.cambiarEmpresa(id, { activo })),
    mover: (id: string, paso: -1 | 1) => void aplicar(asistenciaAdminApi.cambiarEmpresa(id, { orden: nuevoOrden(empresas, id, paso) })),
  };
}

export type ControlEmpresas = ReturnType<typeof useEmpresasOrigen>;
