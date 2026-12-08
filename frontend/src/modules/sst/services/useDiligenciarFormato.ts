import { useEffect, useReducer, useRef, type Dispatch, type RefObject } from 'react';
import type { FormatoEnviado, FormatoTrabajador, ResultadoEnvioFormato } from '@volador/shared';
import { calcularCampos, validarCampo, validarDatosFormato, type ErrorCampo, type SeccionFormato } from '@volador/shared/formatos-reglas';
import { toast } from 'sonner';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types';
import { formatoInicial, reducirFormato, type AccionFormato, type EstadoFormato, type Valores } from '@modules/sst/lib/formatoReducer';
import { hoyBogota } from '@modules/sst/lib/programa';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { useTrabajoEnCurso } from '@modules/sst/lib/trabajoEnCurso';
import { enviarFormato, vistaPreviaFormato } from '@modules/sst/services/capacitacionApi';
import { borrarBorradorFormato, guardarBorradorFormato, leerBorradorFormato } from '@modules/sst/services/formatoDraft';
import type { FirmaCanvasHandle } from '@modules/sst/components/programa/FirmaCanvas';
import type { ErrorApi } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import type { Desenlace } from '@core/pwa/cola/tipos';
import { isResultadoEnvioFormato } from '@modules/sst/lib/capacitacion';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import type { DatosSst } from '@modules/sst/services/cola/datos';
import { encolarSst } from '@modules/sst/services/cola/colaSst';
import { usePendienteDe } from '@modules/sst/services/cola/usePendienteDe';

interface UseDiligenciarOptions {
  readonly actividadId: string;
  readonly formato: FormatoTrabajador;
  readonly texts: CapacitacionFormatoTexts;
  readonly loginHref: string;
  readonly onEnviado: (respuesta: FormatoEnviado) => void;
}

