# Portal corporativo — Volador Colombia

Portal web modular (Astro 7 + islas React 19 + Tailwind CSS v4). Fase 1: módulo **SG-SST**
(inducción del Proyecto Cobrasco y canal de reporte de actos y condiciones inseguras).

Interfaz: primitivas de [shadcn/ui](https://ui.shadcn.com) (Radix) en `src/core/ui/primitives`, iconos
lucide-react, tipografías Geist y Geist Mono (`@fontsource-variable`), paleta zinc con el verde Volador
(`#234a3a`) como acento. Micro-interacciones: motion, auto-animate, sonner (toasts), vaul (drawers) y
canvas-confetti (una ráfaga al completar la inducción). Todo respeta `prefers-reduced-motion`.

## Rutas

| Ruta | Contenido |
| --- | --- |
| `/` | Inicio con la grilla de módulos (SG-SST activo; los demás, próximamente) |
| `/sst` | Inducción SG-SST como asistente guiado (pasos `#formatos`, `#capacitacion`, `#evaluacion` y `#resumen`), con progreso guardado en el dispositivo |
| `/sst/capacitaciones` | Biblioteca de capacitaciones (presentaciones y videos, solo consulta) |
| `/sst/reportes` | Canal de reporte: botón "Reportar ahora", QR (tarjeta en escritorio, drawer en móvil) y conceptos clave |

## Desarrollo local (Node ≥ 22.23.4 y pnpm)

El gestor de paquetes es **pnpm**, fijado en `packageManager` de `package.json` y activado con Corepack. Desde
Node 25, Corepack ya no viene incluido; si falta, instálalo una vez con `npm install -g corepack`.

```sh
corepack enable   # una vez: activa pnpm con la versión de packageManager
pnpm install
pnpm dev          # http://localhost:4321
pnpm check        # astro check (0 errores / 0 warnings)
pnpm build        # astro check && astro build → dist/
pnpm preview
```

Notas de pnpm:
- No hay scripts de build que aprobar: la única dependencia con binario nativo es `sharp`, que usa el
  precompilado de `@img/sharp-*` y no ejecuta scripts de instalación.
- `sharp` está declarada como `devDependency` (misma versión que trae Astro) porque la usa
  `scripts/qr-display.mjs`; con pnpm, un paquete no declarado no es accesible.
- `pnpm-workspace.yaml` lo genera pnpm: excluye `tailwind-merge@3.7.3` de la política de antigüedad mínima de
  versiones (`minimumReleaseAgeExclude`).

## Con Docker Desktop

El portal de producción (nginx) es el servicio por defecto y queda corriendo de forma persistente
(`restart: unless-stopped`): vuelve a levantarse solo al reiniciar Docker Desktop o el equipo.

```sh
pnpm docker:up     # build + levanta el portal → http://localhost:8080 (healthcheck cada 30 s)
pnpm docker:logs   # logs en vivo del portal
pnpm docker:down   # detiene y elimina el portal

pnpm docker:dev    # desarrollo con hot reload → http://localhost:4321 (perfil "dev")
docker compose --profile dev down   # detiene también el contenedor de desarrollo
```

La imagen usa `node:22-alpine` con Corepack y `pnpm install --frozen-lockfile`; copia primero
`package.json`, `pnpm-lock.yaml` y `pnpm-workspace.yaml` para reutilizar la capa de dependencias.

Equivalentes sin pnpm: `docker compose up -d --build portal-prod` y `docker compose --profile dev up -d portal-dev`.
Estado y salud: `docker ps` muestra `volador-portal-prod` como `healthy`.

El servicio `portal-dev` monta el código como volumen y usa sondeo de archivos
(`CHOKIDAR_USEPOLLING=true`) para que el hot reload funcione en Windows/macOS. Mientras esté activo ocupa el
puerto 4321, el mismo que usan las pruebas E2E: detenlo antes de ejecutar `pnpm test:e2e`.

### Acceso desde el celular (misma red Wi-Fi)

Abre `http://<IP-local-del-equipo>:8080`. En Windows la IP se consulta con `ipconfig` (adaptador Wi-Fi o
Ethernet, campo "Dirección IPv4"). Si no carga, permite el puerto 8080 en el Firewall de Windows.

## Despliegue en Cloudflare

Sitio estático (Cloudflare Pages o Workers con assets estáticos):

| Ajuste | Valor |
| --- | --- |
| Build command | `pnpm build` |
| Build output directory | `dist` |
| Variable de entorno | `NODE_VERSION=22.23.4` (lo que exige `engines`) |

- Cloudflare detecta pnpm por el `pnpm-lock.yaml` (y la versión por `packageManager`); no hace falta configurarlo.
- `public/_headers` se copia a `dist/_headers`:
  - Caché de un año e inmutable para `/_astro/*` (archivos con hash).
  - Cabeceras de seguridad para todo el sitio: `nosniff`, `Referrer-Policy` y `Permissions-Policy` sin cámara,
    micrófono ni ubicación.
  - A propósito no hay `X-Frame-Options` ni CSP de `frame-src`, que bloquearían los visores embebidos de
    Google Drive y Canva.
- La página 404 se genera como `dist/404.html` y Cloudflare la sirve automáticamente.
- `astro.config.mjs` define `site` con la URL de producción
  (`https://volador-colombia.emmanuel-bustamante.workers.dev`); la variable `PUBLIC_SITE_URL` la reemplaza si el
  portal cambia de dominio. El visor de Office de los formatos Word/Excel siempre lee el archivo de esa URL
  (también desde `localhost` o la red local), así que la vista previa solo funciona si producción ya tiene el
  archivo desplegado. `tests/e2e/document-access.spec.ts` lo verifica sin stubs; contra el sitio desplegado:
  `PLAYWRIGHT_BASE_URL=https://volador-colombia.emmanuel-bustamante.workers.dev pnpm exec playwright test document-access`.
- Los formatos oficiales viven en `public/docs/sst/` (Word/Excel) y se sirven con su `Content-Type` por
  extensión; `_headers` no los bloquea (solo `nosniff`).

## Pruebas E2E y QA visual (Playwright)

```sh
pnpm exec playwright install chromium                 # una vez
sudo pnpm exec playwright install-deps chromium       # una vez en Linux/WSL: librerías del sistema para Chromium
pnpm test:e2e                                         # build + preview + 2 proyectos: mobile (360x740) y desktop (1280x800)
pnpm test:e2e:ui                                      # modo interactivo
```

Sin permisos de administrador, la misma suite corre en la imagen oficial de Playwright (Linux). Esa imagen trae
Node 26 sin Corepack: se instala en una carpeta temporal del contenedor. `pnpm_config_verify_deps_before_run=false`
evita que pnpm reinstale el `node_modules` del equipo con otro store:

```sh
docker run --rm --ipc=host --init --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -e COREPACK_ENABLE_DOWNLOAD_PROMPT=0 -e pnpm_config_verify_deps_before_run=false \
  -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.65.2-noble sh -c '\
    mkdir -p /tmp/bin && npm i -g --silent --prefix /tmp/corepack corepack && \
    /tmp/corepack/bin/corepack enable --install-directory /tmp/bin pnpm && \
    PATH=/tmp/bin:$PATH pnpm test:e2e'
```

Las capturas para revisión humana (cada página, cada paso de la inducción, la tarea abierta, el resumen final,
el visor de capacitaciones y, en móvil, el drawer del QR) quedan en `tests/e2e/__screenshots__/<proyecto>/`.
Nota: el `webServer` usa `astro preview --ignore-lock` porque Astro 7 pasa `preview` a segundo plano cuando
detecta un agente de IA, y Playwright necesita el proceso en primer plano.

## Dónde se edita el contenido

Todo el contenido de negocio vive en `src/modules/sst/data/`; los componentes no contienen textos, URLs ni
códigos de formato.

- `cobrasco.data.ts`: inducción (pasos, nombres cortos y anclas, actividades, textos del asistente, ficha técnica
  por defecto en `metaDefaults`). El correo del área de SST para el resumen final está pendiente
  (`TODO(datos): contactEmail`).
- `reports.data.ts`: canal de reportes (URL del formulario, QR, pasos de "¿Cómo funciona el reporte?" y el aviso
  mientras el canal está en configuración).
- `trainings.data.ts`: biblioteca de capacitaciones (categorías y recursos).
- `media.data.ts`: URLs compartidas (presentación de Canva y videos de Drive). La inducción y la biblioteca leen
  de aquí, así que un ID de video se cambia en un solo lugar.
- `navigation.data.ts`: pestañas del módulo y accesos rápidos.
- `concepts.data.ts`: conceptos clave del canal de reportes (peligro, riesgo, condiciones y actos inseguros).

- PDF de formatos: `public/docs/<CODIGO>.pdf` (ver `public/docs/README.md`).
- Marca (`src/core/config/site.ts`): logotipo en `public/images/brand/logo.svg` (o `.png`). Mientras no exista,
  se muestra el monograma "VC" sobre el verde Volador.
- QR del canal de reportes: PNG oficial en `public/images/sst/qr-reportes.png` (se descarga tal cual; reemplazarlo
  si cambia `reportUrl`). Después de reemplazarlo, `pnpm qr:display` regenera la copia liviana que se muestra.

## Estructura

```
src/
  core/               # núcleo transversal (diseño, layout, persistencia, registro de módulos)
  modules/sst/        # módulo SG-SST (dominio, datos, servicios, componentes)
  modules.config.ts   # único punto que une core + módulos
  pages/              # rutas finas: solo composición
```

Nuevo módulo = carpeta `src/modules/<id>/` + una línea en `src/modules.config.ts`.
