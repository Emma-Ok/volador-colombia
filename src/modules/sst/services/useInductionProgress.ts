import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createProgressRepository } from '@core/persistence/createProgressRepository';
import type { ProgressRepository } from '@core/persistence/ProgressRepository';
import type { InductionProgram } from '@modules/sst/domain/types';
import { computeProgress, progressNamespace, type ProgressSummary } from '@modules/sst/services/progress';

export type InductionProgressStatus = 'loading' | 'ready';

export interface InductionProgressState {
  readonly status: InductionProgressStatus;
  readonly completedIds: readonly string[];
  readonly isCompleted: (id: string) => boolean;
  readonly toggle: (id: string) => void;
  readonly reset: () => void;
  readonly summary: ProgressSummary;
}

const EMPTY: readonly string[] = [];

/**
 * Estado de progreso de una inducción. La UI solo conoce `ProgressRepository`
 * (obtenido por factoría). Actualización inmediata (antes de persistir) con reversión si falla la persistencia.
 * El estado inicial es idéntico en SSR y cliente (`loading`) para evitar hydration mismatch.
 */
export function useInductionProgress(program: InductionProgram): InductionProgressState {
  const namespace = progressNamespace(program);
  const repo = useMemo<ProgressRepository>(() => createProgressRepository(namespace), [namespace]);

  const [status, setStatus] = useState<InductionProgressStatus>('loading');
  const [completedIds, setCompletedIds] = useState<readonly string[]>(EMPTY);
  const latest = useRef<readonly string[]>(EMPTY);

  const apply = useCallback((ids: readonly string[]) => {
    latest.current = ids;
    setCompletedIds(ids);
  }, []);

  const resync = useCallback(() => {
    repo
      .load()
      .then((s) => apply(s.completedIds))
      .catch(() => undefined);
  }, [repo, apply]);

  useEffect(() => {
    let cancelled = false;
    repo
      .load()
      .then((snapshot) => {
        if (!cancelled) apply(snapshot.completedIds);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setStatus('ready');
      });
    return () => {
      cancelled = true;
    };
  }, [repo, apply]);

  const completedSet = useMemo(() => new Set(completedIds), [completedIds]);
  const isCompleted = useCallback((id: string) => completedSet.has(id), [completedSet]);

  const toggle = useCallback(
    (id: string) => {
      const current = latest.current;
      const willComplete = !current.includes(id);
      apply(willComplete ? [...current, id] : current.filter((x) => x !== id));
      repo.setCompleted(id, willComplete).catch(resync);
    },
    [repo, apply, resync],
  );

  const reset = useCallback(() => {
    apply(EMPTY);
    repo.reset().catch(resync);
  }, [repo, apply, resync]);

  const summary = useMemo(() => computeProgress(program, completedIds), [program, completedIds]);

  return { status, completedIds, isCompleted, toggle, reset, summary };
}
