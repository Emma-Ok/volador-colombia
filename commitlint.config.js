/**
 * Conventional commits (husky → commit-msg): `tipo(alcance): asunto`, con tipo de la lista estándar (feat, fix,
 * refactor, test, docs, chore, ci, build, perf, style, revert) en minúscula. Encabezado y líneas del cuerpo ≤ 100.
 * El asunto va en español; puede empezar con el nombre de un componente o una función (`ProgramaShell con …`), por
 * eso no se exige la caja del asunto.
 */
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'subject-case': [0],
  },
};
