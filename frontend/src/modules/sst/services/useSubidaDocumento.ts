import { useEffect, useReducer, useRef } from 'react';
import type { DocumentosContratista } from '@volador/shared';
import { REGLAS_DOCUMENTOS, type RequisitoContratista } from '@volador/shared/reglas';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { DATOS_SOPORTE_VACIOS, armarMetadatos, llevaDatos, type DatosSoporte } from '@modules/sst/lib/datosSoporte';
import { hoyBogota } from '@modules/sst/lib/programa';
import { reducirFoto } from '@modules/sst/lib/comprimirImagen';
import { useTrabajoEnCurso } from '@modules/sst/lib/trabajoEnCurso';
import { nuevaClaveSubida, subirDocumento, type ApiResult, type ExtraSubida } from '@modules/sst/services/capacitacionApi';
import { isDocumentosContratista } from '@modules/sst/lib/capacitacion';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import { encolarSst, olvidarRechazadoSst } from '@modules/sst/services/cola/colaSst';
import { usePendienteDe } from '@modules/sst/services/cola/usePendienteDe';

/** Aplica la respuesta del servidor al panel; devuelve el error a mostrar o `null` si salió bien. */
export type Aplicar = (result: ApiResult<DocumentosContratista>, exito: string) => string | null;

