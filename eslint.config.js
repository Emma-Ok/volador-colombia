// Políticas de código (ver CLAUDE.md, "Políticas de código"). Solo reglas del núcleo de ESLint sobre el código de
// producción (`src/` de los tres workspaces); typescript-eslint solo aporta el parser (sin reglas con tipos).
// Sin excepciones por archivo: la lista temporal de la fase 3 (57 archivos) se vació en la fase 6.
import { builtinRules } from 'eslint/use-at-your-own-risk';
import tseslint from 'typescript-eslint';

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

export default [
  {
    ignores: [
      '**/dist/**',
      '**/.astro/**',
      '**/.wrangler/**',
      '**/node_modules/**',
      'backend/src/adaptadores/supabase/database.types.ts',
      'backend/src/assets/**',
    ],
  },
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
];
