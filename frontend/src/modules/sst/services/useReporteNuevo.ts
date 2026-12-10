import { useEffect, useReducer, useRef, type Dispatch } from 'react';
import type { FormularioReporte, ReporteCreado } from '@volador/shared';
import { RUTAS_REPORTE } from '@volador/shared/reportes-reglas';
import { nuevoUuid } from '@core/lib/uuid';
import { mensajeDeError } from '@core/api/mensajes';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';
import { ingresarHref } from '@modules/sst/lib/capacitacion';
import { reducirFoto } from '@modules/sst/lib/comprimirImagen';
import { borrarBorradorReporte, guardarBorradorReporte, leerBorradorReporte } from '@modules/sst/services/reporteDraft';
import {
  ORDEN_CAMPOS,
  erroresReporte,
  estadoInicial,
  payloadReporte,
  problemaFoto,
  reducirReporte,
  type AccionReporte,
  type CampoReporte,
  type EstadoReporteNuevo,
  type FotoReporte,
} from '@modules/sst/services/reporteReducer';
import { crearReporte, subirFotoReporte } from '@modules/sst/services/reportesApi';

interface UseReporteOptions {
  readonly personaId: string;
  readonly formulario: FormularioReporte;
  readonly texts: ReporteNuevoTexts;
  /** Tras quedar registrado (con o sin foto): refresca "Mis reportes". */
  readonly onRegistrado: () => void;
}

type Despachar = Dispatch<AccionReporte>;

/** Recupera el borrador al abrir y lo guarda mientras escribe; al quedar registrado, se borra. */
function useBorrador({ personaId, formulario }: UseReporteOptions, estado: EstadoReporteNuevo, dispatch: Despachar) {
  const { campos, clave, tocado, creado } = estado;
  useEffect(() => {
    const borrador = leerBorradorReporte(personaId);
    if (!borrador) return;
    // Una categoría desactivada entretanto no se puede reenviar: hay que elegir otra.
    const vigente = formulario.categorias.some((c) => c.id === borrador.campos.categoriaId);
    dispatch({
      tipo: 'restaurar',
      campos: vigente ? borrador.campos : { ...borrador.campos, categoriaId: '' },
      clave: borrador.clave,
    });
  }, [personaId, formulario, dispatch]);
  useEffect(() => {
    if (creado) borrarBorradorReporte(personaId);
    else if (tocado) guardarBorradorReporte(personaId, { campos, clave });
  }, [personaId, campos, clave, tocado, creado]);
}

/** Elegir, reducir y quitar la foto (la última elección gana si elige otra mientras se prepara). */
function useFoto(texts: ReporteNuevoTexts, dispatch: Despachar) {
  const turno = useRef(0);
  const elegir = async (archivo: File | null) => {
    if (!archivo) return;
    const actual = ++turno.current;
    dispatch({ tipo: 'foto_elegida' });
    const lista = await reducirFoto(archivo);
    if (actual !== turno.current) return;
    const problema = problemaFoto(lista, texts.form.foto);
    if (problema) return dispatch({ tipo: 'foto_invalida', error: problema });
    dispatch({ tipo: 'foto_lista', foto: { archivo: lista, clave: nuevoUuid() } });
  };
  const quitar = () => {
    turno.current++;
    dispatch({ tipo: 'foto_quitada' });
  };
  return { elegir, quitar };
}

/** Sube la foto de un reporte ya creado; al salir de la página se corta. */
function useSubidaFoto({ texts, onRegistrado }: UseReporteOptions, dispatch: Despachar) {
  const control = useRef<AbortController | null>(null);
  useEffect(() => () => control.current?.abort(), []);

  const terminar = (creado: ReporteCreado) => {
    dispatch({ tipo: 'enviado', creado });
    onRegistrado();
  };
  const subir = async (creado: ReporteCreado, foto: FotoReporte | null) => {
    if (!foto || creado.tieneFoto) return terminar(creado);
    dispatch({ tipo: 'subiendo', creado });
    const actual = new AbortController();
    control.current = actual;
    const result = await subirFotoReporte(creado.id, foto.archivo, {
      clave: foto.clave,
      signal: actual.signal,
      onProgreso: (progreso) => dispatch({ tipo: 'progreso', progreso }),
    });
    if (result.ok) return terminar(result.data);
    if (result.codigo === 'cancelado') return;
    // Ya tenía una foto (de un intento anterior): no hay nada más que enviar.
    if (result.codigo === 'foto_registrada') return terminar({ ...creado, tieneFoto: true });
    dispatch({ tipo: 'foto_fallo', error: mensajeDeError(result, { respaldo: texts.subida.red }) });
  };
  return { subir, terminar };
}

/**
 * Formulario de reportes: validación en pantalla, creación con clave de idempotencia y, después, la foto. Sin cola
 * sin conexión: si falla la señal, se dice y lo escrito queda en la pantalla (y en el borrador) para reintentar.
 */
export function useReporteNuevo(opciones: UseReporteOptions) {
  const { formulario, texts } = opciones;
  const [estado, dispatch] = useReducer(reducirReporte, formulario.sede, estadoInicial);
  const formRef = useRef<HTMLFormElement | null>(null);
  useBorrador(opciones, estado, dispatch);
  const foto = useFoto(texts, dispatch);
  const subida = useSubidaFoto(opciones, dispatch);

  const enfocar = (campo: CampoReporte | undefined) => formRef.current?.querySelector<HTMLElement>(`[data-campo="${campo}"]`)?.focus();

  const enviar = async () => {
    if (estado.fase !== 'editando' || estado.preparandoFoto) return;
    const errores = erroresReporte(estado.campos, texts.form.errores);
    const payload = payloadReporte(estado.campos);
    const primero = ORDEN_CAMPOS.find((c) => errores[c]);
    if (primero || !payload) {
      dispatch({ tipo: 'invalido', errores, error: texts.form.revisa });
      return enfocar(primero);
    }
    const clave = estado.clave ?? nuevoUuid();
    dispatch({ tipo: 'enviando', clave });
    const result = await crearReporte(payload, clave);
    if (result.ok) return subida.subir(result.data, estado.foto);
    dispatch({ tipo: 'fallo', error: mensajeDeError(result, { respaldo: texts.form.red }) });
    // Sesión vencida: a ingresar y de vuelta; lo escrito queda en el borrador.
    if (result.status === 401) window.location.assign(ingresarHref({ next: RUTAS_REPORTE.nuevo }));
  };

  return {
    estado,
    formRef,
    cambiar: (campo: CampoReporte, valor: string) => dispatch({ tipo: 'campo', campo, valor }),
    elegirFoto: foto.elegir,
    quitarFoto: foto.quitar,
    enviar,
    reintentarFoto: () => (estado.creado ? subida.subir(estado.creado, estado.foto) : Promise.resolve()),
    terminarSinFoto: () => estado.creado && subida.terminar(estado.creado),
    otro: () => dispatch({ tipo: 'otro', sede: formulario.sede }),
  };
}
export type ControlReporte = ReturnType<typeof useReporteNuevo>;
