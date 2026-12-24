import { omitir } from '@volador/shared/utilidades';
import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { IdentificacionPayload, PeligroCatalogo, RegistroPeligrosResultado } from '@volador/shared';
import { registrarPeligros } from '@modules/sst/services/capacitacionApi';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import {
  DRAFT_VACIO,
  clearPeligrosDraft,
  draftConDatos,
  loadPeligrosDraft,
  savePeligrosDraft,
  type PeligroDraftItem,
  type PeligrosDraft,
} from '@modules/sst/services/peligrosDraft';
import { mensajeDeError } from '@core/api/mensajes';
import { toast } from 'sonner';
import { isRegistroPeligrosResultado } from '@modules/sst/lib/capacitacion';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import { encolarSst, olvidarRechazadoSst } from '@modules/sst/services/cola/colaSst';
import { usePendienteDe } from '@modules/sst/services/cola/usePendienteDe';

export const PARTES = ['lugar', 'peligros', 'detalle', 'resumen'] as const;
export type ParteId = (typeof PARTES)[number];

export interface UsePeligrosOptions {
  readonly cursoId: string;
  readonly catalogo: readonly PeligroCatalogo[];
  readonly texts: { readonly submitError: string };
  /** Ingreso (con regreso aquí) si la sesión vence. */
  readonly loginHref: string;
  /** Identificación guardada (el recorrido refresca el programa). */
  readonly onRegistrado?: ((resultado: RegistroPeligrosResultado) => void) | undefined;
}

/** Qué falta para pasar de cada parte (la validación definitiva la hace el servidor). */
export function faltantes(draft: PeligrosDraft): Readonly<Record<ParteId, boolean>> {
  return {
    lugar: draft.area.trim() === '' || draft.actividad.trim() === '',
    peligros: draft.seleccion.length === 0,
    detalle: draft.seleccion.some((id) => !draft.items[id]?.nivel),
    resumen: false,
  };
}

export function aPayload(cursoId: string, draft: PeligrosDraft): IdentificacionPayload {
  return {
    cursoId,
    area: draft.area.trim(),
    actividad: draft.actividad.trim(),
    observaciones: draft.observaciones.trim() || undefined,
    items: draft.seleccion.map((peligroId) => {
      const item = draft.items[peligroId];
      return {
        peligroId,
        nivelPercibido: item?.nivel ?? 'bajo',
        descripcion: item?.descripcion.trim() || undefined,
        controlSugerido: item?.control.trim() || undefined,
      };
    }),
  };
}

/** Cambios del borrador: datos del lugar, selección de peligros, detalle de cada uno y parte en pantalla. */
function useEdicionPeligros(
  setDraft: Dispatch<SetStateAction<PeligrosDraft>>,
  setSubmitError: (error: string | null) => void,
  setRestored: (restored: boolean) => void,
) {
  const cambiar = useCallback((cambio: Partial<Pick<PeligrosDraft, 'area' | 'actividad' | 'observaciones'>>) => {
    setDraft((d) => ({ ...d, ...cambio }));
    setSubmitError(null);
  }, []);

  const alternar = useCallback((peligroId: string) => {
    setDraft((d) => {
      if (d.seleccion.includes(peligroId)) {
        const items = omitir(d.items, peligroId);
        return { ...d, seleccion: d.seleccion.filter((id) => id !== peligroId), items };
      }
      return {
        ...d,
        seleccion: [...d.seleccion, peligroId],
        items: { ...d.items, [peligroId]: d.items[peligroId] ?? { nivel: null, descripcion: '', control: '' } },
      };
    });
  }, []);

  const cambiarItem = useCallback((peligroId: string, cambio: Partial<PeligroDraftItem>) => {
    setDraft((d) => {
      const actual = d.items[peligroId];
      return actual ? { ...d, items: { ...d.items, [peligroId]: { ...actual, ...cambio } } } : d;
    });
  }, []);

  const irA = useCallback((parte: number) => {
    setDraft((d) => ({ ...d, parte: Math.min(Math.max(parte, 0), PARTES.length - 1) }));
    setRestored(false);
  }, []);

  return { cambiar, alternar, cambiarItem, irA };
}

