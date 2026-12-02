import { LocalStorageProgressRepository } from './LocalStorageProgressRepository';
import type { ProgressRepository } from './ProgressRepository';

/**
 * Punto único de cambio del backend de progreso.
 * Fase 2: sustituir por un adapter remoto (API) sin tocar los módulos.
 */
export function createProgressRepository(namespace: string): ProgressRepository {
  return new LocalStorageProgressRepository(namespace);
}
