import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createProgressRepository } from '@core/persistence/createProgressRepository';
import { createDefaultPreferences, type ProgressRepository, type ViewPreferences } from '@core/persistence/ProgressRepository';
import type { InductionProgram } from '@modules/sst/domain/types';
import { progressNamespace } from '@modules/sst/services/progress';

export interface InductionViewState {
  /** `true` cuando ya se leyeron las preferencias guardadas. */
  readonly ready: boolean;
  readonly preferences: ViewPreferences;
  readonly setExpandedGroups: (groups: Readonly<Record<string, boolean>>) => void;
  readonly setSidebarCollapsed: (collapsed: boolean) => void;
}

/**
 * Preferencias de vista de la inducción (secciones plegadas y panel lateral contraído), persistidas con el
 * `ProgressRepository` (nunca `localStorage` directo). Estado inicial idéntico en SSR (sin hydration mismatch).
 */
export function useInductionView(program: InductionProgram): InductionViewState {
  const namespace = progressNamespace(program);
  const repo = useMemo<ProgressRepository>(() => createProgressRepository(namespace), [namespace]);
  const [ready, setReady] = useState(false);
  const [preferences, setPreferences] = useState<ViewPreferences>(createDefaultPreferences);
  const latest = useRef<ViewPreferences>(preferences);

  useEffect(() => {
    let cancelled = false;
    repo
      .loadPreferences()
      .then((loaded) => {
        if (cancelled) return;
        latest.current = loaded;
        setPreferences(loaded);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [repo]);

  const save = useCallback(
    (next: ViewPreferences) => {
      latest.current = next;
      setPreferences(next);
      repo.savePreferences(next).catch(() => undefined);
    },
    [repo],
  );

  const setExpandedGroups = useCallback(
    (groups: Readonly<Record<string, boolean>>) => save({ ...latest.current, expandedGroups: groups }),
    [save],
  );
  const setSidebarCollapsed = useCallback(
    (collapsed: boolean) => save({ ...latest.current, sidebarCollapsed: collapsed }),
    [save],
  );

  return { ready, preferences, setExpandedGroups, setSidebarCollapsed };
}
