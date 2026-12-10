// Tipos de la base para el backend, generados desde el proyecto Supabase de dev (`pnpm db:types`).
//
// Escribe backend/src/adaptadores/supabase/database.types.ts con la salida de la CLI. Córrelo después de aplicar una
// migración en dev. Requiere una sesión de la CLI (`pnpm exec supabase login`); no depende del proyecto enlazado
// (que es el de QA) porque el ref va explícito. Alternativa sin CLI: `generate_typescript_types` del MCP de Supabase.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const PROYECTO_DEV = 'wvihauylpbipsoggqueu';
const DESTINO = new URL('../backend/src/adaptadores/supabase/database.types.ts', import.meta.url);
const ENCABEZADO = [
  '// Generado desde el proyecto Supabase de dev con `pnpm db:types`. No editar a mano: regenerar tras aplicar cada',
  '// migración en dev (docs/deploy-qa.md).',
].join('\n');

function generar() {
  try {
    return execFileSync('pnpm', ['exec', 'supabase', 'gen', 'types', 'typescript', `--remote=${PROYECTO_DEV}`, '--schema', 'public'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'inherit'],
    });
  } catch {
    console.error('✗ No se pudieron generar los tipos: revisa la conexión y la sesión de la CLI (`pnpm exec supabase login`).');
    process.exit(1);
  }
}

const tipos = generar();
if (!tipos.includes('export type Database')) {
  console.error('✗ La CLI no devolvió tipos (salida inesperada); no se escribió nada.');
  process.exit(1);
}
writeFileSync(DESTINO, `${ENCABEZADO}\n${tipos.trimEnd()}\n`);
console.log('✓ backend/src/adaptadores/supabase/database.types.ts (desde Supabase dev)');
