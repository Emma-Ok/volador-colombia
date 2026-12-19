# Portal corporativo — Volador Colombia (`frontend/`)

> Workspace `@volador/frontend` del monorepo. Instalación, `pnpm dev`, backend (`volador-api`), base de datos y
> despliegue completo: [`../README.md`](../README.md). Los comandos se ejecutan desde la **raíz** del repositorio.

Portal web modular (Astro 7 + islas React 19 + Tailwind CSS v4). Módulo **SG-SST**: inducción del Proyecto
Cobrasco (recorrido con sesión, medido en el servidor, hasta el certificado), biblioteca de capacitaciones y canal
de reporte de actos y condiciones inseguras.

Interfaz: primitivas de [shadcn/ui](https://ui.shadcn.com) (Radix) en `src/core/ui/primitives`, iconos
lucide-react, tipografías Geist y Geist Mono (`@fontsource-variable`), paleta zinc con el verde Volador
(`#234a3a`) como acento. Micro-interacciones: motion, auto-animate, sonner (toasts), vaul (drawers) y
canvas-confetti (una ráfaga cuando el certificado queda disponible). Todo respeta `prefers-reduced-motion`.

## Rutas

| Ruta                   | Contenido                                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`                    | Inicio con la grilla de módulos (SG-SST activo; los demás, próximamente)                                                                                                            |
| `/sst`                 | Entrada de la inducción: sin sesión → `/sst/ingresar` (conserva `?empresa=`); con sesión → siguiente actividad o certificado                                                        |
| `/sst/ingresar`        | Ingreso del trabajador (cédula + código de empresa; el QR trae `?empresa=CODIGO`; `?next=` vuelve a la página pedida)                                                               |
| `/sst/actividad/<id>`  | Una actividad del programa: panel lateral (secciones, N/12, candados) + detalle según el tipo (formato, video, evaluación, peligros, asistencia) + Anterior/Siguiente y "Continuar" |
| `/sst/certificado`     | Entrada final: vista previa y descarga del certificado (o lo que falta para obtenerlo)                                                                                              |
| `/sst/capacitaciones`  | Biblioteca de capacitaciones (presentaciones y videos, solo consulta)                                                                                                               |
| `/sst/reportes`        | Canal de reporte: botón "Reportar ahora", QR (tarjeta en escritorio, drawer en móvil) y conceptos clave                                                                             |
| `/sst/capacitacion/**` | Rutas anteriores: 301 a `/sst/ingresar`, `/sst/certificado` o `/sst` (conservan la query)                                                                                           |
| `/verificar/<codigo>`  | Verificación pública de un certificado (sin login)                                                                                                                                  |
| `/admin/**`            | Panel del responsable SST (noindex)                                                                                                                                                 |
| `/api/*`               | Proxy al Worker `volador-api` (mismo origen)                                                                                                                                        |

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
reportes). El recorrido con sesión (`/sst`, `/sst/actividad/**`, `/sst/certificado`), `/admin` y `/api/*` necesitan
los Workers: usa `pnpm dev`.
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
- `astro.config.mjs` define `site` con `PUBLIC_SITE_URL` de `wrangler.jsonc` según el ambiente que se compila
  (producción `https://sstvoladorsas.com`, QA `https://qa.sstvoladorsas.com`); una `PUBLIC_SITE_URL` del proceso
  la reemplaza. El visor de Office de los formatos Word/Excel siempre lee el archivo de esa URL
  (también desde `localhost` o la red local), así que la vista previa solo funciona si producción ya tiene el
  archivo desplegado. `tests/e2e/document-access.spec.ts` lo verifica sin stubs; contra el sitio desplegado:
  `PLAYWRIGHT_BASE_URL=https://sstvoladorsas.com pnpm test:e2e:docker document-access` (desde la raíz).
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
# Recorrido /sst con sesión (API + BD de dev): contra `pnpm dev`, con la red del equipo
PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker programa document-access
```

`programa.spec.ts` recorre de 0/12 al certificado (escritorio) y el drawer móvil; deja capturas en `../tmp/programa/`
y usa `scripts/e2e-db.mjs` para reiniciar a los trabajadores de prueba y marcar los videos completos. Con
`astro preview` (sin API) esas specs se omiten.

Las capturas para revisión humana de las páginas estáticas (inicio, reportes, capacitaciones, el visor y el QR) quedan en `tests/e2e/__screenshots__/<proyecto>/`
(`screenshots.spec.ts` las **sobrescribe**).
Nota: el `webServer` usa `astro preview --ignore-lock` porque Astro 7 pasa `preview` a segundo plano cuando
detecta un agente de IA, y Playwright necesita el proceso en primer plano.

## Dónde se edita el contenido

Todo el contenido de negocio vive en `src/modules/sst/data/`; los componentes no contienen textos, URLs ni
códigos de formato.

- Las **actividades de la inducción** (formatos, videos, evaluación, peligros, asistencias) viven en la base de datos
  (`programas`, `secciones`, `actividades`; ver `../supabase/migrations/0005_programa_actividades.sql`).
- `induccion.data.ts`: textos del recorrido (panel lateral, estados, candados, "Continuar", toasts) y ficha técnica
  por defecto (`metaDefaults`).
- `capacitacion.data.ts`: ingreso, reproductor, evaluación, identificación de peligros, certificado y rutas.
- `reports.data.ts`: canal de reportes (URL del formulario, QR, pasos de "¿Cómo funciona el reporte?" y el aviso
  mientras el canal está en configuración).
- `trainings.data.ts`: biblioteca de capacitaciones (categorías y recursos).
- `media.data.ts`: URLs compartidas (visor de Office de los formatos, presentación de Canva y videos de Drive).
- `navigation.data.ts`: pestañas del módulo, accesos rápidos, cifras del inicio y saludo del header.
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
  pages/sst/          # recorrido con sesión (index, ingresar, actividad/[id], certificado; SSR) + páginas estáticas
  core/               # núcleo transversal (diseño, layout, navegación, registro de módulos)
  modules/sst/        # módulo SG-SST (dominio, datos, servicios, componentes)
  modules.config.ts   # único punto que une core + módulos
  pages/              # rutas finas: solo composición
```

Nuevo módulo = carpeta `src/modules/<id>/` + una línea en `src/modules.config.ts`.
