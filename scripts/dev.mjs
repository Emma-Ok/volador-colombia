// Desarrollo local: backend (wrangler dev, :8787) y frontend (astro dev, :4321) en paralelo.
//
// El Service Binding `API` del frontend encuentra al Worker `volador-api` por el "dev registry" de Cloudflare.
// En las versiones actuales `wrangler dev` y el plugin de Vite (Astro) usan carpetas por defecto distintas
// (~/.config/.wrangler/registry y ~/.config/cloudflare/dev-registry/v5): sin una ruta común, `/api/*` responde
// 503 "Worker volador-api not found". `CLOUDFLARE_DEV_REGISTRY_PATH` la respetan ambos.
//
// Base de datos de la API: por defecto backend/.dev.vars (proyecto Supabase de dev). Con `--db=local` o
// `VOLADOR_DB=local`, backend/.dev.vars.local (Supabase local en Docker, `pnpm db:start`):
//   pnpm dev:local                          # en el equipo (SUPABASE_URL=http://127.0.0.1:54321)
//   VOLADOR_DB=local docker compose up -d   # en volador-dev
// En el contenedor, 127.0.0.1 es el propio contenedor: compose.yaml define VOLADOR_SUPABASE_URL_LOCAL
// (http://host.docker.internal:54321) y aquí se pasa como un segundo --env-file que solo cambia SUPABASE_URL
// (en wrangler, el último archivo gana).
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import concurrently from 'concurrently';

const BASES = ['dev', 'local'];
const argumentos = process.argv.slice(2);
const db = argumentos.find((a) => a.startsWith('--db='))?.slice('--db='.length) ?? process.env['VOLADOR_DB'] ?? 'dev';
if (!BASES.includes(db)) {
  console.error(`✗ Base desconocida «${db}»: usa ${BASES.join(' o ')}.`);
  process.exit(1);
}
if (db === 'local' && !existsSync(new URL('../backend/.dev.vars.local', import.meta.url))) {
  console.error('✗ Falta backend/.dev.vars.local: cópialo de backend/.dev.vars.local.example (docs/02-como-probarlo.md).');
  process.exit(1);
}

// Argumentos extra van a `astro dev`: `pnpm dev --host 0.0.0.0` (lo usa el contenedor de compose.yaml).
const quote = (arg) => `'${arg.replaceAll("'", "'\\''")}'`;
const webArgs = argumentos
  .filter((a) => !a.startsWith('--db='))
  .map(quote)
  .join(' ');

function argumentosApi() {
  const urlLocal = process.env['VOLADOR_SUPABASE_URL_LOCAL'];
  if (db !== 'local' || !urlLocal) return '';
  const carpeta = new URL('../.wrangler/', import.meta.url);
  mkdirSync(carpeta, { recursive: true });
  const archivo = new URL('supabase-local-url.env', carpeta);
  writeFileSync(archivo, `SUPABASE_URL=${urlLocal}\n`);
  return ` --env-file ${quote(fileURLToPath(archivo))}`;
}

process.env['CLOUDFLARE_DEV_REGISTRY_PATH'] ??= fileURLToPath(new URL('../.wrangler/dev-registry', import.meta.url));

const { result } = concurrently(
  [
    // `dev:local` = wrangler dev --env-file .dev.vars.local (con --env-file, wrangler no lee .dev.vars).
    {
      command: `pnpm --filter backend ${db === 'local' ? 'dev:local' : 'dev'}${argumentosApi()}`,
      name: `api·${db}`,
      prefixColor: 'blue',
    },
    { command: `pnpm --filter frontend dev ${webArgs}`.trim(), name: 'web', prefixColor: 'magenta' },
  ],
  { killOthersOn: ['failure'] },
);

result.catch(() => {
  process.exitCode = 1;
});
