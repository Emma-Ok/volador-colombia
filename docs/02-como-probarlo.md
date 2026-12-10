# Cómo probarlo en tu PC

> Guía paso a paso para levantar la app en local, recorrerla completa y mostrarla a un cliente.

## 1. Requisitos

1. **Docker Desktop** abierto (recomendado), o bien Node ≥ 22.23.4 con pnpm (`corepack enable`).
2. El archivo `backend/.dev.vars` con estas variables (copia `backend/.dev.vars.example` y llena los valores):

   | Variable | Qué es |
   | --- | --- |
   | `SUPABASE_URL` | URL del proyecto Supabase de desarrollo. |
   | `SUPABASE_SERVICE_ROLE_KEY` | La **secret key** (`sb_secret_…`) o la `service_role`. Supabase → Project Settings → API Keys. No es la contraseña de la base. |
   | `PUBLIC_SITE_URL` | Dirección del portal. En local: `http://localhost:4321`. |
   | `ADMIN_SEED_EMAIL` | Tu correo de admin de prueba. Solo lo usa `pnpm admin:crear`. |

   Este archivo **nunca** se sube a Git.
3. **Supabase → Authentication → URL Configuration** (una vez por proyecto), para que el enlace del correo del
   panel vuelva al portal y no a `localhost:3000`:

   | Ambiente | Site URL | Redirect URLs |
   | --- | --- | --- |
   | Dev (`wvihauylpbipsoggqueu`) | `http://localhost:4321` | `http://localhost:4321/admin/auth/confirmar**` |
   | QA | `https://qa.sstvoladorsas.com` | `https://qa.sstvoladorsas.com/admin/auth/confirmar**` |
   | Producción | `https://sstvoladorsas.com` | `https://sstvoladorsas.com/admin/auth/confirmar**` |

   El `**` es necesario: la dirección lleva `?solicitud=…`. Si usas un túnel (sección 6), agrega también
   `https://*.trycloudflare.com/admin/auth/confirmar**`. SMTP y límites de cada ambiente:
   [03 · Correo y dominios](03-correo-y-dominios.md).

## 2. Arrancar

**Opción A: contenedor `volador-dev` (lo normal)**

1. En la raíz del proyecto: `docker compose up -d --build`.
2. Espera a que esté sano: `docker compose ps` debe decir `healthy` (la primera vez tarda unos minutos).
3. Para ver los registros: `docker compose logs -f dev`. Para reiniciarlo: `docker compose restart dev`.

**Opción B: sin Docker**

1. `pnpm install`
2. `pnpm dev`

No uses las dos a la vez: ambas ocupan el puerto 4321.

**Base de datos local (Supabase en Docker)**

Por defecto la API usa el proyecto Supabase de desarrollo. Para probar todo en tu PC, con una base que puedes
borrar y recrear (migraciones y datos de prueba incluidos):

1. `pnpm db:start`: levanta Supabase local (la primera vez descarga varios GB). Puertos: API `54321`, Postgres
   `54322`, Studio <http://localhost:54323> y Mailpit <http://localhost:54324> (los correos del panel llegan ahí).
2. `pnpm db:reset`: base nueva con todas las migraciones y `supabase/seed.sql`. Úsalo también para probar una
   migración nueva antes de llevarla a dev y QA.
3. Copia `backend/.dev.vars.local.example` como `backend/.dev.vars.local` y pon la `SECRET_KEY` que muestra
   `pnpm exec supabase status -o env`.
4. Arranca contra la base local:
   - en el contenedor: `VOLADOR_DB=local docker compose up -d` (la API llega a Supabase por
     `host.docker.internal:54321`; vuelve a la base de dev con `docker compose up -d`);
   - sin Docker para el portal: `pnpm dev:local`.
5. Admin del panel: `pnpm admin:crear --ambiente local --email admin@volador.local`; el código llega a Mailpit.

`pnpm db:types` regenera los tipos del backend desde la base local y `pnpm db:stop` la detiene.

