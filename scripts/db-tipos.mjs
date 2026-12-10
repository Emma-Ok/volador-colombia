// Tipos de la base para el backend, generados desde Supabase LOCAL (`pnpm db:types`, después de `pnpm db:reset`).
//
// Escribe backend/src/adaptadores/supabase/database.types.ts con la salida de
// `supabase gen types typescript --schema public` (base local), igual que la de `--remote`:
// - la CLI local entrega el código sin formato: se formatea con prettier en el estilo del generador remoto
//   (sin punto y coma, comillas dobles); el archivo está en .prettierignore y `pnpm format` no lo toca;
// - la CLI local no emite `__InternalSupabase` (versión de PostgREST que supabase-js usa para tipar): se conserva el
//   bloque del archivo actual, que es el de los proyectos alojados (dev, QA y producción).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import prettier from 'prettier';

const DESTINO = new URL('../backend/src/adaptadores/supabase/database.types.ts', import.meta.url);
const ENCABEZADO = [
  '// Generado con la CLI de Supabase (`pnpm exec supabase gen types typescript --remote=<ref> --schema public`). No',
  '// editar a mano: regenerar tras cada migración (docs/deploy-qa.md).',
].join('\n');
const BLOQUE_INTERNO = /\n {2}\/\/ Allows to automatically instantiate[\s\S]*?__InternalSupabase: \{[\s\S]*?\n {2}\}\n/;

function generar() {
  try {
    return execFileSync('pnpm', ['exec', 'supabase', 'gen', 'types', 'typescript', '--schema', 'public'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    console.error('✗ No se pudieron generar los tipos: ¿está arriba Supabase local? (`pnpm db:start`)');
    process.exit(1);
  }
}

const crudo = generar();
if (!crudo.includes('export type Database')) {
  console.error('✗ La CLI no devolvió tipos (salida inesperada); no se escribió nada.');
  process.exit(1);
}
let tipos = await prettier.format(crudo, { parser: 'typescript', semi: false });
if (!tipos.includes('__InternalSupabase: {')) {
  const interno = readFileSync(DESTINO, 'utf8').match(BLOQUE_INTERNO)?.[0];
  if (interno) tipos = tipos.replace('export type Database = {\n', `export type Database = {${interno}`);
}
writeFileSync(DESTINO, `${ENCABEZADO}\n${tipos.trimEnd()}\n`);
console.log('✓ backend/src/adaptadores/supabase/database.types.ts (desde Supabase local)');
