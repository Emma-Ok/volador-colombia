// Políticas de código (ver CLAUDE.md, "Políticas de código"). Solo reglas del núcleo de ESLint sobre el código de
// producción (`src/` de los tres workspaces); typescript-eslint solo aporta el parser (sin reglas con tipos).
// Lo que hoy las viola está en `eslint.excepciones.js` con su valor actual como tope: puede bajar, no subir.
import { builtinRules } from 'eslint/use-at-your-own-risk';
import tseslint from 'typescript-eslint';
import { EXCEPCIONES } from './eslint.excepciones.js';

/** Límites de la política. `max-lines` avisa desde 400 y falla desde 600. */
export const POLITICAS = {
  maxLineasAviso: 400,
  maxLineasError: 600,
  maxLineasFuncion: 80,
  complejidad: 12,
  profundidad: 4,
};

const sinVaciosNiComentarios = { skipBlankLines: true, skipComments: true };

/** Segunda instancia de `max-lines` (la misma regla del núcleo) para el límite duro: avisa a 400 y falla a 600. */
const politicas = { rules: { 'max-lines-error': builtinRules.get('max-lines') } };

const reglas = {
  'max-lines-per-function': ['error', { max: POLITICAS.maxLineasFuncion, ...sinVaciosNiComentarios, IIFEs: true }],
  complexity: ['error', { max: POLITICAS.complejidad }],
  'max-depth': ['error', { max: POLITICAS.profundidad }],
  'no-nested-ternary': 'error',
};

/** Una excepción `{ regla: tope }` reemplaza el límite de esa regla en ese archivo (`'off'` si no tiene número). */
function bloqueDeExcepcion([archivo, topes]) {
  const rules = {};
  for (const [regla, tope] of Object.entries(topes)) {
    if (tope === 'off') rules[regla] = 'off';
    else if (regla === 'max-lines') {
      rules['max-lines'] = 'off';
      rules['politicas/max-lines-error'] = ['error', { max: tope, ...sinVaciosNiComentarios }];
    }
    else if (regla === 'max-lines-per-function') rules[regla] = ['error', { max: tope, ...sinVaciosNiComentarios, IIFEs: true }];
    else rules[regla] = ['error', { max: tope }];
  }
  return { files: [archivo], rules };
}

export default [
  { ignores: ['**/dist/**', '**/.astro/**', '**/.wrangler/**', '**/node_modules/**', 'backend/src/adaptadores/supabase/database.types.ts', 'backend/src/assets/**'] },
  {
    files: ['{backend,frontend,shared}/src/**/*.{ts,tsx}'],
    languageOptions: { parser: tseslint.parser, ecmaVersion: 'latest', sourceType: 'module' },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { politicas },
    rules: {
      ...reglas,
      'max-lines': ['warn', { max: POLITICAS.maxLineasAviso, ...sinVaciosNiComentarios }],
      'politicas/max-lines-error': ['error', { max: POLITICAS.maxLineasError, ...sinVaciosNiComentarios }],
    },
  },
  // `ESLINT_SIN_EXCEPCIONES=1 pnpm exec eslint -f json .` mide los valores reales (para bajar los topes de la lista).
  ...(process.env.ESLINT_SIN_EXCEPCIONES ? [] : Object.entries(EXCEPCIONES).map(bloqueDeExcepcion)),
];
