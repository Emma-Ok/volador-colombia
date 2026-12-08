/**
 * Pre-commit (husky → lint-staged): prettier y ESLint sobre los archivos staged, y los tipos del workspace que
 * tocan. tsc revisa el proyecto entero (no hay chequeo de tipos por archivo); un cambio en shared/ revisa también
 * a quienes lo importan. Los .astro pasan por `astro check`.
 */
const tsc = (workspace) => `pnpm --filter ${workspace} exec tsc --noEmit -p .`;
const workspacesDe = (archivos) => new Set(archivos.map((f) => f.match(/\/(backend|frontend|shared)\//)?.[1]).filter(Boolean));

function tipos(archivos) {
  const tocados = workspacesDe(archivos);
  if (tocados.has('shared')) ['backend', 'frontend'].forEach((w) => tocados.add(w));
  return [...tocados].map(tsc);
}

export default {
  '{backend,frontend,shared}/src/**/*.{ts,tsx}': ['prettier --write', 'eslint', tipos],
  '{backend,frontend,shared}/{test,tests}/**/*.{ts,tsx}': ['prettier --write', tipos],
  '{scripts/**/*.mjs,*.js}': ['prettier --write'],
  'frontend/src/**/*.astro': () => 'pnpm --filter frontend exec astro check',
};
