# PWA con modo sin conexión — avance

Rama `feat/pwa-offline` (desde `refactor/arquitectura`). Sin cambios en la base de datos: lo que lo necesite va
en [pendientes-pwa.md](pendientes-pwa.md).

| Fase | Estado |
| --- | --- |
| 1 · Instalable (manifest, íconos, service worker, `/offline`) | ✅ hecha |
| 2 · Caché de lectura | pendiente |
| 3 · Cola de escritura | pendiente |
| 4 · Video sin conexión | pendiente |
| 5 · Pruebas | pendiente |

## Fase 1 · Instalable

### Service worker escrito a mano (no vite-pwa)
- **Las reglas son propias, no de precarga.** Lo importante aquí es qué *no* se guarda (panel, login, POST,
  datos de otra persona), limpiar la caché al salir y anular lo que esté en camino de guardarse. Workbox
  `generateSW` no lo expresa; con `injectManifest` el service worker se escribe a mano de todos modos, más las
  dependencias de Workbox.
- **Compatibilidad.** `@vite-pwa/astro` apunta a sitios estáticos o híbridos; aquí es Astro 7 con
  `output: 'server'` en Cloudflare Workers y Vite 8 (rolldown). Un plugin más en el build es un riesgo más.
- **Tamaño y control.** ~3 KB minificado, sin dependencias en el navegador. La única dependencia nueva es
  `esbuild` (devDependency, la misma versión 0.28.2 que ya traía Vite) para compilar el TypeScript.

### Piezas
- `frontend/src/core/pwa/rutas.ts`: clasificador puro de peticiones → estrategia (**lista de permitidos**: lo
  que no está, va a la red sin guardarse). Nombres de las cachés. Lo comparten el service worker y las islas.
- `frontend/src/sw/` (tsconfig propio con `lib: WebWorker`, excluido del tsconfig del frontend; `pnpm check`
  corre `tsc -p src/sw`): `sw.ts` (install, activate, fetch) y `estrategias.ts` (caché primero,
  stale-while-revalidate, solo red con respaldo).
- `frontend/integraciones/service-worker.mjs`: integración de Astro que compila `/sw.js` con esbuild. En
  `astro dev` al vuelo; en `astro build` lo escribe en la salida del cliente con la lista de precarga (la página
  sin conexión, sus estilos, fuentes y módulos JS, el manifiesto y los íconos) y una versión = hash del código.
  Cada versión tiene su caché de archivos (`volador-estatico-<hash>`); al activarse borra las anteriores.
- Registro: `frontend/src/core/pwa/registrar.ts` desde `BaseLayout` (en producción; en dev solo con
  `PUBLIC_PWA_DEV=true`, para que una copia guardada no tape los cambios).
- Manifiesto: `src/pages/manifest.webmanifest.ts` (prerenderizado, desde `site`): `start_url: /sst`,
  `display: standalone`, íconos 192, 512 y maskable 512. `apple-touch-icon` 180.
- Íconos: `frontend/scripts/iconos-pwa.mjs` (sharp) los genera desde el monograma del favicon a
  `public/icons/`.
- `/offline` (prerenderizada, noindex): "Sin conexión" + "Reintentar". El service worker la sirve en lugar de la
  página pedida (la URL sigue siendo la original, así que recargar reintenta esa página).
- `_headers`: `/sw.js` con `Cache-Control: no-cache`. La CSP ya permitía `worker-src 'self'`.

### Estrategias de la fase 1
| Petición | Estrategia |
| --- | --- |
| `/_astro/*`, `/icons/*`, `/images/*`, `/docs/*`, favicon, manifiesto | caché primero (caché del despliegue) |
| Páginas públicas prerenderizadas (`/`, `/sst/capacitaciones`, `/sst/reportes`, `/privacidad`, `/offline`) | stale-while-revalidate |
| Otras páginas del portal (login, recorrido…) | solo red; sin red → `/offline` |
| `/admin/**`, `/api/**`, otro origen, métodos distintos de GET | no se interceptan |
