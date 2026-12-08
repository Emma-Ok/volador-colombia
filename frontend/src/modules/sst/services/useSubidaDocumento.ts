import { useEffect, useReducer, useRef } from 'react';
import type { DocumentosContratista } from '@volador/shared';
import { REGLAS_DOCUMENTOS, type RequisitoContratista } from '@volador/shared/reglas';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { reducirFoto } from '@modules/sst/lib/comprimirImagen';
import { useTrabajoEnCurso } from '@modules/sst/lib/trabajoEnCurso';
import { nuevaClaveSubida, subirDocumento, type ApiResult } from '@modules/sst/services/capacitacionApi';

/** Aplica la respuesta del servidor al panel; devuelve el error a mostrar o `null` si salió bien. */
export type Aplicar = (result: ApiResult<DocumentosContratista>, exito: string) => string | null;

export interface EstadoSubida {
  readonly archivo: File | null;
  /** Tamaño original cuando la foto se redujo antes de subirla (para mostrar el ahorro). */
  readonly original: number | null;
  readonly preparando: boolean;
  readonly fecha: string;
  readonly error: string | null;
  readonly aviso: string | null;
  readonly enviando: boolean;
  readonly progreso: number;
  /** Tras un fallo de red o de tiempo, el botón dice "Reintentar" (el archivo sigue elegido). */
  readonly reintentable: boolean;
}

export const SUBIDA_INICIAL: EstadoSubida = {
  archivo: null,
  original: null,
  preparando: false,
  fecha: '',
  error: null,
  aviso: null,
  enviando: false,
  progreso: 0,
  reintentable: false,
};

export type AccionSubida =
  | { readonly tipo: 'elegido'; readonly archivo: File | null }
  | { readonly tipo: 'preparado'; readonly archivo: File; readonly original: number | null }
  | { readonly tipo: 'fecha'; readonly fecha: string }
  | { readonly tipo: 'invalido'; readonly error: string | null }
  | { readonly tipo: 'enviando' }
  | { readonly tipo: 'progreso'; readonly progreso: number }
  | { readonly tipo: 'cancelada'; readonly aviso: string }
  | { readonly tipo: 'fallo'; readonly error: string; readonly reintentable: boolean }
  | { readonly tipo: 'enviado' };

/** Reducer puro del formulario de subida. */
export function reducirSubida(s: EstadoSubida, a: AccionSubida): EstadoSubida {
  switch (a.tipo) {
    case 'elegido':
      return { ...s, archivo: a.archivo, preparando: a.archivo !== null, error: null, aviso: null, reintentable: false, original: null };
    case 'preparado':
      return { ...s, archivo: a.archivo, original: a.original, preparando: false };
    case 'fecha':
      return { ...s, fecha: a.fecha, error: null };
    case 'invalido':
      return { ...s, error: a.error, aviso: null };
    case 'enviando':
      return { ...s, error: null, aviso: null, enviando: true, progreso: 0 };
    case 'progreso':
      return { ...s, progreso: a.progreso };
    case 'cancelada':
      return { ...s, enviando: false, aviso: a.aviso };
    case 'fallo':
      return { ...s, enviando: false, error: a.error, reintentable: a.reintentable };
    case 'enviado':
      // Enviado: el formulario queda limpio para otro soporte.
      return { ...SUBIDA_INICIAL };
  }
}

/** Validación previa (el servidor decide igual: tipo por los primeros bytes y tamaño). */
export function problemaSubida(archivo: File | null, faltaFecha: boolean, texts: DocumentosTexts): string | null {
  if (!archivo) return texts.faltaArchivo;
  if (archivo.size > REGLAS_DOCUMENTOS.maxBytes) return texts.archivoGrande;
  if (!(REGLAS_DOCUMENTOS.tipos as readonly string[]).includes(archivo.type)) return texts.archivoTipo;
  if (faltaFecha) return texts.faltaFecha;
  return null;
}

