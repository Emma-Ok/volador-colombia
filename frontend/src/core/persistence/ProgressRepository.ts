export interface ProgressSnapshot {
  readonly completedIds: readonly string[];
  readonly updatedAt: string; // ISO
}

/**
 * Preferencias de vista de una pantalla (no son progreso: `reset()` no las borra).
 * Genéricas: `expandedGroups` usa los ids de los grupos plegables que defina cada módulo.
 */
export interface ViewPreferences {
  /** Grupo plegable → abierto (`true`) o cerrado (`false`). Los ausentes usan el defecto de la pantalla. */
  readonly expandedGroups: Readonly<Record<string, boolean>>;
  /** Panel lateral contraído a rail (escritorio). */
  readonly sidebarCollapsed: boolean;
}

export interface ProgressRepository {
  load(): Promise<ProgressSnapshot>;
  setCompleted(itemId: string, completed: boolean): Promise<ProgressSnapshot>;
  reset(): Promise<ProgressSnapshot>;
  loadPreferences(): Promise<ViewPreferences>;
  savePreferences(preferences: ViewPreferences): Promise<ViewPreferences>;
}

export function createDefaultPreferences(): ViewPreferences {
  return { expandedGroups: {}, sidebarCollapsed: false };
}

export function isViewPreferences(value: unknown): value is ViewPreferences {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const groups = v['expandedGroups'];
  return (
    typeof v['sidebarCollapsed'] === 'boolean' &&
    typeof groups === 'object' &&
    groups !== null &&
    !Array.isArray(groups) &&
    Object.values(groups).every((open) => typeof open === 'boolean')
  );
}

export function createEmptySnapshot(): ProgressSnapshot {
  return { completedIds: [], updatedAt: new Date(0).toISOString() };
}

export function isProgressSnapshot(value: unknown): value is ProgressSnapshot {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    Array.isArray(v['completedIds']) &&
    v['completedIds'].every((id): id is string => typeof id === 'string') &&
    typeof v['updatedAt'] === 'string' &&
    !Number.isNaN(Date.parse(v['updatedAt']))
  );
}