/** Etiqueta del envío en la cola (avisos "Se envió: …"). */
const ETIQUETA_COLA = 'Identificación de peligros';
const refPeligros = (cursoId: string) => `peligros:${cursoId}`;

/**
 * Sin señal, la identificación queda en la cola (el borrador se conserva hasta que llegue). `alRegistrarse` corre al
 * entregarse; si ya estaba registrada, se recarga para mostrarla completa.
 */
function usePeligrosEnCola(cursoId: string, alRegistrarse: (resultado: RegistroPeligrosResultado) => void) {
  const { audiencia } = useRecorrido();
  const ref = refPeligros(cursoId);
  const enCola = usePendienteDe(ref, (desenlace) => {
    if (desenlace.tipo === 'enviado' && isRegistroPeligrosResultado(desenlace.data)) alRegistrarse(desenlace.data);
    else if (desenlace.tipo === 'ya_enviado') {
      clearPeligrosDraft(cursoId);
      window.location.reload();
    }
  });
  const encolar = async (payload: IdentificacionPayload) => {
    const pendiente = await encolarSst({ datos: { tipo: 'peligros', audiencia, payload }, ref, etiqueta: ETIQUETA_COLA });
    if (pendiente) toast(sinConexionContent.encolado, { id: ref });
    return pendiente !== null;
  };
  return { enCola, encolar };
}

/**
 * Estado de la identificación de peligros (actividad del recorrido `/sst`): borrador en `sessionStorage`, una parte
 * por pantalla y envío único. Si con ella el programa queda completo, el servidor emite el certificado.
 */
export function usePeligros({ cursoId, catalogo, texts, loginHref, onRegistrado }: UsePeligrosOptions) {
  const { api } = useRecorrido();
  const onRegistradoRef = useRef(onRegistrado);
  onRegistradoRef.current = onRegistrado;
  const [draft, setDraft] = useState<PeligrosDraft>(DRAFT_VACIO);
  const [restored, setRestored] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const enviando = useRef(false);

  const validos = useMemo(() => new Set(catalogo.map((p) => p.id)), [catalogo]);

  // El borrador se lee después de hidratar (mismo HTML que el SSR: cero mismatch).
  useEffect(() => {
    const guardado = loadPeligrosDraft(cursoId, validos);
    if (guardado) {
      setDraft(guardado);
      setRestored(draftConDatos(guardado));
    }
    setHydrated(true);
  }, [cursoId, validos]);

  useEffect(() => {
    if (hydrated && !done) savePeligrosDraft(cursoId, draft);
  }, [cursoId, draft, hydrated, done]);

  const { cambiar, alternar, cambiarItem, irA } = useEdicionPeligros(setDraft, setSubmitError, setRestored);

  const alRegistrarse = useCallback(
    (resultado: RegistroPeligrosResultado) => {
      clearPeligrosDraft(cursoId);
      setDone(true);
      setSubmitting(false);
      onRegistradoRef.current?.(resultado);
    },
    [cursoId],
  );
  const { enCola, encolar } = usePeligrosEnCola(cursoId, alRegistrarse);

  const enviar = useCallback(async () => {
    if (enviando.current || enCola) return;
    enviando.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const payload = aPayload(cursoId, draft);
    const result = await registrarPeligros(api, payload);
    enviando.current = false;
    if (result.ok) {
      void olvidarRechazadoSst(refPeligros(cursoId));
      return alRegistrarse(result.data);
    }
    setSubmitting(false);
    if (result.codigo === 'sin_red' && (await encolar(payload))) return;
    if (result.status === 401) return window.location.assign(loginHref);
    if (result.codigo === 'peligros_registrados') {
      // Ya estaba registrada (otra pestaña): la página la muestra completa.
      clearPeligrosDraft(cursoId);
      return window.location.reload();
    }
    // Evaluación pendiente, actividad bloqueada…: el mensaje del servidor dice qué falta.
    setSubmitError(mensajeDeError(result, { respaldo: texts.submitError }));
  }, [api, cursoId, draft, loginHref, texts.submitError, enCola, encolar, alRegistrarse]);

  return {
    draft,
    restored,
    submitting,
    submitError,
    done,
    enCola,
    bloqueado: submitting || enCola,
    cambiar,
    alternar,
    cambiarItem,
    irA,
    enviar,
  };
}
