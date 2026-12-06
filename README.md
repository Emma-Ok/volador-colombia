# Volador Colombia — portal y capacitaciones obligatorias

Monorepo (pnpm workspaces) desplegado en Cloudflare Workers:

| Workspace | Qué es |
| --- | --- |
| [`frontend/`](frontend/README.md) | Portal Astro 7 + React 19 (Worker `volador-colombia`). Inducción SG-SST, biblioteca, reportes y la capacitación del trabajador. |
| `backend/` | API (Worker `volador-api`): Hono + zod + Supabase. Sin URL pública: solo se llama por el Service Binding `API` del frontend. |
| `shared/` | `@volador/shared`: contratos TypeScript y esquemas zod compartidos. |
| `supabase/` | Migraciones SQL (`migrations/NNNN_*.sql`) y datos de prueba (`seed.sql`). |

```
navegador ──► volador-colombia (Astro)  ── /api/* ──► Service Binding API ──► volador-api (Hono) ──► Supabase (Postgres)
              páginas estáticas + SSR                                         service role (solo aquí)
```

## Capacitación del trabajador (Fases 1 y 2)

1. El trabajador escanea el QR → `/sst/capacitacion/ingresar?empresa=VOLADOR` e ingresa su cédula.
2. Ve el video del curso: no puede adelantar ni cambiar la velocidad; puede retroceder y reanuda donde quedó.
3. Cada 10 s de reproducción real (y al pausar, terminar u ocultar la página) el reproductor reporta los segundos
   vistos; el servidor valida (anti-trampa) y calcula el %.
4. Al alcanzar el mínimo (95 %) se habilita el paso 2: evaluación de 10 preguntas elegidas al azar (aprueba con 8,
   máx. 3 intentos; al agotarlos debe volver a ver el video y recibe 3 intentos nuevos). Califica el servidor.
5. Paso 3 (identificación de peligros) "No aplica / Próximamente" (Fase 3; `cursos.requiere_peligros = false`).
6. Paso 4: certificado PDF automático (A4 horizontal) con QR a `/verificar/<codigo>`, página pública sin login.

## Requisitos

- Node ≥ 22.23.4 y pnpm (versión fijada en `packageManager`; `corepack enable` la activa. Desde Node 25 Corepack
  no viene incluido: `npm install -g corepack` una vez).
- `backend/.dev.vars` con `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` y `PUBLIC_SITE_URL=http://localhost:4321`
  (copia `backend/.dev.vars.example`).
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
pnpm deploy:api       # despliega volador-api
pnpm deploy:web       # despliega volador-colombia (después de la API)
```

Prueba rápida de la API (mismo origen, a través del frontend):

```sh
curl -c /tmp/c.txt -X POST http://localhost:4321/api/sst/login \
  -H 'content-type: application/json' -d '{"cedula":"123456789","codigoEmpresa":"VOLADOR"}'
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

## Docker

`frontend/docker-compose.yml` levanta **solo el portal** (nginx con las páginas estáticas, `volador-portal-prod` en
:8080). El backend no corre en Docker: es el Worker `volador-api`. Ver [`frontend/README.md`](frontend/README.md).

## Base de datos

Las migraciones se aplican con el MCP de Supabase y se guardan en `supabase/migrations/` (ver `CLAUDE.md`).
Todas las tablas tienen RLS sin políticas: solo la service role del backend las lee y escribe.
Datos de prueba: empresa `VOLADOR`, trabajador con cédula `123456789` y el curso
"Tu trabajo tiene riesgos." (`supabase/seed.sql`).