**Direcciones**

| Qué | URL |
| --- | --- |
| Recorrido del trabajador (pide ingresar si no hay sesión) | <http://localhost:4321/sst?empresa=VOLADOR> |
| Ingreso del trabajador (igual al del QR) | <http://localhost:4321/sst/ingresar?empresa=VOLADOR> |
| Panel del responsable SST | <http://localhost:4321/admin> |
| Verificación de un certificado | `http://localhost:4321/verificar/<código>` |

Prueba siempre por `localhost:4321`. La API (puerto 8787) no se abre directamente: el portal la llama por dentro.

## 3. Usuarios de prueba

Datos actuales de la base de desarrollo:

| Rol | Dato para entrar | Fecha de expedición | Nombre |
| --- | --- | --- | --- |
| Código de empresa | `VOLADOR` | | Volador Colombia SAS |
| Trabajador | cédula `123456789` | **15 de marzo de 2010** (`2010-03-15`) | Andrés Felipe Castañeda (Trabajador) |
| Trabajador | cédula `1020300777` | **22 de julio de 2015** (`2015-07-22`) | Laura Peña Ruiz (Contratista) |
| Responsable SST | el correo de `ADMIN_SEED_EMAIL` | | admin de la empresa `VOLADOR` |

Las fechas son ficticias (`supabase/seed.sql`). En QA (empresa `DEMO`, `supabase/seed-qa.sql`):
`1000000001` → 10 de enero de 2012, `1000000002` → 20 de mayo de 2014 y `1000000003` → 30 de septiembre de 2016.

El programa activo es "Inducción SG-SST · Proyecto Cobrasco": 12 actividades (4 formatos, 3 videos de 52 s con
mínimo 95 %, evaluación de 10 preguntas con nota 8 y 3 intentos, identificación de peligros y 3 registros de
asistencia). La evaluación y los peligros son del curso "Tu trabajo tiene riesgos.".

Para consultarlos tú mismo (Supabase → SQL Editor):

```sql
select t.cedula, t.nombre, t.tipo, e.codigo_acceso
from public.trabajadores t join public.empresas e on e.id = t.empresa_id
order by t.nombre;

select a.email, a.activo, e.codigo_acceso
from public.admins a join public.empresas e on e.id = a.empresa_id;
```

Si no hay ningún admin, créalo con `pnpm admin:crear` (usa `ADMIN_SEED_EMAIL` y la empresa `VOLADOR`).

## 4. Reiniciar a un trabajador de prueba

Para repetir el recorrido desde cero. Supabase → SQL Editor, cambia la cédula y ejecuta todo:

```sql
do $$
declare
  t uuid := (select t.id from public.trabajadores t join public.empresas e on e.id = t.empresa_id
             where e.codigo_acceso = 'VOLADOR' and t.cedula = '1020300777');
begin
  if t is null then raise exception 'No existe ese trabajador'; end if;
  delete from public.certificados where trabajador_id = t;
  delete from public.respuestas where intento_id in (select id from public.intentos where trabajador_id = t);
  delete from public.intentos where trabajador_id = t;
  delete from public.identificaciones_peligros where trabajador_id = t;
  delete from public.progreso_video where trabajador_id = t;
  delete from public.progreso_actividad where trabajador_id = t;
  delete from public.sesiones where trabajador_id = t;
end $$;
```

Esto borra su avance (formatos firmados, videos, asistencias), intentos, peligros y certificado. El PDF viejo queda
huérfano en Storage (no estorba).

Desde la terminal: `node scripts/e2e-db.mjs reiniciar 1020300777 2015-07-22` hace lo mismo (y borra el PDF de
Storage), borra los ingresos fallidos de esa cédula y restablece su fecha de expedición.

Otra opción: `pnpm docs:capturas --limpiar` deja en cero a los **dos** trabajadores de prueba, borra los
trabajadores demo (cédulas `11002003…`) y también limpia los PDF de Storage.

