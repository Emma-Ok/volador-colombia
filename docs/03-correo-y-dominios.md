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
  estático de `/sst/reportes` apunta al formulario de Google, no al portal.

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

### Web Analytics de la zona: apagar la inyección automática

Al agregar la zona, Cloudflare activa Web Analytics con **inyección automática** del script `beacon.min.js` en las
páginas HTML del dominio propio (en workers.dev no). La CSP del portal (`script-src 'self' …`) lo bloquea, y cada
página deja un error de CSP en la consola: lo detecta `tests/e2e/seguridad.spec.ts`.

Cloudflare → Analytics & Logs → Web Analytics → `sstvoladorsas.com` → Manage site → desactivar
**Automatic setup** (o eliminar el sitio de Web Analytics). Si algún día se quiere la analítica, es una decisión
de privacidad (Ley 1581): se agrega el script a mano y se permite `static.cloudflareinsights.com` en `script-src` y
`cloudflareinsights.com` en `connect-src` (`frontend/src/core/security/cabeceras.ts`).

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
`RESEND_FROM` del Worker `volador-api*`, `wrangler secret put`). Hoy no están cargados: el panel muestra "Correo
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
   el código `{{ .Token }}` (el panel acepta los dos). Asunto y texto en español.
4. **Authentication → Providers → Email**: Email OTP Expiration `3600` s (coincide con
   `REGLAS_ADMIN.enlaceMinutos`, 60 min) y Email OTP Length `6` (el panel acepta 6–10 dígitos).
5. **Authentication → Rate Limits**:
   - *Rate limit for sending emails*: `30` por hora (con SMTP propio Supabase permite subirlo; 30 alcanza: el
     panel ya limita 5 solicitudes por correo cada 15 min).
   - *Rate limit for verifying OTPs/token*: dejar el valor por defecto (el panel corta tras 5 fallos por correo / 15 min).
6. **Prueba**: `/admin/ingresar` con un admin activo → llega el correo desde el remitente del ambiente → el enlace
   vuelve a `<Site URL>/admin/auth/confirmar` y entra al panel; el código también entra.