/** Abre el PDF de la vista previa en la ventana ya abierta (o lo descarga si el navegador la bloqueó). */
function mostrarPdf(ventana: Window | null, pdf: Blob, codigo: string) {
  const url = URL.createObjectURL(pdf);
  if (ventana) ventana.location.href = url;
  else {
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = `vista-previa-${codigo}.pdf`;
    enlace.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Borrador en sessionStorage (después de hidratar: el primer render es idéntico al del servidor). Lo bloqueado manda. */
function useBorradorFormato(
  actividadId: string,
  formato: FormatoTrabajador,
  totalPasos: number,
  estado: EstadoFormato,
  dispatch: Dispatch<AccionFormato>,
  aviso: string,
) {
  const { valores, paso } = estado;
  const cargado = useRef(false);
  useEffect(() => {
    const draft = leerBorradorFormato(actividadId);
    cargado.current = true;
    if (!draft) return;
    /** Lo del registro (bloqueado) manda sobre el borrador; lo propuesto desde otro formato, no. */
    const fijos = Object.fromEntries(formato.bloqueados.flatMap((id) => (id in formato.prellenado ? [[id, formato.prellenado[id]]] : [])));
    dispatch({
      tipo: 'restaurar',
      valores: { ...formato.prellenado, ...draft.datos, ...fijos },
      paso: Math.min(draft.paso, totalPasos - 1),
    });
    toast(aviso, { id: `formato-borrador-${actividadId}` });
  }, [actividadId, formato.prellenado, totalPasos, aviso]);

  useEffect(() => {
    if (cargado.current) guardarBorradorFormato(actividadId, { datos: valores, paso });
  }, [actividadId, valores, paso]);
}

interface EnvioOptions extends UseDiligenciarOptions {
  readonly estado: EstadoFormato;
  readonly dispatch: Dispatch<AccionFormato>;
  readonly firmaRef: RefObject<FirmaCanvasHandle | null>;
  readonly validarTodo: () => boolean;
}

/**
 * El formato se envió (con red o desde la cola sin conexión): fuera el borrador y se muestra de solo lectura con lo
 * que guardó el servidor.
 */
function useAlEnviarse({ actividadId, formato, texts, onEnviado }: UseDiligenciarOptions, valores: Valores) {
  const { esquema } = formato.formato;
  /** `conAviso: false` cuando lo envió la cola (ella ya avisó "Se envió: …"). */
  return (resultado: ResultadoEnvioFormato, conAviso = true) => {
    borrarBorradorFormato(actividadId);
    const validados = validarDatosFormato(esquema, valores);
    if (conAviso) toast.success(texts.sentToast, { id: `formato-enviado-${actividadId}` });
    const datos = validados.ok ? { ...validados.datos, ...calcularCampos(esquema, validados.datos, hoyBogota()) } : {};
    onEnviado({ enviadoAt: resultado.enviadoAt, hash: resultado.hash, datos });
  };
}

/** Sin señal: el envío (datos y firma) queda en la cola; al llegar, `alEnviarse`. Devuelve si está en espera. */
function useFormatoEnCola(actividadId: string, alEnviarse: (resultado: ResultadoEnvioFormato, conAviso: boolean) => void) {
  const { audiencia } = useRecorrido();
  const ref = `formato:${actividadId}`;
  const enCola = usePendienteDe(ref, (desenlace: Desenlace<DatosSst>) => {
    if (desenlace.tipo === 'enviado' && isResultadoEnvioFormato(desenlace.data)) alEnviarse(desenlace.data, false);
    // Ya estaba enviado: la página lo muestra de solo lectura.
    else if (desenlace.tipo === 'ya_enviado') window.location.reload();
  });
  const encolar = async (payload: { readonly datos: Valores; readonly firma: string | null }, etiqueta: string) => {
    const pendiente = await encolarSst({ datos: { tipo: 'formato', audiencia, actividadId, payload }, ref, etiqueta });
    if (pendiente) toast(sinConexionContent.encolado, { id: `formato-cola-${actividadId}` });
    else toast.error(sinConexionContent.noEncolado);
  };
  return { enCola, encolar };
}

/** Vista previa (PDF sin guardar) y envío con la firma; 401 → login, 409 (ya enviado) → recarga, sin red → cola. */
function useEnvioFormato(opciones: EnvioOptions) {
  const { actividadId, formato, texts, loginHref, estado, dispatch, firmaRef, validarTodo } = opciones;
  const { api } = useRecorrido();
  const conFirma = formato.formato.esquema.firma !== undefined;
  const { valores, enviando, previsualizando } = estado;
  const alEnviarse = useAlEnviarse(opciones, valores);
  const { enCola, encolar } = useFormatoEnCola(actividadId, alEnviarse);

  const manejarFallo = (error: ErrorApi, porDefecto: string) => {
    if (error.status === 401) return window.location.assign(loginHref);
    // Ya enviado (otra pestaña): se recarga para mostrarlo de solo lectura.
    if (error.status === 409) return window.location.reload();
    toast.error(error.status === 0 ? texts.networkError : mensajeDeError(error, { respaldo: porDefecto }));
  };

  const firmaActual = () => (conFirma ? (firmaRef.current?.png() ?? null) : null);

  const verPdf = async () => {
    if (previsualizando || !validarTodo()) return;
    dispatch({ tipo: 'previsualizando', activo: true });
    // La ventana se abre en el clic (antes de esperar la red) para que el navegador no la bloquee.
    const ventana = window.open('', '_blank');
    const result = await vistaPreviaFormato(api, actividadId, { datos: valores, firma: firmaActual() });
    dispatch({ tipo: 'previsualizando', activo: false });
    if (result.ok) return mostrarPdf(ventana, result.data, formato.formato.codigo);
    ventana?.close();
    manejarFallo(result, texts.previewError);
  };

  const enviar = async () => {
    if (enviando || enCola || !validarTodo()) return;
    const firma = firmaActual();
    if (conFirma && !firma) return dispatch({ tipo: 'firmaFaltante', mensaje: texts.signatureRequired });
    dispatch({ tipo: 'enviando', activo: true });
    const result = await enviarFormato(api, actividadId, { datos: valores, firma });
    dispatch({ tipo: 'enviando', activo: false });
    if (result.ok) return alEnviarse(result.data);
    if (result.codigo === 'sin_red') return encolar({ datos: valores, firma }, formato.formato.codigo);
    manejarFallo(result, texts.sendError);
  };

  return { verPdf, enviar, enCola };
}

/** Errores de los campos editables de una sección (los bloqueados, calculados y textos legales no se validan). */
function erroresDe(seccion: SeccionFormato, valores: Valores, bloqueados: ReadonlySet<string>) {
  const encontrados: Record<string, ErrorCampo> = {};
  for (const campo of seccion.campos) {
    if (campo.tipo === 'texto_legal' || campo.tipo === 'calculado' || bloqueados.has(campo.id)) continue;
    const { error } = validarCampo(campo, valores[campo.id]);
    if (error) encontrados[campo.id] = error;
  }
  return encontrados;
}

/**
 * Lógica del formato digital: borrador (después de hidratar; lo bloqueado manda), foco al cambiar de paso,
 * validación de `shared` por sección y completa, vista previa y envío con firma.
 */
export function useDiligenciarFormato(opciones: UseDiligenciarOptions) {
  const { actividadId, formato, texts } = opciones;
  const { esquema } = formato.formato;
  const bloqueados = new Set(formato.bloqueados);
  const secciones = esquema.secciones;
  const conFirma = esquema.firma !== undefined;
  const totalPasos = secciones.length + (conFirma ? 1 : 0);

  const [estado, dispatch] = useReducer(reducirFormato, formato.prellenado, formatoInicial);
  const { valores, paso } = estado;
  const firmaRef = useRef<FirmaCanvasHandle | null>(null);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const navegado = useRef(false);

  useBorradorFormato(actividadId, formato, totalPasos, estado, dispatch, texts.draftRestored);

  useEffect(() => {
    if (navegado.current) headingRef.current?.focus();
  }, [paso]);

  // A medias: avanzó de paso, cambió algún campo o firmó (el borrador se guarda igual, pero no se sale con un toque).
  const conCambios = paso > 0 || estado.firmado || Object.keys(valores).some((k) => valores[k] !== formato.prellenado[k]);
  useTrabajoEnCurso(conCambios || estado.enviando);

  const irA = (destino: number) => {
    navegado.current = true;
    dispatch({ tipo: 'irA', paso: destino });
    window.scrollTo({ top: 0, behavior: 'instant' });
  };

  const siguiente = () => {
    const seccion = secciones[paso];
    const encontrados = seccion ? erroresDe(seccion, valores, bloqueados) : {};
    dispatch({ tipo: 'errores', errores: encontrados });
    const [primero] = Object.keys(encontrados);
    if (primero) {
      document.getElementById(`campo-${primero}`)?.focus();
      return;
    }
    irA(paso + 1);
  };

  /** Todo el formato contra el esquema (por si cambió algo en otro paso). Lleva al primer paso con errores. */
  const validarTodo = (): boolean => {
    const resultado = validarDatosFormato(esquema, valores);
    if (resultado.ok) return true;
    const indice = secciones.findIndex((s) => s.campos.some((c) => c.id in resultado.errores));
    dispatch({ tipo: 'errores', errores: resultado.errores });
    if (indice >= 0) irA(indice);
    toast.error(texts.fixErrors);
    return false;
  };

  const { verPdf, enviar, enCola } = useEnvioFormato({ ...opciones, estado, dispatch, firmaRef, validarTodo });

  return {
    estado,
    bloqueados,
    secciones,
    conFirma,
    totalPasos,
    firmaRef,
    headingRef,
    calculados: calcularCampos(esquema, valores, hoyBogota()),
    cambiar: (id: string, valor: unknown) => dispatch({ tipo: 'cambiar', id, valor }),
    firmar: (conTrazo: boolean) => dispatch({ tipo: 'firma', conFirma: conTrazo }),
    irA,
    siguiente,
    verPdf,
    enviar,
    enCola,
  };
}

export type DiligenciarFormato = ReturnType<typeof useDiligenciarFormato>;
