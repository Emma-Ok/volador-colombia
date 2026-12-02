import {
  createDefaultPreferences,
  createEmptySnapshot,
  isProgressSnapshot,
  isViewPreferences,
  type ProgressRepository,
  type ProgressSnapshot,
  type ViewPreferences,
} from './ProgressRepository';

const KEY_PREFIX = 'volador:progress:v1:';
const VIEW_KEY_PREFIX = 'volador:view:v1:';

/** Clave de almacenamiento para un namespace (prefijo + versión de esquema). */
export function progressStorageKey(namespace: string): string {
  return `${KEY_PREFIX}${namespace}`;
}

/** Clave de las preferencias de vista (separada del progreso: reiniciar no las borra). */
export function viewStorageKey(namespace: string): string {
  return `${VIEW_KEY_PREFIX}${namespace}`;
}

/** Adapter de `ProgressRepository` sobre `window.localStorage`. Seguro en SSR. */
export class LocalStorageProgressRepository implements ProgressRepository {
  readonly #key: string;
  readonly #viewKey: string;

  constructor(namespace: string) {
    this.#key = progressStorageKey(namespace);
    this.#viewKey = viewStorageKey(namespace);
  }

  async loadPreferences(): Promise<ViewPreferences> {
    const storage = getStorage();
    if (!storage) return createDefaultPreferences();
    try {
      const raw = storage.getItem(this.#viewKey);
      if (raw === null) return createDefaultPreferences();
      const parsed: unknown = JSON.parse(raw);
      return isViewPreferences(parsed) ? parsed : createDefaultPreferences();
    } catch {
      return createDefaultPreferences();
    }
  }

  async savePreferences(preferences: ViewPreferences): Promise<ViewPreferences> {
    const storage = getStorage();
    if (!storage) throw new Error('Almacenamiento local no disponible');
    storage.setItem(this.#viewKey, JSON.stringify(preferences));
    return preferences;
  }

  async load(): Promise<ProgressSnapshot> {
    return this.#read();
  }

  async setCompleted(itemId: string, completed: boolean): Promise<ProgressSnapshot> {
    const ids = new Set(this.#read().completedIds);
    if (completed) ids.add(itemId);
    else ids.delete(itemId);
    return this.#write([...ids]);
  }

  async reset(): Promise<ProgressSnapshot> {
    const storage = getStorage();
    try {
      storage?.removeItem(this.#key);
    } catch {
      // Ignorado: almacenamiento no disponible.
    }
    return createEmptySnapshot();
  }

  #read(): ProgressSnapshot {
    const storage = getStorage();
    if (!storage) return createEmptySnapshot();
    try {
      const raw = storage.getItem(this.#key);
      if (raw === null) return createEmptySnapshot();
      const parsed: unknown = JSON.parse(raw);
      return isProgressSnapshot(parsed) ? parsed : createEmptySnapshot();
    } catch {
      return createEmptySnapshot();
    }
  }

  #write(completedIds: readonly string[]): ProgressSnapshot {
    const snapshot: ProgressSnapshot = { completedIds, updatedAt: new Date().toISOString() };
    const storage = getStorage();
    if (!storage) throw new Error('Almacenamiento local no disponible');
    storage.setItem(this.#key, JSON.stringify(snapshot));
    return snapshot;
  }
}

function getStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}
