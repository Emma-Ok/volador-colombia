import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { IdentificacionPayload, PeligroCatalogo } from '@volador/shared';
import { certificadoHref, cursoHref, evaluacionHref, ingresarHref, peligrosHref } from '@modules/sst/lib/capacitacion';
import { registrarPeligros } from '@modules/sst/services/capacitacionApi';
import {
  DRAFT_VACIO,
  clearPeligrosDraft,
  draftConDatos,
  loadPeligrosDraft,
  savePeligrosDraft,
  type PeligroDraftItem,
  type PeligrosDraft,
} from '@modules/sst/services/peligrosDraft';

export const PARTES = ['lugar', 'peligros', 'detalle', 'resumen'] as const;
export type ParteId = (typeof PARTES)[number];

export interface UsePeligrosOptions {
  readonly cursoId: string;
  readonly catalogo: readonly PeligroCatalogo[];
  readonly texts: { readonly submitError: string };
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

/**
 * Estado del paso 3 (isla de `/sst/capacitacion/[cursoId]/peligros`): borrador en `sessionStorage`, una parte por
 * pantalla y envío único. Al guardarse, el servidor emite el certificado y la isla lleva a `/certificado`.
 */
export function usePeligros({ cursoId, catalogo, texts }: UsePeligrosOptions) {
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

  const cambiar = useCallback((cambio: Partial<Pick<PeligrosDraft, 'area' | 'actividad' | 'observaciones'>>) => {
    setDraft((d) => ({ ...d, ...cambio }));
    setSubmitError(null);
  }, []);

  const alternar = useCallback((peligroId: string) => {
    setDraft((d) => {
      if (d.seleccion.includes(peligroId)) {
        const { [peligroId]: _quitado, ...items } = d.items;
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

  const enviar = useCallback(async () => {
    if (enviando.current) return;
    enviando.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const result = await registrarPeligros(aPayload(cursoId, draft));
    enviando.current = false;
    if (result.ok) {
      clearPeligrosDraft(cursoId);
      setDone(true);
      setSubmitting(false);
      return;
    }
    setSubmitting(false);
    if (result.status === 401) return window.location.assign(ingresarHref({ next: peligrosHref(cursoId) }));
    if (result.code === 'peligros_registrados') {
      clearPeligrosDraft(cursoId);
      return window.location.assign(certificadoHref(cursoId));
    }
    if (result.code === 'evaluacion_pendiente') return window.location.assign(evaluacionHref(cursoId));
    if (result.code === 'peligros_no_aplica') return window.location.assign(cursoHref(cursoId));
    setSubmitError(result.status === 0 || !result.message ? texts.submitError : result.message);
  }, [cursoId, draft, texts.submitError]);

  return { draft, restored, submitting, submitError, done, cambiar, alternar, cambiarItem, irA, enviar };
}
