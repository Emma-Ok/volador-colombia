// Políticas de código (ver CLAUDE.md, "Políticas de código"). Reglas del núcleo de ESLint y de typescript-eslint
// sobre el código de producción (`src/` de los tres workspaces). `no-floating-promises` necesita la información de
// tipos: el parser usa el project service (el tsconfig.json más cercano a cada archivo).
// Sin excepciones por archivo: la lista temporal de la fase 3 (57 archivos) se vació en la fase 6.
import { builtinRules } from 'eslint/use-at-your-own-risk';
import sonarjs from 'eslint-plugin-sonarjs';
import unicorn from 'eslint-plugin-unicorn';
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

/** typescript-eslint: sin `any`, sin promesas sueltas (await, return, .catch o `void` explícito) y sin variables sin uso. */
const reglasTs = {
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/no-floating-promises': 'error',
  '@typescript-eslint/no-unused-vars': [
    'error',
    { argsIgnorePattern: '^_', varsIgnorePattern: '^_', caughtErrorsIgnorePattern: '^_', ignoreRestSiblings: true },
  ],
};

/**
 * eslint-plugin-unicorn: solo estas ocho. La configuración recomendada completa choca con las convenciones del repo
 * (nombres en español, `null` de la base de datos, comentarios `/** … *\/` de una línea).
 */
const reglasUnicorn = {
  'unicorn/no-unsafe-string-replacement': 'error',
  'unicorn/no-useless-undefined': 'error',
  'unicorn/prefer-array-find': 'error',
  'unicorn/prefer-array-some': 'error',
  'unicorn/prefer-at': 'error',
  'unicorn/prefer-code-point': 'error',
  'unicorn/prefer-set-has': 'error',
  'unicorn/prefer-string-replace-all': 'error',
};

/**
 * Las primitivas de shadcn (`core/ui/primitives`) solo las usa `core/ui`. En los módulos, sus envolturas: los diálogos
 * devuelven el foco, traen la X de 44px en español y son hoja en el celular.
 */
const sinPrimitivas = {
  'no-restricted-imports': [
    'error',
    {
      patterns: [
        {
          group: ['**/ui/primitives/*'],
          message:
            'Usa la pieza de @core/ui: Modal, Confirmacion o DetailSheet; Progreso, Plegable, Desplegable o ProveedorTooltips; Button, Badge o Toaster.',
        },
        {
          group: ['radix-ui', '@radix-ui/*', 'vaul'],
          message: 'Las primitivas se envuelven en core/ui; los módulos usan esos componentes.',
        },
      ],
    },
  ],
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
    languageOptions: {
      parser: tseslint.parser,
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    linterOptions: { reportUnusedDisableDirectives: 'error' },
    plugins: { politicas, sonarjs, unicorn, '@typescript-eslint': tseslint.plugin },
    rules: {
      ...sonarjs.configs.recommended.rules,
      ...reglasUnicorn,
      ...reglas,
      ...reglasTs,
      'max-lines': ['warn', { max: POLITICAS.maxLineasAviso, ...sinVaciosNiComentarios }],
      'politicas/max-lines-error': ['error', { max: POLITICAS.maxLineasError, ...sinVaciosNiComentarios }],
    },
  },
  { files: ['frontend/src/modules/**/*.{ts,tsx}'], rules: sinPrimitivas },
];