**Atajo para no esperar los videos** (marca los 3 videos del programa como vistos; al recargar, sus registros de
asistencia se marcan solos). Desde la terminal: `node scripts/e2e-db.mjs videos 1020300777`. O en SQL:

```sql
insert into public.progreso_video (trabajador_id, curso_id, segundos_vistos, max_posicion, porcentaje, completado_at)
select t.id, c.id, c.duracion_seg, c.duracion_seg, 100, now()
from public.trabajadores t
join public.empresas e on e.id = t.empresa_id
join public.cursos c on c.empresa_id = e.id and c.activo
where e.codigo_acceso = 'VOLADOR' and t.cedula = '1020300777'
on conflict (trabajador_id, curso_id) do update
  set segundos_vistos = excluded.segundos_vistos, max_posicion = excluded.max_posicion,
      porcentaje = 100, completado_at = now(), updated_at = now();
```

## 5. Guion de prueba completo

Usa el celular (o el modo móvil del navegador, F12) para la parte del trabajador. Empieza con los trabajadores
reiniciados.

### Trabajador

- [ ] **Abrir módulo.** En el inicio (`/`) pulsa "Abrir módulo" en SG-SST.
  Deberías ver: la página de ingreso ("Ingresa a tu inducción").
- [ ] **Fecha equivocada.** Escribe `1020300777`, elige 23 / Julio / 2015 y pulsa Ingresar.
  Deberías ver: "Los datos no coinciden. Revisa tu cédula y la fecha de expedición."
- [ ] **Cédula no registrada.** Escribe `999999999` con cualquier fecha y pulsa Ingresar.
  Deberías ver: **el mismo** mensaje (no revela si la cédula existe).
