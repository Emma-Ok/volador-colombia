import { useCallback, useEffect, useState } from 'react';
import type { DatosPersonaPeligros, RegistroPeligrosResultado } from '@volador/shared';
import { IDS_PREGUNTAS_PELIGROS, errorRespuestaAbierta, type IdPreguntaPeligros } from '@volador/shared/peligros-abiertos';
import { json, obtener, pedir } from '@core/api/cliente';
import { mensajeDeError } from '@core/api/mensajes';
import { isRegistroPeligrosResultado } from '@modules/sst/lib/capacitacion';
import { useRecorrido } from '@modules/sst/lib/recorrido';

type Respuestas = Readonly<Record<IdPreguntaPeligros, string>>;
const VACIAS: Respuestas = { peligros_puesto: '', peligros_urgentes: '', recomendaciones: '' };

function isDatosPersona(value: unknown): value is DatosPersonaPeligros {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v['nombre'] === 'string' && typeof v['documento'] === 'string' && typeof v['tipoVinculacion'] === 'string';
}

export interface UsePeligrosAbiertosOptions {
  readonly cursoId: string;
  readonly loginHref: string;
  readonly textoError: string;
  readonly onRegistrado?: ((resultado: RegistroPeligrosResultado) => void) | undefined;
}

/** Datos precargados (solo lectura), las tres respuestas y el envío único (409 si ya se envió). */
export function usePeligrosAbiertos({ cursoId, loginHref, textoError, onRegistrado }: UsePeligrosAbiertosOptions) {
  const { api } = useRecorrido();
  const [persona, setPersona] = useState<DatosPersonaPeligros | null>(null);
  const [errorDatos, setErrorDatos] = useState(false);
  const [respuestas, setRespuestas] = useState<Respuestas>(VACIAS);
  const [intento, setIntento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const [hecho, setHecho] = useState(false);

  useEffect(() => {
    let vigente = true;
    void obtener(api.peligrosCatalogo.replace(/catalogo$/, 'datos-persona'), isDatosPersona).then((r) => {
      if (!vigente) return;
      if (r.ok) setPersona(r.data);
      else setErrorDatos(true);
    });
    return () => {
      vigente = false;
    };
  }, [api]);

  const errores = Object.fromEntries(IDS_PREGUNTAS_PELIGROS.map((id) => [id, errorRespuestaAbierta(respuestas[id])])) as Record<
    IdPreguntaPeligros,
    string | null
  >;
  const valido = IDS_PREGUNTAS_PELIGROS.every((id) => errores[id] === null);

  const cambiar = useCallback((id: IdPreguntaPeligros, valor: string) => setRespuestas((r) => ({ ...r, [id]: valor })), []);

  const enviar = useCallback(async () => {
    setIntento(true);
    if (!valido || enviando) return;
    setEnviando(true);
    setErrorEnvio(null);
    const resultado = await pedir(
      api.peligros(cursoId),
      json('POST', { cursoId, modo: 'abierta', respuestas }),
      isRegistroPeligrosResultado,
    );
    setEnviando(false);
    if (resultado.ok) {
      setHecho(true);
      onRegistrado?.(resultado.data);
      return;
    }
    if (resultado.status === 401) {
      window.location.assign(loginHref);
      return;
    }
    setErrorEnvio(mensajeDeError(resultado, { respaldo: textoError }));
  }, [api, cursoId, respuestas, valido, enviando, onRegistrado, loginHref, textoError]);

  return { persona, errorDatos, respuestas, errores, intento, enviando, errorEnvio, hecho, cambiar, enviar, valido };
}
