# Correo y dominios

Cómo están montados los dominios propios del portal y el correo de inicio de sesión del panel (Supabase Auth con SMTP
de Resend), y qué hay que configurar a mano en Cloudflare y en Supabase en cada ambiente. Ningún secreto vive en el
repositorio: aquí solo van nombres y dónde se configuran.

## Dominios

La zona `sstvoladorsas.com` está en la misma cuenta de Cloudflare que los Workers. Los dominios se declaran en
`frontend/wrangler.jsonc` como `routes` con `custom_domain: true`. Al desplegar, wrangler crea el registro DNS y
el certificado; no hay que tocar DNS a mano.

| Ambiente | Portal (Worker web) | También responde | `PUBLIC_SITE_URL` (web y API) |
| --- | --- | --- | --- |
| Producción | `volador-colombia` → `https://sstvoladorsas.com` y `https://www.sstvoladorsas.com` (301 al apex) | `https://volador-colombia.emmaok.workers.dev` | `https://sstvoladorsas.com` |
| QA | `volador-qa` → `https://qa.sstvoladorsas.com` | `https://volador-qa.emmaok.workers.dev` | `https://qa.sstvoladorsas.com` |
| Dev | `pnpm dev` | — | `http://localhost:4321` (`backend/.dev.vars`) |

- **La API no tiene URL propia** (`workers_dev: false` en `backend/wrangler.jsonc`). Se llega a ella solo por el
  Service Binding `API` del portal, en `<dominio>/api/*`.
- **`PUBLIC_SITE_URL` vive en dos lugares** y deben coincidir:
  - `frontend/wrangler.jsonc`: `site` de Astro y visor de Office.
  - `backend/wrangler.jsonc`: QR del certificado (`/verificar/<codigo>`), QR de acceso de los trabajadores
    (`/sst/ingresar?empresa=`) y enlace del correo del admin (`/admin/auth/confirmar`).

  Si se cambia el dominio, hay que **redesplegar los dos Workers**.
- Los certificados ya emitidos guardan su PDF con el QR de la URL de ese momento (snapshot inmutable). Los de
  producción emitidos antes del dominio propio apuntan a `volador-colombia.emmanuel-bustamante.workers.dev`, que ya
  no responde (el subdominio de la cuenta hoy es `emmaok`).
- El manifest de la PWA, robots.txt y los enlaces internos usan rutas relativas: no dependen del dominio. El QR
  de `/sst/reportes` se genera con el dominio de la petición: si cambia el dominio, hay que volver a imprimirlo
  ([Reportes](reportes-condicion.md)).

### www → apex (301)

`www.sstvoladorsas.com` está en las `routes` del Worker de producción para que tenga DNS y certificado. La
redirección la hace una **Redirect Rule de la zona**, antes de llegar al Worker. Los archivos estáticos (incluida la
portada, que está prerenderizada) se sirven sin pasar por el código, así que una redirección en el middleware no los
cubriría.

Cloudflare → `sstvoladorsas.com` → Rules → Redirect Rules → Create rule (Single Redirect):

- **Cuando:** Hostname equals `www.sstvoladorsas.com`
- **Entonces:** Dynamic, expresión `concat("https://sstvoladorsas.com", http.request.uri.path)`, código **301**,
  marcar **Preserve query string**.

Prueba: `curl -sI https://www.sstvoladorsas.com/sst?empresa=X` → `301` y `location: https://sstvoladorsas.com/sst?empresa=X`.

### Web Analytics de la zona: `no-transform` en el HTML

**Por qué.** La zona tiene activo el *Automatic setup* de Cloudflare Web Analytics, que inserta el script
`static.cloudflareinsights.com/beacon.min.js` en el HTML del dominio propio. En workers.dev no lo hace. Solo lo
inserta cuando la petición pide HTML (`accept: text/html`, como un navegador), así que un `curl` sin esa cabecera no
lo muestra. La CSP del portal (`script-src 'self' …`) lo bloquea, y cada página deja un error de CSP en la consola.
No se pudo apagar desde el dashboard ni por la API, así que lo evita el propio portal: Cloudflare no modifica una
respuesta que lleva `Cache-Control: no-transform`.

**Dónde se aplica.** Solo en las respuestas HTML; los assets conservan su caché:

| Respuesta | Quién pone la cabecera | `Cache-Control` |
| --- | --- | --- |
| Páginas del Worker (SSR: `/sst/*`, `/contratistas/*`, `/verificar/*`, `/admin/*`) | `src/middleware.ts` → `aplicarCabeceras` (solo si es `text/html`) | la de la página + `no-transform` (p. ej. `private, no-store, no-transform`) |
| Páginas prerenderizadas (portada, `/privacidad`, `/offline`, `/sst/capacitaciones`, `/sst/reportes`) y la página 404 (`/404`) | `_headers`, generado al compilar (`astro.config.mjs` → `archivoHeaders` con `rutasDePaginas`) | `public, max-age=0, must-revalidate, no-transform` (la de Cloudflare por defecto + `no-transform`) |
| `/_astro/*`, `/sw.js`, imágenes, `/api/*` (JSON) | sin cambios | `public, max-age=31536000, immutable`, `no-cache`, … |

