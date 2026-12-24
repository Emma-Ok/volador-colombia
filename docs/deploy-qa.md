# Despliegue del ambiente QA

QA es una copia completa del portal, separada de producción: dos Workers propios y su propio proyecto de Supabase.
Nada de lo que se haga aquí toca el Worker de producción `volador-colombia` ni la base de dev.

## URLs y piezas

| Pieza | Nombre | Dirección |
| --- | --- | --- |
| Portal (Astro) | Worker `volador-qa` | https://qa.sstvoladorsas.com (custom domain; también https://volador-qa.emmaok.workers.dev) |
| API (Hono) | Worker `volador-api-qa` | Sin URL pública (`workers_dev: false`): solo por el Service Binding `API` del portal, en `https://qa.sstvoladorsas.com/api/*` |
| Base de datos | Supabase `volador-colombia-QA` (`dwvnulvdssimfpcrwwyo`) | https://dwvnulvdssimfpcrwwyo.supabase.co |
| Verificación de certificados | página pública del portal | `https://qa.sstvoladorsas.com/verificar/<codigo>` |

Igual que en producción, el navegador solo habla con el portal, en un **único origen**. `/api/*` pasa por el Service
Binding a la API, **sin CORS**: la API no envía cabeceras `Access-Control-Allow-*`, así que el navegador bloquea
cualquier otro origen. El frontend no conoce la URL ni las claves de Supabase (regla 1 del proyecto), por eso no hay
`frontend/.env.qa`. Las variables públicas del portal (`PUBLIC_SITE_URL`, `PUBLIC_DEPLOY_ENV=qa`) están en `env.qa` de
`frontend/wrangler.jsonc` y se leen al compilar con `CLOUDFLARE_ENV=qa`.

## Configuración

`backend/wrangler.jsonc` → `env.qa` (vars, no son secretas):

| Variable | Valor |
| --- | --- |
| `SUPABASE_URL` | `https://dwvnulvdssimfpcrwwyo.supabase.co` |
| `PUBLIC_SITE_URL` | `https://qa.sstvoladorsas.com` (QR del certificado y de acceso, enlace del correo del admin) |
| `EMAIL_ENABLED` | `false` |
| `PUBLIC_STREAM_CUSTOMER_CODE` | código de cliente de Cloudflare Stream |

Secretos de `volador-api-qa` (solo los nombres; los valores nunca van al repositorio):

| Secreto | Qué es | Obligatorio |
| --- | --- | --- |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret key `sb_secret_…` del proyecto de QA (Project Settings → API Keys) | Sí |
| `CF_ACCOUNT_ID`, `CF_STREAM_API_TOKEN` | Subida de videos desde `/admin/contenido/videos` | No |
| `RESEND_API_KEY`, `RESEND_FROM` | Envío del certificado de ingreso por correo (requiere además `EMAIL_ENABLED="true"`; desde la API, no es el SMTP de Auth: [03 · Correo y dominios](03-correo-y-dominios.md)) | No |

El backend no valida JWT de Supabase: las sesiones del trabajador y del admin son tokens opacos que se guardan
(como SHA-256) en la base, y el código del correo del admin lo verifica Supabase Auth en el servidor (`verifyOtp` /
`exchangeCodeForSession`). Por eso no hace falta el secreto JWT heredado (HS256) ni JWKS. La `sb_secret_…` solo vive en el
Worker de la API; la publishable key no se usa.

## Primer despliegue (hecho el 2026-12-08)

Desde la raíz, con la rama que se quiere publicar:

```sh
# 1. Sesiones (interactivas; las escribe la persona, no un agente)
pnpm exec supabase login
pnpm exec supabase link --project-ref dwvnulvdssimfpcrwwyo      # pide la contraseña de la BD
cd backend && pnpm exec wrangler login && cd ..                  # cuenta de Cloudflare del subdominio emmaok

# 2. Base de datos nueva: las migraciones y la semilla (empresa VOLADOR, sin personas)
pnpm exec supabase migration list --remote                       # qué falta
pnpm exec supabase db push --remote
pnpm exec supabase db query --remote -f supabase/seed-qa.sql     # se detiene si ya hay personas

# 3. API y luego el portal (siempre después del db push)
pnpm --filter backend run deploy:qa
cd backend && pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY --env qa && cd ..
pnpm --filter frontend run deploy:qa
```

`pnpm deploy:qa` (raíz) hace los dos despliegues seguidos: primero la API y después el portal.

