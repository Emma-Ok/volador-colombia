# Volador Colombia — portal e inducción SG-SST

Monorepo (pnpm workspaces) desplegado en Cloudflare Workers:

| Workspace | Qué es |
| --- | --- |
| [`frontend/`](frontend/README.md) | Portal Astro 7 + React 19 (Worker `volador-colombia`). Inducción SG-SST (recorrido con sesión hasta el certificado), biblioteca y reportes. |
| `backend/` | API (Worker `volador-api`): Hono + zod + Supabase. Sin URL pública: solo se llama por el Service Binding `API` del frontend. |
| `shared/` | `@volador/shared`: contratos TypeScript y esquemas zod compartidos. |
| `supabase/` | Migraciones SQL (`migrations/NNNN_*.sql`) y datos de prueba (`seed.sql`). |
| [`docs/`](docs/README.md) | **Documentación**: qué se construyó, cómo probarlo, guía del trabajador y guía del responsable SST. |

```
navegador ──► volador-colombia (Astro)  ── /api/* ──► Service Binding API ──► volador-api (Hono) ──► Supabase (Postgres)
              páginas estáticas + SSR                                         service role (solo aquí)
```

## Inducción del trabajador: un solo recorrido en `/sst`

La inducción SG-SST del Proyecto Cobrasco es un **programa de 12 actividades** en la base de datos (migración
`0005`), en tres secciones, y el avance lo calcula el servidor:

| Sección | Actividades | Cómo se completa |
| --- | --- | --- |
| Formatos | 4 formatos (TH-FOR-011, SST-FOR-093, SST-FOR-011, SST-FOR-057) | Descargar, diligenciar y **"Marcar como firmado"** (se guarda en el servidor) |
| Capacitación | 3 videos con seguimiento + reporte de actos y condiciones inseguras | Videos: solos al ver el 95 % (anti-trampa). Peligros: al registrar la identificación GTC 45 (se desbloquea al aprobar la evaluación) |
| Evaluación | Evaluación + 3 registros de asistencia | Evaluación: al aprobar (10 preguntas al azar, aprueba con 8, máx. 3 intentos; se desbloquea con el video de inducción). Asistencias: solas al completar su actividad de origen |

1. Inicio → **Abrir módulo** → `/sst`. Sin sesión pide cédula + fecha de expedición (día/mes/año) + código de
   empresa (`/sst/ingresar`; el QR trae
   `?empresa=VOLADOR`) y vuelve al recorrido. El header saluda "Hola, {nombre} · Salir" (y "Panel SST" si además
   hay sesión de admin).
2. Panel lateral (en el celular, un drawer con la barra de progreso siempre visible): avance N/12 y %, accesos a
   Reportar riesgo y Biblioteca, y cada sección con sus actividades (completada ✓, siguiente, bloqueada con candado
   y el motivo "Primero completa «…»").
3. Cada actividad tiene su página `/sst/actividad/<id>` con el panel según el tipo (formato, reproductor, evaluación,
   identificación de peligros o asistencia), Anterior/Siguiente y "Continuar: {siguiente}".
4. Al llegar a 12/12 se emite el **certificado** (uno por trabajador y programa): entrada final "Certificado"
   (`/sst/certificado`) con vista previa y descarga del PDF (A4 horizontal) y QR a `/verificar/<codigo>`, página
   pública sin login (muestra "Revocado" y la fecha si el responsable SST lo revocó).

Las rutas anteriores `/sst/capacitacion/**` (incluidos los QR impresos con `/sst/capacitacion/ingresar?empresa=…`)
redirigen con 301 al recorrido, conservando la query.

## Panel del responsable SST (Fase 3)

`/admin` (fuera de `/sst`, noindex, cookie propia `sst_admin` de 8 h): resumen de cumplimiento del programa, lista
con búsqueda, filtros, paginación y avance N/12 por trabajador, detalle por trabajador (actividades una a una, línea
de tiempo de video/evaluación/peligros/certificado, editar, reiniciar = reinducción, PDF, revocar),
alta individual (fecha de expedición obligatoria; la lista marca "Sin fecha"), importación CSV
(`cedula;nombre;cargo;tipo;fecha_expedicion`, reporte de errores por fila), exportaciones CSV
(cumplimiento con una columna por actividad, y peligros: UTF-8 con BOM y `;`), consolidado de peligros y QR de acceso de los trabajadores. Todo se
filtra por la empresa del admin y las acciones quedan en `audit_log`.

