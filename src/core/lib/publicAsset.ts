import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Solo para uso en servidor/build (frontmatter de Astro). `true` si `src` (`/images/...`) existe en `public/`. */
export function publicAssetExists(src: string): boolean {
  return existsSync(join(process.cwd(), 'public', src));
}

/**
 * Solo para uso en servidor/build (frontmatter de Astro).
 * Devuelve la primera ruta pública (`/images/...`) que exista en `public/`,
 * o la última candidata si ninguna existe. Permite declarar en datos el
 * recurso definitivo con un fallback sin romper el build.
 */
export function resolvePublicAsset(candidates: readonly [string, ...string[]]): string {
  const found = candidates.find(publicAssetExists);
  return found ?? candidates[candidates.length - 1] ?? candidates[0];
}

/** Primera candidata que exista en `public/`, o `undefined` si ninguna existe. */
export function findPublicAsset<T extends { readonly src: string }>(candidates: readonly T[]): T | undefined {
  return candidates.find((c) => publicAssetExists(c.src));
}

/** Nombre de archivo de una ruta pública (para el atributo `download`). */
export function fileNameOf(src: string): string {
  return src.split('/').pop() ?? src;
}
