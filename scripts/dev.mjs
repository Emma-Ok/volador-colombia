// Desarrollo local: backend (wrangler dev, :8787) y frontend (astro dev, :4321) en paralelo.
//
// El Service Binding `API` del frontend encuentra al Worker `volador-api` por el "dev registry" de Cloudflare.
// En las versiones actuales `wrangler dev` y el plugin de Vite (Astro) usan carpetas por defecto distintas
// (~/.config/.wrangler/registry y ~/.config/cloudflare/dev-registry/v5): sin una ruta común, `/api/*` responde
// 503 "Worker volador-api not found". `CLOUDFLARE_DEV_REGISTRY_PATH` la respetan ambos.
import { fileURLToPath } from 'node:url';
import concurrently from 'concurrently';

// Argumentos extra van a `astro dev`: `pnpm dev --host 0.0.0.0` (lo usa el contenedor de compose.yaml).
const quote = (arg) => `'${arg.replaceAll("'", "'\\''")}'`;
const webArgs = process.argv.slice(2).map(quote).join(' ');

process.env['CLOUDFLARE_DEV_REGISTRY_PATH'] ??= fileURLToPath(new URL('../.wrangler/dev-registry', import.meta.url));

const { result } = concurrently(
  [
    { command: 'pnpm --filter backend dev', name: 'api', prefixColor: 'blue' },
    { command: `pnpm --filter frontend dev ${webArgs}`.trim(), name: 'web', prefixColor: 'magenta' },
  ],
  { killOthersOn: ['failure'] },
);

result.catch(() => {
  process.exitCode = 1;
});
