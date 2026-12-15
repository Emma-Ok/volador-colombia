import { useCallback, useEffect, useRef, useState } from 'react';
import type { AsistenciaModulo, RegistroAsistencia, RespuestaAsistencia } from '@volador/shared';
import { erroresDeAsistencia } from '@volador/shared/asistencia/reglas';
import type { FalloApi } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { asistenciaContent as texts } from '@modules/sst/data/asistencia.data';
import {
  aPreregistro,
  erroresDePreregistro,
  preregistroInicial,
  respuestasIniciales,
  type BorradorPreregistro,
} from '@modules/sst/lib/asistencia';
import { hoyBogota } from '@modules/sst/lib/programa';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { asistenciaApi } from '@modules/sst/services/asistenciaApi';

export interface UseAsistenciaOptions {
  readonly actividadId: string;
  /** El servidor ya la tenía al abrir el paso: no se pide el formulario. */
  readonly yaRegistrada: boolean;
  /** Ingreso (con regreso aquí) si la sesión vence. */
  readonly loginHref: string;
  /** Asistencia guardada (el recorrido refresca el programa). */
  readonly onRegistrada: () => void;
}

type Carga =
  | { readonly tipo: 'cargando' }
  | { readonly tipo: 'error'; readonly mensaje: string }
  | { readonly tipo: 'respondida' }
  | { readonly tipo: 'lista'; readonly datos: AsistenciaModulo };

/** Lo escrito: respuestas del formulario y datos del pre-registro que faltaban. */
interface Borrador {
  readonly respuestas: RespuestaAsistencia;
  readonly preregistro: BorradorPreregistro;
}

function borradorInicial(datos: AsistenciaModulo): Borrador {
  return { respuestas: respuestasIniciales(datos.formulario, hoyBogota()), preregistro: preregistroInicial(datos.empresas) };
}

const BORRADOR_VACIO: Borrador = { respuestas: {}, preregistro: preregistroInicial([]) };

/** Formulario del módulo: se pide al abrir el paso (cada persona ve el de su versión). */
function useFormulario({ actividadId, yaRegistrada, loginHref }: UseAsistenciaOptions, alCargar: (datos: AsistenciaModulo) => void) {
  const { api } = useRecorrido();
  const [carga, setCarga] = useState<Carga>(() => ({ tipo: yaRegistrada ? 'respondida' : 'cargando' }));
  const alCargarRef = useRef(alCargar);
  alCargarRef.current = alCargar;

  const cargar = useCallback(async () => {
    setCarga({ tipo: 'cargando' });
    const result = await asistenciaApi.cargar(api.base, actividadId);
    if (!result.ok) {
      if (result.status === 401) window.location.assign(loginHref);
      return setCarga({ tipo: 'error', mensaje: mensajeDeError(result, { respaldo: texts.errorCarga }) });
    }
    if (result.data.yaRespondida) return setCarga({ tipo: 'respondida' });
    alCargarRef.current(result.data);
    setCarga({ tipo: 'lista', datos: result.data });
  }, [api.base, actividadId, loginHref]);

  const pedir = useRef(!yaRegistrada);
  useEffect(() => {
    if (pedir.current) void cargar();
    pedir.current = false;
  }, [cargar]);

  return { carga, setCarga, cargar };
}

/**
 * Registro de asistencia de un módulo: carga el formulario, valida con las reglas compartidas y lo envía. La
 * calificación la hace el servidor: si el formulario es bloqueante y no se aprobó, se puede intentar de nuevo con las
 * respuestas que ya estaban.
 */
export function useAsistencia(options: UseAsistenciaOptions) {
  const { actividadId, loginHref, onRegistrada } = options;
  const { api } = useRecorrido();
  const [borrador, setBorrador] = useState<Borrador>(BORRADOR_VACIO);
  const [editado, setEditado] = useState(false);
  const [intentado, setIntentado] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [resultado, setResultado] = useState<RegistroAsistencia | null>(null);
  const enCurso = useRef(false);
  const { carga, setCarga, cargar } = useFormulario(options, (datos) => {
    // Al reintentar se conservan las respuestas; al abrir, las fechas vienen con la de hoy.
    if (!editado) setBorrador(borradorInicial(datos));
  });

  const editar = (cambio: (b: Borrador) => Borrador) => {
    setEditado(true);
    setErrorEnvio(null);
    setBorrador(cambio);
  };
  const responder = (campoId: string, valor: RespuestaAsistencia[string]) =>
    editar((b) => ({ ...b, respuestas: { ...b.respuestas, [campoId]: valor } }));
  const completar = (cambio: Partial<BorradorPreregistro>) => editar((b) => ({ ...b, preregistro: { ...b.preregistro, ...cambio } }));

  const datos = carga.tipo === 'lista' ? carga.datos : null;
  const errores = datos ? erroresDeAsistencia(datos.formulario, borrador.respuestas) : {};
  const erroresDatos = datos ? erroresDePreregistro(datos.faltantes, borrador.preregistro, texts.errores) : {};
  const completo = Object.keys(errores).length === 0 && Object.keys(erroresDatos).length === 0;

  const fallar = (error: FalloApi) => {
    if (error.status === 401) return window.location.assign(loginHref);
    if (error.codigo === 'asistencia_registrada') {
      // Ya estaba registrada (otra pestaña).
      setCarga({ tipo: 'respondida' });
      return onRegistrada();
    }
    setErrorEnvio(mensajeDeError(error, { respaldo: texts.errorEnvio }));
  };

  /** `false`: hay campos por corregir (no se envió). */
  const enviar = async (): Promise<boolean> => {
    if (!datos || enCurso.current) return true;
    setIntentado(true);
    if (!completo) return false;
    enCurso.current = true;
    setEnviando(true);
    setErrorEnvio(null);
    const preregistro = aPreregistro(datos.faltantes, borrador.preregistro);
    const result = await asistenciaApi.registrar(api.base, actividadId, {
      respuestas: borrador.respuestas,
      ...(preregistro ? { preregistro } : {}),
    });
    enCurso.current = false;
    setEnviando(false);
    if (!result.ok) {
      fallar(result);
      return true;
    }
    setResultado(result.data);
    if (result.data.registrada) onRegistrada();
    return true;
  };

  /** Tras no aprobar: los datos que faltaban ya quedaron guardados, así que el formulario se vuelve a pedir. */
  const reintentar = () => {
    setResultado(null);
    setIntentado(false);
    void cargar();
  };

  return {
    carga,
    cargar,
    borrador,
    errores: intentado ? errores : {},
    erroresDatos: intentado ? erroresDatos : {},
    porCorregir: intentado && !completo,
    enviando,
    errorEnvio,
    resultado,
    /** Hay respuestas sin enviar. */
    aMedias: editado && !resultado?.registrada && carga.tipo === 'lista',
    responder,
    completar,
    enviar,
    reintentar,
  };
}

export type ControlAsistencia = ReturnType<typeof useAsistencia>;
