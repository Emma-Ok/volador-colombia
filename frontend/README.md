# Portal corporativo — Volador Colombia (`frontend/`)

> Workspace `@volador/frontend` del monorepo. Instalación, `pnpm dev`, backend (`volador-api`), base de datos y
> despliegue completo: [`../README.md`](../README.md). Los comandos se ejecutan desde la **raíz** del repositorio.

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
| `/sst/capacitacion/ingresar` | Ingreso del trabajador (cédula + código de empresa; el QR trae `?empresa=CODIGO`) |
| `/sst/capacitacion` | Lleva al primer curso activo de la empresa (o a ingresar si no hay sesión) |
| `/sst/capacitacion/<cursoId>` | Paso 1: video con seguimiento de % visto (sin adelantar); pasos 2–4 bloqueados |
| `/sst/capacitacion/<cursoId>/evaluacion` | Paso 2: "Próximamente" (solo con el video completado) |
| `/api/*` | Proxy al Worker `volador-api` (mismo origen) |

## Desarrollo local (Node ≥ 22.23.4 y pnpm workspaces)

Desde la raíz del repositorio:

```sh
corepack enable                # una vez: activa pnpm con la versión de packageManager
pnpm install
pnpm dev                       # backend :8787 + este sitio :4321 (las rutas /api/* llegan al backend por Service Binding)
pnpm -r check                  # shared + backend + astro check (0 errores / 0 warnings)
pnpm -r build                  # backend (dry-run) + astro build → frontend/dist/{client,server}
pnpm --filter frontend preview # build de producción servido por workerd (sin backend: /api responde 503)
```

`pnpm --filter frontend dev` funciona solo; para que `/api/*` encuentre al backend hay que exportar la misma
`CLOUDFLARE_DEV_REGISTRY_PATH` que usa `scripts/dev.mjs` en ambos procesos.

## Con Docker Desktop

La imagen sirve con nginx **solo la parte estática** del sitio (`dist/client`: inicio, inducción, biblioteca,
reportes). La capacitación con sesión (`/sst/capacitacion/**`) y `/api/*` necesitan los Workers: usa `pnpm dev`.
El backend no va en Docker. La imagen instala solo `frontend` y `shared` (`pnpm install --frozen-lockfile --filter frontend...`).
El contexto de build es la raíz del monorepo (lockfile y workspace `shared/`).

```sh
pnpm --filter frontend docker:up     # build + portal estático → http://localhost:8080 (healthcheck cada 30 s)
pnpm --filter frontend docker:logs
pnpm --filter frontend docker:down
pnpm --filter frontend docker:dev    # astro dev con hot reload → http://localhost:4321 (sin backend)
```

### Acceso desde el celular (misma red Wi-Fi)

Abre `http://<IP-local-del-equipo>:8080`. En Windows la IP se consulta con `ipconfig` (adaptador Wi-Fi o
Ethernet, campo "Dirección IPv4"). Si no carga, permite el puerto 8080 en el Firewall de Windows.

## Despliegue en Cloudflare

El sitio es el Worker `volador-colombia` (`wrangler.jsonc`) con `@astrojs/cloudflare` en modo servidor: las páginas
de contenido se prerenderizan (`export const prerender = true`) y se sirven como assets; `/api/*` y las pantallas
de la capacitación se ejecutan en el Worker. El binding `API` apunta al Worker `volador-api`, que debe existir
antes (`pnpm deploy:api`).

```sh
pnpm deploy:web    # desde la raíz: astro build + wrangler deploy
```

Si el despliegue sigue conectado a Git (Workers Builds), en el panel de Cloudflare: directorio raíz `/`, build
`pnpm install --frozen-lockfile && pnpm --filter frontend build`, deploy `cd frontend && pnpm exec wrangler deploy`,
`NODE_VERSION=22.23.4`.

- `public/_headers` se copia a `dist/client/_headers`:
  - Caché de un año e inmutable para `/_astro/*` (archivos con hash).
  - Cabeceras de seguridad para todo el sitio: `nosniff`, `Referrer-Policy` y `Permissions-Policy` sin cámara,
    micrófono ni ubicación.
  - A propósito no hay `X-Frame-Options` ni CSP de `frame-src`, que bloquearían los visores embebidos de
    Google Drive y Canva.
- La página 404 se prerenderiza (`dist/client/404.html`) y Cloudflare la sirve automáticamente.
- Sin sesiones de Astro (`session: false`) ni binding de Cloudflare Images (`imageService: 'compile'`): el deploy no
  aprovisiona KV ni Images.
- `astro.config.mjs` define `site` con la URL de producción
  (`https://volador-colombia.emmanuel-bustamante.workers.dev`); la variable `PUBLIC_SITE_URL` la reemplaza si el
  portal cambia de dominio. El visor de Office de los formatos Word/Excel siempre lee el archivo de esa URL
  (también desde `localhost` o la red local), así que la vista previa solo funciona si producción ya tiene el
  archivo desplegado. `tests/e2e/document-access.spec.ts` lo verifica sin stubs; contra el sitio desplegado:
  `PLAYWRIGHT_BASE_URL=https://volador-colombia.emmanuel-bustamante.workers.dev pnpm test:e2e:docker document-access` (desde la raíz).
- Los formatos oficiales viven en `public/docs/sst/` (Word/Excel) y se sirven con su `Content-Type` por
  extensión; `_headers` no los bloquea (solo `nosniff`).

## Pruebas E2E y QA visual (Playwright)

```sh
pnpm --filter frontend exec playwright install chromium            # una vez
sudo pnpm --filter frontend exec playwright install-deps chromium  # una vez en Linux/WSL: librerías de Chromium
pnpm --filter frontend test:e2e     # build + preview + 2 proyectos: mobile (360x740) y desktop (1280x800)
pnpm --filter frontend test:e2e:ui  # modo interactivo
```

Sin permisos de administrador, la misma suite corre en la imagen oficial de Playwright, en un contenedor efímero
(`docker run --rm`: se borra al terminar; no hay servicio de Playwright en el compose):

```sh
pnpm test:e2e:docker                 # desde la raíz: suite completa (build + preview dentro del contenedor)
pnpm test:e2e:docker hub reportes    # solo esas specs
```

Las capturas para revisión humana (cada página, cada paso de la inducción, la tarea abierta, el resumen final,
el visor de capacitaciones y, en móvil, el drawer del QR) quedan en `tests/e2e/__screenshots__/<proyecto>/`
(`screenshots.spec.ts` las **sobrescribe**).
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
  si cambia `reportUrl`). Después de reemplazarlo, `pnpm --filter frontend qr:display` regenera la copia liviana que se muestra.

## Estructura

```
src/
  pages/api/[...path].ts  # proxy /api/* → Worker volador-api (Service Binding `API`)
  pages/sst/capacitacion/ # ingreso del trabajador y video con seguimiento (SSR, con sesión)
  core/               # núcleo transversal (diseño, layout, persistencia, registro de módulos)
  modules/sst/        # módulo SG-SST (dominio, datos, servicios, componentes)
  modules.config.ts   # único punto que une core + módulos
  pages/              # rutas finas: solo composición
```

Nuevo módulo = carpeta `src/modules/<id>/` + una línea en `src/modules.config.ts`.