- [ ] **Login.** Abre <http://localhost:4321/sst?empresa=VOLADOR>, escribe `1020300777`, elige 22 / Julio / 2015
  y pulsa Ingresar.
  Deberías ver: el código `VOLADOR` ya escrito (viene del enlace); luego la primera actividad ("Formato de
  autorización"), el avance **0/12 · 0 %** y "Hola, Laura Peña Ruiz · Salir" arriba.
- [ ] **Lista de actividades.** En el celular pulsa "Actividades" (en el computador está a la izquierda).
  Deberías ver: Formatos 0/4, Capacitación 0/4, Evaluación 0/4; la evaluación y el reporte de peligros con candado
  y "Primero completa «…»"; al final, "Certificado" con candado.
- [ ] **Formatos.** En cada formato: "Descargar formato" (y "Vista previa") y luego "Marcar como firmado".
  Deberías ver: "Actividad completada · 1/12" y el ✓ en la lista. Recarga (F5): sigue marcado (lo guarda el
  servidor).
- [ ] **Actividad bloqueada.** Abre la evaluación antes de ver el video.
  Deberías ver: "Esta actividad aún está bloqueada" y el botón "Ir a «Inducción y reinducción SG-SST…»".
- [ ] **Ver video.** En el video de inducción pulsa Reproducir y deja correr unos 20 segundos.
  Deberías ver: el % visto subiendo en el video y en "Progreso del video".
- [ ] **Intentar adelantar.** El reproductor no tiene barra para adelantar. Para forzarlo, abre la consola del
  navegador (F12 → Console) y ejecuta `document.querySelector('video').currentTime += 20`.
  Deberías ver: el video vuelve al punto visto y aparece "Para avanzar, mira el video sin adelantar.".
  El % no sube por el salto: lo calcula el servidor con el tiempo real reproducido.
- [ ] **Recargar.** Recarga la página (F5).
  Deberías ver: el mismo % de antes; el video sigue desde donde ibas.
- [ ] **Terminar el video.** Déjalo terminar.
  Deberías ver: "Video completado", el video y "Registro de asistencia – Inducción general del SG-SST" con ✓, y la
  evaluación ya sin candado.
- [ ] **Los otros dos videos.** Velos completos o usa el atajo de la sección 4 y recarga.
  Deberías ver: sus ✓ y el registro de asistencia de "Socialización de políticas".
- [ ] **Evaluación aprobada.** Responde las 10 preguntas bien, revisa y envía.
  Deberías ver: "¡Aprobaste la evaluación!", tu puntaje y "Continuar: Reporte de actos y condiciones inseguras".
  (Las respuestas correctas están en la tabla `opciones`, columna `es_correcta`; o
  `node scripts/e2e-db.mjs respuestas`.)
- [ ] **Evaluación reprobada y agotar intentos.** Con el otro trabajador (`123456789`, video de inducción marcado
  con el atajo), responde mal y envía. Repite hasta 3 veces.
  Deberías ver: "No alcanzaste la nota mínima" y "Te quedan 2 intentos"; al tercero, "Debes volver a ver el
  video". El video vuelve a 0 % y la evaluación queda otra vez con candado.
- [ ] **Peligros.** Con Laura: escribe área y actividad, marca 3 o 4 peligros, elige el nivel de cada uno,
  agrega observaciones y envía.
  Deberías ver: "¡Listo! Guardamos tu identificación", el último registro de asistencia con ✓, **12/12 · 100 %**,
  "¡Completaste la inducción! Tu certificado está listo." y una ráfaga de confeti.
- [ ] **Certificado.** Pulsa "Ver mi certificado" (o "Certificado" al final de la lista) y luego "Descargar PDF".
  Deberías ver: el código `VC-AAAA-XXXXXXXX` y el PDF con nombre, cédula, puntaje, fecha y un QR.
- [ ] **Verificar el QR.** Escanea el QR del PDF (o abre "Página de verificación").
  Deberías ver: "Certificado válido" con la cédula oculta (`****0777`).
- [ ] **Enlaces anteriores.** Abre <http://localhost:4321/sst/capacitacion/ingresar?empresa=VOLADOR>.
  Deberías ver: la misma página de ingreso (`/sst/ingresar?empresa=VOLADOR`): los QR impresos siguen sirviendo.

### Panel del responsable SST (computador)

- [ ] **Login con enlace.** Abre `/admin`, escribe tu correo de admin y pulsa "Enviar enlace".
  Deberías ver: "Te enviamos un correo. Ábrelo y toca el enlace, o escribe el código si lo trae". Abre el correo
  **en el mismo navegador** y toca el enlace: entras al panel (`/admin`). Si la plantilla trae `{{ .Token }}`,
  también puedes escribir el código.
- [ ] **Enlace usado o vencido.** Vuelve a abrir el mismo enlace del correo.
  Deberías ver: "El enlace venció o ya se usó" y el botón "Pedir un nuevo enlace".
- [ ] **Resumen.** Deberías ver: "Programa: Inducción SG-SST · Proyecto Cobrasco · 12 actividades", tarjetas de
  Trabajadores, Cumplimiento, Completados, En progreso, Sin iniciar y Certificados, y la tabla de trabajadores con
  la columna "Actividades" (N/12).
- [ ] **Buscar.** Escribe "Peña" en Buscar y pulsa Filtrar. Prueba también los filtros Estado y Tipo.
  Deberías ver: solo los que coinciden.
- [ ] **Detalle.** Pulsa el nombre de Laura.
  Deberías ver: "Actividades de la inducción" (cada una con su estado y fecha), la línea de tiempo (video,
  intentos, peligros con su nivel, certificado) y las acciones.
- [ ] **Crear trabajador.** "Nuevo trabajador": cédula, nombre, cargo, fecha de expedición, tipo → Guardar (sin
  fecha no deja guardar).
  Deberías ver: su página de detalle, en "Sin iniciar", con la fecha. Con esa cédula y esa fecha ya puede entrar.
- [ ] **Trabajador sin fecha.** Importa un CSV con una fila sin `fecha_expedicion` (o con la columna ausente).
  Deberías ver: la marca "Sin fecha" en la lista y un aviso en el resumen. Si ese trabajador intenta entrar:
  "Aún no tenemos registrada la fecha de expedición de tu cédula. Contacta al responsable SST para que la registre."
  Regístrala en su ficha (Editar datos) y ya puede entrar.
- [ ] **Importar CSV.** "Importar CSV" → "Descargar plantilla" → edítala (pon una fila con tipo "Practicante"
  para ver un error) → súbela → Importar.
  Deberías ver: "N creados · N actualizados · N con error" y la tabla de filas con error.
- [ ] **Exportar.** "Exportar cumplimiento" y "Exportar peligros".
  Deberías ver: dos archivos `.csv` que Excel abre con tildes y columnas separadas; el de cumplimiento con una
  columna por actividad (fecha en que la completó).
- [ ] **Reiniciar.** En el detalle de Laura: "Reiniciar capacitación" → "Sí, reiniciar".
  Deberías ver: "Capacitación reiniciada."; el video de inducción vuelve a 0 %, los intentos quedan "Archivado" y
  en la lista de actividades el video, su asistencia y la evaluación vuelven a pendiente. Los formatos firmados y el
  certificado se conservan.
- [ ] **Revocar.** "Revocar certificado", escribe el motivo → Revocar.
  Deberías ver: "Certificado revocado.". Al abrir su página de verificación: "Certificado revocado" y la fecha.
- [ ] **QR de acceso.** Botón "QR de acceso" arriba a la derecha.
  Deberías ver: el QR con el enlace `…/sst/ingresar?empresa=VOLADOR`, para copiar o descargar.

Al terminar, reinicia a los trabajadores de prueba (sección 4).

## 6. Mostrar la demo a un cliente desde tu PC

Un túnel de Cloudflare publica tu `localhost:4321` en una dirección `https://….trycloudflare.com` temporal.

1. Con la app corriendo, en otra terminal:

   ```sh
   pnpm dlx cloudflared tunnel --url http://localhost:4321 --http-host-header localhost:4321
   ```

   `--http-host-header` es **necesario**: sin él, el servidor de desarrollo rechaza la visita con
   "Blocked request. This host is not allowed." (protección de Vite). Así no hay que tocar `allowed hosts`.
2. Copia la dirección `https://….trycloudflare.com` que imprime y compártela.
3. Para que los **QR** (certificado y acceso) apunten al túnel y no a `localhost`:
   1. En `backend/.dev.vars` cambia `PUBLIC_SITE_URL=https://….trycloudflare.com`.
   2. Reinicia: `docker compose restart dev` (o detén y vuelve a lanzar `pnpm dev`).
   3. Los certificados emitidos **antes** del cambio conservan el QR viejo: reinicia al trabajador de la demo.
4. Al terminar: `Ctrl+C` en el túnel y devuelve `PUBLIC_SITE_URL=http://localhost:4321` (y reinicia).

Ten en cuenta:

- La dirección cambia cada vez que lanzas el túnel. Es solo para demos, no para operar.
- Mientras el túnel esté abierto, cualquiera con el enlace ve tu entorno de desarrollo. Ciérralo al terminar.
- El correo del enlace del admin lo recibes tú: haz el login del panel antes de la reunión (con el túnel, agrega su
  dirección a las Redirect URLs de Supabase, sección 1).

Para una demo estable (o para que otras personas prueben sin tu PC) está el **ambiente QA**: una dirección fija
`https://qa.sstvoladorsas.com`, con su propia base de datos y la empresa ficticia `DEMO`
(cédulas `1000000001`, `1000000002` y `1000000003`). Cómo publicarlo y reiniciarlo: README, sección "Ambiente QA".

## 7. Problemas comunes

| Síntoma | Causa | Solución |
| --- | --- | --- |
| Todo lo que usa datos falla con "No pudimos procesar la solicitud" (error 500) | `SUPABASE_URL` o `SUPABASE_SERVICE_ROLE_KEY` mal copiadas, o pusiste la contraseña de la base. | Copia la **secret key** (`sb_secret_…`) de Project Settings → API Keys y reinicia. |
| `/api/...` responde 503 "Worker volador-api not found" | Lanzaste el frontend suelto (`pnpm --filter frontend dev`). | Usa `pnpm dev` desde la raíz o el contenedor. |
| El contenedor no arranca ("port is already allocated") o Astro abre en `:4322` | El contenedor y `pnpm dev` a la vez, u otro proceso en el 4321. | Usa solo uno: `docker compose stop dev` o cierra el otro proceso. |
| "Tu sesión terminó. Vuelve a ingresar…" | La sesión del trabajador dura 12 h y la del admin 8 h; o reiniciaste al trabajador. | Vuelve a ingresar. |
| "Blocked request. This host is not allowed." | Entraste por un túnel sin `--http-host-header`. | Relanza el túnel con esa opción (sección 6). |
| No llega el correo del admin | Correo no deseado; límite de correos de Supabase; o el correo no está en `admins`. | Revisa spam; espera; confirma con el SQL de la sección 3 o ejecuta `pnpm admin:crear`. |
| El enlace del correo abre `localhost:3000` con `#error=otp_expired` | Falta la dirección de retorno en Supabase. | Authentication → URL Configuration: Site URL y Redirect URLs de la sección 1. |
| "El enlace venció o ya se usó" | Cada enlace sirve una vez y vence en 1 hora; abrir un correo viejo o pedir uno nuevo invalida el anterior. Algunos antivirus de correo "abren" los enlaces antes que tú. | Toca "Pedir un nuevo enlace"; si se repite, usa el código (si la plantilla lo trae). |
| "Los datos no coinciden. Revisa tu cédula y la fecha de expedición." | Cédula, fecha o código de empresa equivocados (el mensaje es el mismo a propósito). | Revisa el reverso de la cédula; en el panel, la ficha del trabajador muestra la fecha registrada. |
| "Aún no tenemos registrada la fecha de expedición…" | El trabajador no tiene fecha (lista: "Sin fecha"). | Regístrala en su ficha (Editar datos) o por CSV. |
| "Hiciste demasiados intentos. Espera 15 minutos…" (panel) | 5 códigos pedidos o 5 fallidos en 15 min. | Espera 15 minutos. |
| "Hiciste demasiados intentos. Espera 15 minutos…" (ingreso del trabajador) | 10 ingresos fallidos desde la misma conexión, o 5 con la misma cédula, en 15 min. | Espera 15 minutos o, en dev, `node scripts/e2e-db.mjs reiniciar <cédula>` (o vacía `public.login_eventos`). |
| El correo del código no trae números | La plantilla de Supabase no incluye `{{ .Token }}`. | Supabase → Authentication → Email Templates: agrega `{{ .Token }}` en **Magic Link** y **Confirm signup**. |
| "La evaluación de esta capacitación aún no está publicada" | Hay menos preguntas válidas activas que `preguntas_por_intento`. | Activa más preguntas (ver la guía del administrador). |
| "Ya registraste tu identificación de peligros" | Solo se registra una vez. | Reinicia al trabajador (sección 4). |
| El video dice "El video no cargó" | Sin internet (el video de muestra está en un servidor externo). | Revisa la conexión. |
| Cambié el código y no se ve | El contenedor no detectó el cambio. | `docker compose restart dev`. |

## 8. Regenerar las capturas de las guías

Con la app arriba: `pnpm docs:capturas`. Recorre la app en un contenedor de Playwright con datos demo (el recorrido
completo de 0/12 al certificado, con el video de inducción reproducido de verdad), guarda las imágenes en
`docs/img/` y al final deja la base limpia. No envía correos (usa un admin demo ficticio).
`pnpm docs:verificar` revisa que los enlaces e imágenes de `docs/` existan.
