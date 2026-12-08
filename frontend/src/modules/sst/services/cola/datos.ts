import type { EnviarFormatoPayload, EnviarRespuestasPayload, IdentificacionPayload } from '@volador/shared';
import type { Audiencia, RequisitoContratista } from '@volador/shared/reglas';
import type { ApiResult, ErrorApi } from '@core/api/cliente';
import type { Pendiente } from '@core/pwa/cola/tipos';
import { RECORRIDOS } from '@modules/sst/lib/recorrido';
import {
  completarActividad,
  enviarFormato,
  enviarRespuestas,
  registrarPeligros,
  subirDocumento,
} from '@modules/sst/services/capacitacionApi';

/**
 * Lo que el recorrido deja en la cola sin señal. Cada uno sale por la misma API que con red; el servidor sigue
 * decidiendo todo (calificación, validación, estado).
 */
export type DatosSst =
  | { readonly tipo: 'formato'; readonly audiencia: Audiencia; readonly actividadId: string; readonly payload: EnviarFormatoPayload }
  | { readonly tipo: 'peligros'; readonly audiencia: Audiencia; readonly payload: IdentificacionPayload }
  | { readonly tipo: 'respuestas'; readonly audiencia: Audiencia; readonly payload: EnviarRespuestasPayload }
  | { readonly tipo: 'completar'; readonly audiencia: Audiencia; readonly actividadId: string }
  | {
      readonly tipo: 'subida';
      readonly requisito: RequisitoContratista;
      readonly extra: { readonly dosis?: number; readonly fecha?: string; readonly vigencia?: string };
      readonly archivo: Blob;
      readonly nombre: string;
    };

export type TipoSst = DatosSst['tipo'];
export type PendienteSst = Pendiente<DatosSst>;

const TIPOS: ReadonlySet<string> = new Set<TipoSst>(['formato', 'peligros', 'respuestas', 'completar', 'subida']);

/**
 * Respuestas que significan "ya estaba": el envío llegó antes (se perdió la respuesta por la señal) o en otra
 * pestaña. El servidor no los duplica por su propia regla (un formato, una identificación y una calificación por
 * persona); las subidas, por la clave de idempotencia.
 */
const DUPLICADOS: Readonly<Record<TipoSst, readonly string[]>> = {
  formato: ['formato_enviado'],
  peligros: ['peligros_registrados'],
  respuestas: ['intento_cerrado'],
  completar: [],
  subida: [],
};

export function esDuplicadoSst(p: PendienteSst, error: ErrorApi): boolean {
  return error.status === 409 && DUPLICADOS[p.datos.tipo].includes(error.codigo);
}

/** Guarda de lo leído de IndexedDB (lo escribió esta app, pero puede venir de una versión anterior). */
export function esPendienteSst(valor: unknown): valor is PendienteSst {
  if (typeof valor !== 'object' || valor === null) return false;
  const v = valor as Record<string, unknown>;
  const datos = v['datos'];
  return (
    typeof v['id'] === 'string' &&
    typeof v['ref'] === 'string' &&
    typeof v['dueno'] === 'string' &&
    typeof datos === 'object' &&
    datos !== null &&
    TIPOS.has(String((datos as Record<string, unknown>)['tipo']))
  );
}

/** Envía una pendiente por la API del recorrido. Las subidas llevan `pendiente.id` como `Idempotency-Key`. */
export function ejecutarSst(p: PendienteSst): Promise<ApiResult<unknown>> {
  const { datos } = p;
  switch (datos.tipo) {
    case 'formato':
      return enviarFormato(RECORRIDOS[datos.audiencia].api, datos.actividadId, datos.payload);
    case 'peligros':
      return registrarPeligros(RECORRIDOS[datos.audiencia].api, datos.payload);
    case 'respuestas':
      return enviarRespuestas(RECORRIDOS[datos.audiencia].api, datos.payload);
    case 'completar':
      return completarActividad(RECORRIDOS[datos.audiencia].api, datos.actividadId);
    case 'subida': {
      const archivo = new File([datos.archivo], datos.nombre, { type: datos.archivo.type });
      return subirDocumento(datos.requisito, archivo, datos.extra, { clave: p.id });
    }
  }
}