/** Datos extra de la subida: la dosis y su fecha (vacunas) o la vigencia (seguridad social). */
function extraDe(dosis: number | null, pideVigencia: boolean, fecha: string) {
  if (dosis !== null) return { dosis, fecha };
  if (pideVigencia) return { vigencia: fecha };
  return {};
}

/** Qué hacer con la respuesta del servidor; `null` = enviado (el panel ya se actualizó con `aplicar`). */
function accionTrasSubir(result: ApiResult<DocumentosContratista>, texts: DocumentosTexts, aplicar: Aplicar): AccionSubida | null {
  if (!result.ok && result.codigo === 'cancelado') return { tipo: 'cancelada', aviso: texts.subidaCancelada };
  if (!result.ok && result.codigo === 'tiempo_agotado') return { tipo: 'fallo', error: texts.errorTiempo, reintentable: true };
  const fallo = aplicar(result, texts.toastSubido);
  if (fallo === null) return null;
  return { tipo: 'fallo', error: fallo, reintentable: !result.ok && result.status === 0 };
}

interface UseSubidaOptions {
  readonly requisito: RequisitoContratista;
  /** Vacunas: número de dosis (pide la fecha de aplicación). */
  readonly dosis: number | null;
  readonly texts: DocumentosTexts;
  readonly aplicar: Aplicar;
  readonly onEnviado?: (() => void) | undefined;
}

/**
 * Subida de un soporte: foto reducida antes de subir, XHR con avance y Cancelar, y clave de idempotencia (nueva al
 * elegir otro archivo o cambiar la fecha, la misma en cada reintento: si el servidor ya lo guardó y la respuesta se
 * perdió, no queda duplicado).
 */
export function useSubidaDocumento({ requisito, dosis, texts, aplicar, onEnviado }: UseSubidaOptions) {
  const [estado, dispatch] = useReducer(reducirSubida, SUBIDA_INICIAL);
  const cancelarRef = useRef<AbortController | null>(null);
  const eleccion = useRef(0);
  const claveRef = useRef<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const pideVigencia = requisito === 'seguridad_social';
  const pideFecha = dosis !== null || pideVigencia;
  useTrabajoEnCurso(estado.archivo !== null || estado.preparando || estado.enviando);

  // Al salir de la página a mitad de una subida, se corta (no queda una petición huérfana).
  useEffect(() => () => cancelarRef.current?.abort(), []);

  const elegir = async (elegido: File | null) => {
    const turno = ++eleccion.current;
    claveRef.current = null;
    dispatch({ tipo: 'elegido', archivo: elegido });
    if (!elegido) return;
    const listo = await reducirFoto(elegido);
    if (turno !== eleccion.current) return; // eligió otro mientras tanto
    dispatch({ tipo: 'preparado', archivo: listo, original: listo !== elegido ? elegido.size : null });
  };

  const cambiarFecha = (fecha: string) => {
    claveRef.current = null;
    dispatch({ tipo: 'fecha', fecha });
  };

  const enviar = async () => {
    const { archivo, fecha } = estado;
    if (estado.enviando || estado.preparando) return;
    const problema = problemaSubida(archivo, pideFecha && fecha === '', texts);
    dispatch({ tipo: 'invalido', error: problema });
    if (problema || !archivo) return;
    const controlador = new AbortController();
    cancelarRef.current = controlador;
    claveRef.current ??= nuevaClaveSubida();
    dispatch({ tipo: 'enviando' });
    const result = await subirDocumento(requisito, archivo, extraDe(dosis, pideVigencia, fecha), {
      onProgreso: (progreso) => dispatch({ tipo: 'progreso', progreso }),
      signal: controlador.signal,
      clave: claveRef.current,
    });
    cancelarRef.current = null;
    const fallo = accionTrasSubir(result, texts, aplicar);
    if (fallo) return dispatch(fallo);
    claveRef.current = null;
    formRef.current?.reset();
    dispatch({ tipo: 'enviado' });
    onEnviado?.();
  };

  const cancelar = () => cancelarRef.current?.abort();

  return { estado, formRef, pideFecha, pideVigencia, elegir, cambiarFecha, enviar, cancelar };
}
