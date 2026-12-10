// E2E del frontend en la imagen oficial de Playwright, en un contenedor efímero (`docker run --rm`): se borra al
// terminar y no queda ningún servicio. Útil en Linux/WSL sin las librerías de Chromium (sin sudo).
//
//   pnpm test:e2e:docker                     # suite completa (build + preview dentro del contenedor)
//   pnpm test:e2e:docker hub reportes        # solo esas specs (argumentos de `playwright test`)
//   PLAYWRIGHT_BASE_URL=https://… pnpm test:e2e:docker document-access   # contra un sitio desplegado
//   PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker programa   # contra `pnpm dev` (API + BD de dev)
//   PLAYWRIGHT_BASE_URL=https://qa.sstvoladorsas.com E2E_TRABAJADOR=<cédula>,<aaaa-mm-dd>,VOLADOR pnpm test:e2e:docker
//     # contra QA, sin programa, pwa ni screenshots (las dos primeras reinician la BD de dev; la última reescribe capturas)
//
// Con PLAYWRIGHT_BASE_URL el contenedor usa la red del equipo (`--network host`): así llega al dev server del
// contenedor volador-dev en localhost:4321.
//
// La imagen trae Node sin pnpm: se activa con Corepack en una carpeta temporal del contenedor, con la versión de
// `packageManager`. `pnpm_config_verify_deps_before_run=false` evita reinstalar el node_modules del equipo.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const { devDependencies } = JSON.parse(readFileSync(new URL('../frontend/package.json', import.meta.url), 'utf8'));
const playwrightVersion = String(devDependencies['@playwright/test']).replace(/^[^\d]*/, '');
const image = `mcr.microsoft.com/playwright:v${playwrightVersion}-noble`;

const quote = (arg) => `'${arg.replaceAll("'", "'\\''")}'`;
const testArgs = process.argv.slice(2).map(quote).join(' ');
const inner = [
  'mkdir -p /tmp/bin',
  'npm i -g --silent --prefix /tmp/corepack corepack',
  '/tmp/corepack/bin/corepack enable --install-directory /tmp/bin pnpm',
  `cd /work/frontend && PATH=/tmp/bin:$PATH pnpm exec playwright test ${testArgs}`,
].join(' && ');

const user = typeof process.getuid === 'function' ? ['--user', `${process.getuid()}:${process.getgid?.() ?? 0}`] : [];
const env = ['HOME=/tmp', 'COREPACK_ENABLE_DOWNLOAD_PROMPT=0', 'pnpm_config_verify_deps_before_run=false', 'ASTRO_TELEMETRY_DISABLED=1'];
if (process.env['PLAYWRIGHT_BASE_URL']) env.push(`PLAYWRIGHT_BASE_URL=${process.env['PLAYWRIGHT_BASE_URL']}`);
// Datos de las pruebas (p. ej. E2E_TRABAJADOR para correr contra QA, ver tests/e2e/fixtures.ts).
for (const [nombre, valor] of Object.entries(process.env)) if (nombre.startsWith('E2E_') && valor) env.push(`${nombre}=${valor}`);

const network = process.env['PLAYWRIGHT_BASE_URL'] ? ['--network', 'host'] : [];
const args = [
  'run',
  '--rm',
  '--init',
  '--ipc=host',
  ...network,
  ...user,
  ...env.flatMap((e) => ['-e', e]),
  '-v',
  `${root}:/work`,
  '-w',
  '/work',
  image,
  'sh',
  '-c',
  inner,
];
const result = spawnSync('docker', args, { stdio: 'inherit' });
process.exit(result.status ?? 1);
