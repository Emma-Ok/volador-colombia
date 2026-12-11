import type { BandejaAvisos } from '@volador/shared';
import type { ApiRecorrido } from '@volador/shared/reglas';
import { json, obtener, pedir, type ApiResult } from '@core/api/cliente';
import { esBandejaAvisos } from '@modules/sst/lib/avisos';

/** Bandeja de la persona con sesión; leer responde con la bandeja completa ya actualizada. */
export const avisosApi = {
  bandeja: (api: ApiRecorrido): Promise<ApiResult<BandejaAvisos>> => obtener(api.avisos, esBandejaAvisos),
  leer: (api: ApiRecorrido, id: string): Promise<ApiResult<BandejaAvisos>> => pedir(api.avisoLeer(id), json('POST', {}), esBandejaAvisos),
  leerTodos: (api: ApiRecorrido): Promise<ApiResult<BandejaAvisos>> => pedir(api.avisosLeerTodos, json('POST', {}), esBandejaAvisos),
};
