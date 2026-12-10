import type { ConfiguracionEmpresa, MarcaEmpresaPayload } from '@volador/shared';
import { API_ADMIN as RUTAS } from '@volador/shared/reglas';
import { esBlob, json, pedir, type ApiResult } from '@core/api/cliente';
import { esConfiguracionEmpresa } from '@modules/admin/lib/empresa';

/** Cliente de `/api/admin/empresa` (solo rol sst). Hasta 45 s: lleva las imágenes y el servidor las comprueba. */
const OPCIONES = { timeoutMs: 45_000 } as const;

export const empresaApi = {
  guardar: (cambios: MarcaEmpresaPayload): Promise<ApiResult<ConfiguracionEmpresa>> =>
    pedir(RUTAS.empresa, json('PUT', cambios), esConfiguracionEmpresa, OPCIONES),
  vistaPrevia: (cambios: MarcaEmpresaPayload): Promise<ApiResult<Blob>> =>
    pedir(RUTAS.empresaVistaPrevia, json('POST', cambios), esBlob, { ...OPCIONES, leer: 'blob' }),
};