**Ingreso:** correo → **enlace mágico** de Supabase Auth (`signInWithOtp` desde el backend con PKCE:
`emailRedirectTo = ${PUBLIC_SITE_URL}/admin/auth/confirmar?solicitud=<id>`; el `code_verifier` queda en
`admin_enlaces`, un solo uso, 60 min). `/admin/auth/confirmar` lo canjea en el backend (`POST
/api/admin/login/enlace`), crea la misma cookie `sst_admin` y va siempre a `/admin`. Sigue valiendo el **código**
si la plantilla trae `{{ .Token }}` (el SMTP por defecto no deja editarla). Límite de 5 solicitudes y 5 fallos por
correo cada 15 min. En Authentication → URL Configuration: Site URL = el portal y Redirect URLs =
`<portal>/admin/auth/confirmar**` (valores por ambiente en `docs/02-como-probarlo.md`). El SMTP
por defecto de Supabase solo envía a miembros del equipo y con un límite bajo: en producción configura un SMTP propio.

**Dar de alta un admin** (la tabla `admins` no tiene grants para `anon`/`authenticated`; lo hace la service role):

```sh
# Admin de prueba: ADMIN_SEED_EMAIL de backend/.dev.vars, empresa VOLADOR
pnpm admin:crear
# Otro admin u otra empresa (idempotente: si el correo existe, lo reasigna y lo activa)
pnpm admin:crear -- --email sst@empresa.co --empresa ACME --nombre "Laura Gómez"
```

Para desactivarlo: `update public.admins set activo = false where email = '…';` (sus sesiones dejan de valer).

## Requisitos

- Node ≥ 22.23.4 y pnpm (versión fijada en `packageManager`; `corepack enable` la activa. Desde Node 25 Corepack
  no viene incluido: `npm install -g corepack` una vez).
- `backend/.dev.vars` con `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PUBLIC_SITE_URL=http://localhost:4321` y
  `ADMIN_SEED_EMAIL` (correo del admin de prueba, solo lo usa `pnpm admin:crear`) — copia `backend/.dev.vars.example`.
  La clave es la **secret key** del proyecto (`sb_secret_…`) o la `service_role` (JWT `eyJ…`), de
  Supabase → Project Settings → API Keys. No es la contraseña de la base de datos.

## Comandos (desde la raíz)

```sh
pnpm install
pnpm dev              # backend :8787 + frontend :4321 — abrir y probar siempre por http://localhost:4321
pnpm -r check         # tsc (shared, backend) + astro check
pnpm -r build         # backend (wrangler --dry-run) + frontend (astro build)
pnpm test             # pruebas unitarias del backend (vitest)
pnpm test:e2e:docker  # e2e del frontend en un contenedor efímero de Playwright (docker run --rm)
# Recorrido /sst de punta a punta (necesita la API y la BD de dev: con `pnpm dev` o el contenedor volador-dev arriba)
PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker programa document-access
pnpm admin:crear      # alta de un admin del panel (ver arriba)
pnpm docs:capturas    # regenera las capturas de docs/img (app corriendo; deja la BD de dev limpia)
pnpm docs:verificar   # revisa enlaces, imágenes y diagramas Mermaid de docs/
pnpm deploy:api       # despliega volador-api
pnpm deploy:web       # despliega volador-colombia (después de la API)
pnpm deploy:qa        # despliega el ambiente QA: volador-api-qa y luego volador-qa (no toca producción)
pnpm qa:demo reiniciar  # deja la demo de QA en cero (lee backend/.dev.vars.qa)
```

Prueba rápida de la API (mismo origen, a través del frontend):

```sh
curl -c /tmp/c.txt -X POST http://localhost:4321/api/sst/login \
  -H 'content-type: application/json' -d '{"cedula":"123456789","fechaExpedicion":"2010-03-15","codigoEmpresa":"VOLADOR"}'
curl -b /tmp/c.txt http://localhost:4321/api/sst/me
```

## Primer despliegue

```sh
cd backend
pnpm exec wrangler secret put SUPABASE_URL
pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY
cd ..
pnpm deploy:api
pnpm deploy:web
```

Despliegue continuo desde Git (Workers Builds, un proyecto por Worker):
- `volador-colombia`: build `pnpm install --frozen-lockfile && pnpm --filter frontend build`,
  deploy `cd frontend && pnpm exec wrangler deploy`.
- `volador-api`: build `pnpm install --frozen-lockfile`, deploy `cd backend && pnpm exec wrangler deploy`.

## Ambiente QA