La lógica está en `frontend/src/core/security/cabeceras.ts` (`conNoTransform` suma la directiva sin reemplazar la
política). Una página prerenderizada nueva entra sola en `_headers` al compilar. Pruebas:
`frontend/test/cabeceras.test.ts` y `tests/e2e/seguridad.spec.ts` (portada y 404 con `no-transform` y sin el
script).

**No se abre la CSP.** No se agrega `static.cloudflareinsights.com` a `script-src` ni `cloudflareinsights.com` a
`connect-src`, y no se quita el `no-transform` para "arreglar" un error de CSP. Medir visitas sería una decisión de
privacidad (Ley 1581) que hoy no está tomada.

Comprobación tras un despliegue (desde una red con filtro, fija la IP con `--resolve`, ver abajo):

```sh
curl -s -H 'accept: text/html' https://qa.sstvoladorsas.com/ | grep -c cloudflareinsights            # 0
curl -s -o /dev/null -D - -H 'accept: text/html' https://qa.sstvoladorsas.com/no-existe | grep -i cache-control  # …, no-transform
```

### Redes con filtro DNS

Algunas redes (FortiGuard, típico en universidades y empresas) bloquean los dominios recién registrados. Responden
con una IP propia y un certificado "Fortiguard SDNS Blocked Page", y se ve un error de certificado o "no se pudo
resolver". No es el portal: desde datos móviles u otra red funciona. Para las e2e desde esa red, se fija la IP real
en el contenedor (`--add-host qa.sstvoladorsas.com:<ip de Cloudflare>`), que se consulta con un DNS público.

## Correo de inicio de sesión del panel (Supabase Auth → SMTP de Resend)

El login del panel envía un correo con enlace y código (`signInWithOtp`). Ese correo lo manda **Supabase Auth**, no
la API: el SMTP se configura en el dashboard de cada proyecto de Supabase y la API no conoce la clave.

| Ambiente | Proyecto de Supabase | Remitente | Nombre del remitente | API key de Resend |
| --- | --- | --- | --- | --- |
| Producción | proyecto de producción | `no-responder@sstvoladorsas.com` | `Volador SST` | una propia, solo para producción |
| QA | `dwvnulvdssimfpcrwwyo` | `qa@sstvoladorsas.com` | `Volador SST · QA` | una propia, solo para QA |
| Dev | `wvihauylpbipsoggqueu` | SMTP incorporado de Supabase (2 correos/h) o la de QA | — | — |

- Dominio `sstvoladorsas.com` verificado en Resend (registros SPF y DKIM que entrega Resend, en la zona de
  Cloudflare). Recomendado: un registro DMARC (`_dmarc`, `v=DMARC1; p=none; rua=…`) para empezar a medir.
- **Una API key por ambiente**, con permiso *Sending access* y restringida al dominio `sstvoladorsas.com`. Así, revocar
  la de QA no tumba producción, y en Resend se ve qué ambiente envió cada correo.
- La key **solo** se pega en Supabase (campo *Password* del SMTP). Nunca en el repositorio, en `wrangler.jsonc` ni en
  `.dev.vars`.
- Rotar: crear la key nueva en Resend → pegarla en Supabase → probar un login → borrar la vieja en Resend.

Datos del SMTP en Supabase (Authentication → Emails → SMTP Settings → *Enable custom SMTP*):

| Campo | Valor |
| --- | --- |
| Sender email | el remitente del ambiente (tabla de arriba) |
| Sender name | el nombre del ambiente |
| Host | `smtp.resend.com` |
| Port | `465` |
| Username | `resend` |
| Password | la API key de Resend de ese ambiente |
| Minimum interval between emails | `60` segundos (por usuario) |

### Correo que envía la API (otro canal)

El envío del certificado de ingreso a contratistas sale de la API con la API de Resend (secretos `RESEND_API_KEY` y
`RESEND_FROM` del Worker `volador-api*`, `wrangler secret put`) y solo con la variable `EMAIL_ENABLED="true"` en
`backend/wrangler.jsonc`: cargar los secretos no basta. Hoy está apagado y sin secretos: el panel muestra "Correo
pendiente de configurar". Si se activa, usa otra key de Resend por ambiente (no la del SMTP de Auth) y el mismo
remitente del ambiente.

## Checklist de Supabase por ambiente

Repetir en el proyecto de cada ambiente (Dashboard de Supabase):

1. **Authentication → URL Configuration**
   - Site URL: `https://sstvoladorsas.com` (producción) · `https://qa.sstvoladorsas.com` (QA) · `http://localhost:4321` (dev).
   - Redirect URLs: `<Site URL>/admin/auth/confirmar**` (el `**` es necesario: el enlace lleva `?solicitud=…`).
     En QA, mientras queden correos viejos sin abrir, deja también
     `https://volador-qa.emmaok.workers.dev/admin/auth/confirmar**`.
