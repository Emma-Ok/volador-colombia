// @ts-check
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/**
 * Compila el service worker (`src/sw/sw.ts`, TypeScript) a `/sw.js` con esbuild: en `astro dev` al vuelo en cada
 * petición y en `astro build` dentro de la salida del cliente, con la lista de precarga y una versión (hash).
 *
 * La versión cambia cuando cambia el código del service worker o su precarga (la página sin conexión y sus archivos),
 * **no con cada despliegue**: un PDF nuevo o un cambio en otra página no la mueven.
 */
const ENTRADA = fileURLToPath(new URL('../src/sw/sw.ts', import.meta.url));
const MARCA_VERSION = '__VERSION_SW__';
/** Siempre en la precarga (además de los estilos y fuentes que pide la página sin conexión). */
const PRECACHE_BASE = ['/offline/', '/manifest.webmanifest', '/favicon.svg', '/icons/icon-192.png', '/icons/icon-512.png'];

/** @param {{ precache: readonly string[]; minify: boolean }} opciones */
export async function compilar({ precache, minify }) {
  const resultado = await build({
    entryPoints: [ENTRADA],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    write: false,
    minify,
    legalComments: 'none',
    define: { VERSION_SW: JSON.stringify(MARCA_VERSION), PRECACHE_SW: JSON.stringify(precache) },
  });
  const [salida] = resultado.outputFiles;
  if (!salida) throw new Error('esbuild no produjo el service worker');
  const version = createHash('sha256').update(salida.text).digest('hex').slice(0, 12);
  return salida.text.replaceAll(MARCA_VERSION, version);
}

/** Archivos de `/_astro/` que nombra un HTML (CSS, fuentes, módulos de las islas). */
/** @param {string} html */
function archivosDe(html) {
  return [...new Set(html.match(/\/_astro\/[^"'\s)]+/g) ?? [])];
}

/**
 * Archivos de `/_astro/` de la página sin conexión más los módulos que esos JS importan (React, chunks comunes):
 * sin ellos la página se vería sin estilos o su isla no se hidrataría la primera vez sin red.
 * @param {URL} dir salida del cliente
 * @param {string} html
 */
async function precargaDe(dir, html) {
  const vistos = new Set(archivosDe(html));
  const pendientes = [...vistos].filter((ruta) => ruta.endsWith('.js'));
  while (pendientes.length > 0) {
    const ruta = /** @type {string} */ (pendientes.pop());
    const codigo = await readFile(new URL(`.${ruta}`, dir), 'utf8');
    for (const [, nombre] of codigo.matchAll(/["']\.\/([\w.-]+\.js)["']/g)) {
      const importado = `/_astro/${nombre}`;
      if (vistos.has(importado)) continue;
      vistos.add(importado);
      pendientes.push(importado);
    }
  }
  return [...vistos];
}

/** @returns {import('astro').AstroIntegration} */
export function serviceWorker() {
  return {
    name: 'volador:service-worker',
    hooks: {
      'astro:server:setup': ({ server }) => {
        server.middlewares.use((req, res, next) => {
          if (req.url !== '/sw.js') return next();
          compilar({ precache: PRECACHE_BASE, minify: false }).then(
            (codigo) => {
              res.setHeader('content-type', 'text/javascript; charset=utf-8');
              res.setHeader('cache-control', 'no-cache');
              res.end(codigo);
            },
            (error) => next(error),
          );
        });
      },
      'astro:build:done': async ({ dir }) => {
        const offline = await readFile(new URL('./offline/index.html', dir), 'utf8');
        const codigo = await compilar({ precache: [...PRECACHE_BASE, ...(await precargaDe(dir, offline))], minify: true });
        await writeFile(new URL('./sw.js', dir), codigo);
      },
    },
  };
}