Un segundo par de Workers, separado de producción: `volador-qa` (portal) → Service Binding → `volador-api-qa`.
Se configura con `env.qa` en `frontend/wrangler.jsonc` y `backend/wrangler.jsonc`; el ambiente se elige **al
compilar** el portal (`CLOUDFLARE_ENV=qa astro build`, que hace `pnpm deploy:qa`).

- `PUBLIC_SITE_URL` = `https://qa.sstvoladorsas.com` (dominio propio; también responde
  `https://volador-qa.emmaok.workers.dev`): el QR del certificado apunta a QA. Producción: `https://sstvoladorsas.com`.
  Dominios y correo: [docs/03-correo-y-dominios.md](docs/03-correo-y-dominios.md).
- Fuera de los buscadores: `<meta name="robots" content="noindex">`, `X-Robots-Tag: noindex, nofollow` y
  `robots.txt` con `Disallow: /`.
- Base de datos propia de QA (proyecto de Supabase `dwvnulvdssimfpcrwwyo`) con las migraciones `0001`–`0025` y la
  demo `supabase/seed-qa.sql`: empresa ficticia `DEMO`, trabajadores `1000000001` (2012-01-10), `1000000002`
  (2014-05-20) y `1000000003` (2016-09-30, fecha de expedición) y 2 contratistas (sin datos reales). El seed se genera
  desde `supabase/seed.sql` con `pnpm qa:demo sql > supabase/seed-qa.sql`.
- Scripts locales contra QA: copia `backend/.dev.vars.qa.example` como `backend/.dev.vars.qa` (ignorado por git).
  `pnpm qa:demo reiniciar` borra el avance, los certificados y los trabajadores creados por los testers, y restaura
  los de la demo. Admin de QA: `pnpm admin:crear -- --ambiente qa --empresa DEMO --email <correo>`.

Comandos, secretos, prueba de humo y cómo volver a desplegar: [`docs/deploy-qa.md`](docs/deploy-qa.md).

```sh
pnpm exec supabase db push --remote                      # migraciones nuevas (proyecto enlazado de QA)
cd backend && pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY --env qa && cd ..   # una vez
pnpm deploy:qa
```

## Seguridad

- Cabeceras en todas las respuestas (`frontend/src/core/security/cabeceras.ts`): CSP, `X-Frame-Options`,
  `Referrer-Policy`, `Permissions-Policy`, HSTS y `nosniff`. Los estáticos las reciben por `_headers`, que se
  **genera al compilar** (no se edita a mano).
- Ingreso del trabajador: cédula + **fecha de expedición** (segundo factor, migración `0007`). Cédula inexistente,
  empresa o fecha equivocadas → el mismo 401 `datos_no_coinciden`; sin fecha registrada → 403
  `fecha_expedicion_pendiente` (contactar al responsable SST). Máximo 10 fallos por IP y 5 por cédula cada 15 min
  (429), en `login_eventos` con hash de la IP, HMAC de la cédula (clave: la service role) y la cédula enmascarada;
  se borran a las 24 h (migración `0006`).
- Enlace del admin: PKCE con el verificador en el servidor, un solo uso, sin tokens en el fragmento ni redirecciones
  abiertas (destino fijo `/admin`); la página de confirmación responde con `Referrer-Policy: no-referrer`.
- `audit_log` guarda la cédula enmascarada (`****1234`) y nunca el código del certificado.
- Cuerpos de más de 2 MB → 413; códigos de certificado mal formados → 404.
- Pruebas de acceso entre empresas y trabajadores (IDOR) en `backend/test/idor.test.ts`.
- Aviso de privacidad (Ley 1581) en el ingreso y en `/privacidad`: **texto base pendiente de revisión legal**
  (`frontend/src/core/config/privacidad.ts`).

## Docker

`frontend/docker-compose.yml` levanta **solo el portal** (nginx con las páginas estáticas, `volador-portal-prod` en
:8080). El backend no corre en Docker: es el Worker `volador-api`. Ver [`frontend/README.md`](frontend/README.md).

## Base de datos

Las migraciones se aplican con el MCP de Supabase y se guardan en `supabase/migrations/` (ver `CLAUDE.md`).
Todas las tablas tienen RLS sin políticas: solo la service role del backend las lee y escribe.
Datos de prueba: empresa `VOLADOR`, trabajadores con cédula `123456789` y `1020300777`, el curso
"Tu trabajo tiene riesgos." con `requiere_peligros = true`, el programa "Inducción SG-SST · Proyecto Cobrasco" con
sus 12 actividades (`supabase/seed.sql`, mismo bloque que la migración `0005`) y el catálogo GTC 45 (31 peligros en
7 categorías, en la migración `0004`).