export interface EstadoSubida {
  readonly archivo: File | null;
  /** Tamaño original cuando la foto se redujo antes de subirla (para mostrar el ahorro). */
  readonly original: number | null;
  readonly preparando: boolean;
  readonly fecha: string;
  readonly datos: DatosSoporte;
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
  datos: DATOS_SOPORTE_VACIOS,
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
  | { readonly tipo: 'datos'; readonly cambio: Partial<DatosSoporte> }
  | { readonly tipo: 'invalido'; readonly error: string | null }
  | { readonly tipo: 'enviando' }
  | { readonly tipo: 'progreso'; readonly progreso: number }
  | { readonly tipo: 'cancelada'; readonly aviso: string }
  | { readonly tipo: 'fallo'; readonly error: string; readonly reintentable: boolean }
  | { readonly tipo: 'enviado' }
  /** Sin señal: quedó en la cola; el formulario queda limpio con el aviso. */
  | { readonly tipo: 'encolada'; readonly aviso: string };

/** Reducer puro del formulario de subida. */
export function reducirSubida(s: EstadoSubida, a: AccionSubida): EstadoSubida {
  switch (a.tipo) {
    case 'elegido':
      return { ...s, archivo: a.archivo, preparando: a.archivo !== null, error: null, aviso: null, reintentable: false, original: null };
    case 'preparado':
      return { ...s, archivo: a.archivo, original: a.original, preparando: false };
    case 'fecha':
      return { ...s, fecha: a.fecha, error: null };
    case 'datos':
      return { ...s, datos: { ...s.datos, ...a.cambio }, error: null };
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
    case 'encolada':
      return { ...SUBIDA_INICIAL, aviso: a.aviso };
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

function pideFechaDe(requisito: RequisitoContratista, dosis: number | null): boolean {
  return dosis !== null || requisito === 'seguridad_social' || llevaDatos(requisito);
}

/** Datos extra de la subida: la dosis y su fecha (vacunas) o la vigencia (seguridad social). */
function extraDe(dosis: number | null, pideVigencia: boolean, fecha: string): ExtraSubida {
  if (dosis !== null) return { dosis, fecha };
  if (pideVigencia) return { vigencia: fecha };
  return {};
}

type Envio = { readonly ok: true; readonly archivo: File; readonly extra: ExtraSubida } | { readonly ok: false; readonly error: string };

/** El archivo con sus datos, o lo primero que falta. */
function prepararEnvio(
  { archivo, fecha, datos }: EstadoSubida,
  { requisito, dosis, texts }: Pick<UseSubidaOptions, 'requisito' | 'dosis' | 'texts'>,
): Envio {
  const problema = problemaSubida(archivo, pideFechaDe(requisito, dosis) && fecha === '', texts);
  if (problema || !archivo) return { ok: false, error: problema ?? texts.faltaArchivo };
  const armados = armarMetadatos(requisito, fecha, datos, { hoy: hoyBogota(), texts: texts.datos });
  if (!armados.ok) return armados;
  const extra = extraDe(dosis, requisito === 'seguridad_social', fecha);
  return { ok: true, archivo, extra: armados.metadatos ? { ...extra, metadatos: armados.metadatos } : extra };
}

/** Qué hacer con la respuesta del servidor; `null` = enviado (el panel ya se actualizó con `aplicar`). */
function accionTrasSubir(result: ApiResult<DocumentosContratista>, texts: DocumentosTexts, aplicar: Aplicar): AccionSubida | null {
  if (!result.ok && result.codigo === 'cancelado') return { tipo: 'cancelada', aviso: texts.subidaCancelada };
  if (!result.ok && result.codigo === 'tiempo_agotado') return { tipo: 'fallo', error: texts.errorTiempo, reintentable: true };
  const fallo = aplicar(result, texts.toastSubido);
  if (fallo === null) return null;
  return { tipo: 'fallo', error: fallo, reintentable: !result.ok && result.status === 0 };
}

/** Pendiente en la cola: una por requisito y dosis. */
export const refSubida = (requisito: RequisitoContratista, dosis: number | null) => `subida:${requisito}:${dosis ?? 'unica'}`;

/**
 * Sin señal, el archivo (y su fecha) queda en la cola con la **misma** clave de idempotencia del intento: si el
 * servidor alcanzó a guardarlo, el reintento no crea otro. Una pendiente por requisito y dosis.
 */
function useSubidaEnCola({ requisito, dosis, aplicar, onEnviado }: UseSubidaOptions) {
  const ref = refSubida(requisito, dosis);
  const enCola = usePendienteDe(ref, (desenlace) => {
    if (desenlace.tipo !== 'enviado' || !isDocumentosContratista(desenlace.data)) return;
    aplicar({ ok: true, data: desenlace.data }, '');
    onEnviado?.();
  });
  const encolar = async (archivo: File, extra: ExtraSubida, clave: string) => {
    const datos = { tipo: 'subida', requisito, extra, archivo, nombre: archivo.name } as const;
    return (await encolarSst({ datos, ref, etiqueta: archivo.name, id: clave })) !== null;
  };
  return { enCola, encolar };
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
 * elegir otro archivo o cambiar un dato, la misma en cada reintento: si el servidor ya lo guardó y la respuesta se
 * perdió, no queda duplicado).
 */
export function useSubidaDocumento(opciones: UseSubidaOptions) {
  const { requisito, dosis, texts, aplicar, onEnviado } = opciones;
  const [estado, dispatch] = useReducer(reducirSubida, SUBIDA_INICIAL);
  const cola = useSubidaEnCola(opciones);
  const cancelarRef = useRef<AbortController | null>(null);
  const eleccion = useRef(0);
  const claveRef = useRef<string | null>(null);
  const formRef = useRef<HTMLFormElement | null>(null);
  const pideFecha = pideFechaDe(requisito, dosis);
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

  /** Otro dato = otro envío: clave nueva. */
  const cambiar = (accion: AccionSubida) => {
    claveRef.current = null;
    dispatch(accion);
  };
  const cambiarFecha = (fecha: string) => cambiar({ tipo: 'fecha', fecha });
  const cambiarDatos = (cambio: Partial<DatosSoporte>) => cambiar({ tipo: 'datos', cambio });

  /** Enviado o en la cola: formulario limpio y clave nueva para el próximo archivo. */
  const limpiarFormulario = (accion: AccionSubida) => {
    formRef.current?.reset();
    cambiar(accion);
  };

  /** Sin red: a la cola con la misma clave. `true` si quedó guardada. */
  const encolarSinRed = async (result: ApiResult<DocumentosContratista>, archivo: File, extra: ExtraSubida, clave: string) => {
    if (result.ok || result.codigo !== 'sin_red' || !(await cola.encolar(archivo, extra, clave))) return false;
    limpiarFormulario({ tipo: 'encolada', aviso: sinConexionContent.encolado });
    return true;
  };

  const enviar = async () => {
    if (estado.enviando || estado.preparando) return;
    const envio = prepararEnvio(estado, { requisito, dosis, texts });
    dispatch({ tipo: 'invalido', error: envio.ok ? null : envio.error });
    if (!envio.ok) return;
    const { archivo, extra } = envio;
    const controlador = new AbortController();
    cancelarRef.current = controlador;
    const clave = (claveRef.current ??= nuevaClaveSubida());
    dispatch({ tipo: 'enviando' });
    const result = await subirDocumento(requisito, archivo, extra, {
      onProgreso: (progreso) => dispatch({ tipo: 'progreso', progreso }),
      signal: controlador.signal,
      clave,
    });
    cancelarRef.current = null;
    if (await encolarSinRed(result, archivo, extra, clave)) return;
    const fallo = accionTrasSubir(result, texts, aplicar);
    if (fallo) return dispatch(fallo);
    void olvidarRechazadoSst(refSubida(requisito, dosis));
    limpiarFormulario({ tipo: 'enviado' });
    onEnviado?.();
  };

  const cancelar = () => cancelarRef.current?.abort();

  // Recargada la página con la subida en espera: el aviso sigue a la vista.
  const visible = cola.enCola && !estado.aviso ? { ...estado, aviso: sinConexionContent.enCola } : estado;
  return { estado: visible, enCola: cola.enCola, formRef, pideFecha, elegir, cambiarFecha, cambiarDatos, enviar, cancelar };
}
