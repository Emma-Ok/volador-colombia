import { existsSync } from 'node:fs';
import { join } from 'node:path';

/** Solo para uso en servidor/build (frontmatter de Astro). `true` si `src` (`/images/...`) existe en `public/`. */
export function publicAssetExists(src: string): boolean {
  return existsSync(join(process.cwd(), 'public', src));
}

/** Primera candidata que exista en `public/`, o `undefined` si ninguna existe. */
export function findPublicAsset<T extends { readonly src: string }>(candidates: readonly T[]): T | undefined {
  return candidates.find((c) => publicAssetExists(c.src));
}
