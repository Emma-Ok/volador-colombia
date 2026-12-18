import { createContext, useContext } from 'react';
import { API_CONTRATISTAS, API_SST, apiRecorrido, type ApiRecorrido, type Audiencia } from '@volador/shared/reglas';
import { capacitacionContent } from '@modules/sst/data/capacitacion.data';

/**
 * Recorrido de cada audiencia (0012): el mismo shell (panel lateral, módulos, formatos, certificado) sobre otra
 * API (`/api/sst` o `/api/contratistas`) y otras rutas (`/sst` o `/contratistas`). La isla raíz (`ProgramaShell`)
 * lo provee por contexto; las páginas SSR lo eligen por la ruta.
 */
export interface RutasRecorrido {
  readonly inicio: string;
  readonly actividadBase: string;
  readonly certificado: string;
  readonly avisos: string;
}

export interface Recorrido {
  readonly audiencia: Audiencia;
  readonly api: ApiRecorrido;
  readonly rutas: RutasRecorrido;
}

const { routes } = capacitacionContent;

/**
 * API de la inducción de trabajadores y contratistas (las dos audiencias de persona). Se ve dentro del recorrido de cada
 * una (`/sst/induccion`, `/contratistas/induccion`): solo se usa su API; las rutas de abajo son las de `/induccion`.
 */
const API_INDUCCION = apiRecorrido('/api/induccion');

export const RECORRIDOS: Readonly<Record<Audiencia, Recorrido>> = {
  trabajador: {
    audiencia: 'trabajador',
    api: API_SST,
    rutas: { inicio: routes.inicio, actividadBase: routes.actividadBase, certificado: routes.certificado, avisos: routes.avisos },
  },
  contratista: { audiencia: 'contratista', api: API_CONTRATISTAS, rutas: routes.contratistas },
  induccion: { audiencia: 'induccion', api: API_INDUCCION, rutas: routes.induccion },
};

export const RecorridoContext = createContext<Recorrido>(RECORRIDOS.trabajador);

/** Recorrido de la isla (API y rutas de la audiencia de la página). */
export function useRecorrido(): Recorrido {
  return useContext(RecorridoContext);
}