## Volver a desplegar

1. Si hay migraciones nuevas, ya deben estar aplicadas en dev (MCP de Supabase), con los advisors revisados y los
   tipos regenerados con `pnpm db:types` (lee el proyecto de dev). Luego, en QA, ensaya y aplica:
   `pnpm exec supabase db push --remote --dry-run` y, si la lista es la esperada, `pnpm exec supabase db push --remote`.
2. `pnpm -r check && pnpm -r build && pnpm test`.
3. `pnpm deploy:qa`, enseguida de la migración. Con la **0032 es obligatorio**: cambia las claves únicas que usa el Worker
   y una pieza sin la otra no guarda el avance ([pasos](recordatorios-vencimiento.md#despliegue-en-qa)).
   La **0043 va antes del Worker**: sin su función, enviar la evaluación responde 500 (no guarda nada y se puede repetir).
4. Prueba de humo (abajo).

Los secretos se conservan entre despliegues; solo hay que volver a cargarlos si cambian
(`pnpm exec wrangler secret list --env qa` desde `backend/` muestra los nombres).

**QA tiene usuarios reales desde el 2026-12-10.** Ese día `scripts/qa/limpiar-qa.sql` convirtió la empresa `DEMO` en
`VOLADOR` y borró las personas ficticias. El script ya no hace nada si se repite, y la semilla se detiene si hay
personas. Ya no existe un comando para reiniciar QA.

Volver a una versión anterior: `pnpm exec wrangler deployments list --env qa` y
`pnpm exec wrangler rollback <version-id> --env qa` (en `backend/` o `frontend/`, según el Worker).

## Prueba de humo

```sh
QA=https://qa.sstvoladorsas.com
curl -s -o /dev/null -w '%{http_code}\n' $QA/api/salud                        # 200  ({"ok":true})
curl -s -o /dev/null -w '%{http_code}\n' $QA/api/sst/programa                 # 401  (sin sesión)
curl -s -o /dev/null -w '%{http_code}\n' $QA/api/admin/resumen                # 401  (sin sesión de admin)
curl -s -D - -o /dev/null -H 'Origin: https://otro-sitio.example' $QA/api/salud | grep -i access-control   # nada
curl -s -D - -o /dev/null -X OPTIONS -H 'Origin: https://otro-sitio.example' \
  -H 'Access-Control-Request-Method: POST' $QA/api/sst/login | grep -i access-control       # nada (preflight sin permiso)
curl -s -o /dev/null -w '%{http_code}\n' -X POST -H 'Origin: https://otro-sitio.example' \
  -H 'Content-Type: text/plain' --data '{}' $QA/api/sst/login                  # 403 (chequeo de origen de Astro)
curl -s -o /dev/null -w '%{http_code}\n' $QA/sst/ingresar?empresa=VOLADOR      # 200
```

`/api/salud` no toca la base de datos. Para confirmar que la API llega a Supabase, ingresa con una persona
registrada en el panel y la empresa `VOLADOR`.

## Supabase → Authentication → URL Configuration

- **Site URL:** `https://qa.sstvoladorsas.com`
- **Redirect URLs:** `https://qa.sstvoladorsas.com/admin/auth/confirmar**` (y, mientras haya enlaces viejos en
  correos sin abrir, `https://volador-qa.emmaok.workers.dev/admin/auth/confirmar**`)

SMTP propio (Resend) y límite de envíos: checklist en [03 · Correo y dominios](03-correo-y-dominios.md).

Para que el correo traiga también el código, agrega `{{ .Token }}` en Authentication → Email Templates (Magic Link y
Confirm signup).

## Admin SST de prueba (desde el dashboard)

El login del panel solo envía el correo si el email está en `public.admins` y activo. En **SQL Editor** del proyecto
de QA:

```sql
insert into public.admins (empresa_id, email, nombre, rol, activo)
select id, lower('<correo-que-puedas-leer>'), 'Responsable SST QA', 'sst', true
from public.empresas where codigo_acceso = 'VOLADOR'
on conflict (email) do update set activo = true, rol = 'sst', empresa_id = excluded.empresa_id;
```

Luego entra a `https://qa.sstvoladorsas.com/admin/ingresar` con ese correo: el usuario de Supabase Auth se
crea solo con el primer código. Alternativa desde la terminal:
`pnpm admin:crear -- --ambiente qa --email <correo>` (lee `backend/.dev.vars.qa`).