2. **Authentication → Emails → SMTP Settings**: custom SMTP con los datos de la tabla anterior y el remitente del ambiente.
3. **Authentication → Emails → Templates**: en *Magic Link* y *Confirm signup*, el enlace `{{ .ConfirmationURL }}` y
   el código `{{ .Token }}` (el panel acepta los dos). Asunto y texto en español: copia los de
   [plantillas-correo](plantillas-correo/README.md).
4. **Authentication → Providers → Email**: Email OTP Expiration `3600` s (coincide con
   `REGLAS_ADMIN.enlaceMinutos`, 60 min) y Email OTP Length `6` (el panel acepta 6–10 dígitos).
5. **Authentication → Rate Limits**:
   - *Rate limit for sending emails*: `30` por hora (con SMTP propio Supabase permite subirlo; 30 alcanza: el
     panel ya limita 5 solicitudes por correo cada 15 min).
   - *Rate limit for verifying OTPs/token*: dejar el valor por defecto (el panel corta tras 5 fallos por correo / 15 min).
6. **Prueba**: `/admin/ingresar` con un admin activo → llega el correo desde el remitente del ambiente → el enlace
   vuelve a `<Site URL>/admin/auth/confirmar` y entra al panel; el código también entra.

## Checklist del día del merge (producción)

`main` todavía es el sitio Astro anterior al monorepo (sin `volador-api` ni migraciones): el merge cambia todo el
sistema. En este orden.

**Antes del merge**

1. Pausa los despliegues automáticos (Workers Builds) de `volador-colombia`: si no, el merge dispara un build con
   los comandos del sitio viejo.
2. Base de producción: `pnpm exec supabase link --project-ref <prod>` y `pnpm exec supabase db push` (migraciones
   `0001`–`0025`, sin `seed.sql`). Comprueba que existan la empresa y el programa activo.
3. Zona `sstvoladorsas.com`: crea la Redirect Rule de www → apex (ver [www → apex](#www--apex-301)). Web Analytics
   no requiere nada: el HTML sale con `no-transform` (ver arriba).

**Día del merge**

1. **Merge** del PR `deploy/qa` → `main`.
2. **API de producción:**
   - `git switch main && git pull && pnpm install --frozen-lockfile && pnpm -r check && pnpm -r build && pnpm test`
   - `pnpm deploy:api`
   - `cd backend && pnpm exec wrangler secret put SUPABASE_URL && pnpm exec wrangler secret put SUPABASE_SERVICE_ROLE_KEY && cd ..`
     (opcionales: `CF_ACCOUNT_ID`, `CF_STREAM_API_TOKEN`, `RESEND_API_KEY`, `RESEND_FROM`). Confirma con
     `pnpm exec wrangler secret list`.
3. **Web de producción:**
   - `pnpm deploy:web` (crea los dominios `sstvoladorsas.com` y `www.sstvoladorsas.com`).
   - Workers Builds de `volador-colombia`: build `pnpm install --frozen-lockfile && pnpm --filter frontend build`,
     deploy `cd frontend && pnpm exec wrangler deploy`. Crea el de `volador-api`: build
     `pnpm install --frozen-lockfile`, deploy `cd backend && pnpm exec wrangler deploy`. Reactiva los despliegues
     automáticos.
4. **Supabase de producción (a mano):** la [checklist de Supabase](#checklist-de-supabase-por-ambiente) con la
   Site URL `https://sstvoladorsas.com` y el remitente `no-responder@sstvoladorsas.com`. Luego el admin:
   `pnpm admin:crear -- --ambiente produccion --empresa <CODIGO> --email <correo>` (lee
   `backend/.dev.vars.produccion`, ignorado por git).
5. **Prueba de humo:**

   ```sh
   P=https://sstvoladorsas.com
   curl -s -o /dev/null -w '%{http_code}\n' $P/                    # 200
   curl -s $P/api/salud                                             # {"ok":true}
   curl -s -o /dev/null -w '%{http_code}\n' $P/api/sst/programa     # 401
   curl -s -o /dev/null -w '%{http_code}\n' $P/api/admin/resumen    # 401
   curl -sI "https://www.sstvoladorsas.com/sst?empresa=X" | grep -iE '^HTTP|location'   # 301 → https://sstvoladorsas.com/sst?empresa=X
   curl -s $P/robots.txt                                            # Disallow: /admin … (sin "Disallow: /")
   curl -s -H 'accept: text/html' $P/ | grep -c cloudflareinsights  # 0
   curl -sI -H 'accept: text/html' $P/ | grep -i cache-control      # …, no-transform
   ```

   En el navegador: login de un trabajador real; login del admin (el correo llega desde `no-responder@` y el
   enlace vuelve al dominio); un certificado nuevo con el QR en `https://sstvoladorsas.com/verificar/…`; consola
   sin errores de CSP. Opcional:
   `PLAYWRIGHT_BASE_URL=https://sstvoladorsas.com pnpm test:e2e:docker seguridad hub reportes`.
