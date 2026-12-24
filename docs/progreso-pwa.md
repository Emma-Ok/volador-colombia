# PWA con modo sin conexión — avance

Rama `feat/pwa-offline` (desde `refactor/arquitectura`). Sin cambios en la base de datos: lo que lo necesite va
en [pendientes-pwa.md](pendientes-pwa.md).

| Fase | Estado |
| --- | --- |
| 1 · Instalable (manifest, íconos, service worker, `/offline`) | ✅ hecha |
| 2 · Caché de lectura | ✅ hecha |
| 3 · Cola de escritura | ✅ hecha |
| 4 · Video sin conexión | ✅ hecha |
| 5 · Pruebas | ✅ hecha (unitarias en verde; e2e escritas, sin correr) |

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
  Cada versión tiene su caché de archivos (`volador-estatico-<hash>`); al activarse conserva la anterior (las
  páginas guardadas piden sus `/_astro/*`, que ya no están en el servidor) y borra las demás. La versión **no**
  cambia con cada despliegue: solo si cambia el service worker o la página sin conexión.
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
| `/_astro/*` (con hash en el nombre) | caché primero (también la del despliegue anterior) |
| `/icons/*`, `/images/*`, `/docs/*`, favicon, manifiesto | stale-while-revalidate, confirmado con el servidor (`no-cache`): un formato corregido se ve en la siguiente apertura |
| Páginas públicas prerenderizadas (`/`, `/sst/capacitaciones`, `/sst/reportes`, `/privacidad`, `/offline`) | stale-while-revalidate |
| Otras páginas del portal (login, recorrido…) | solo red; sin red → `/offline` |
| `/admin/**`, `/api/**`, otro origen, métodos distintos de GET | no se interceptan |

## Fase 2 · Caché de lectura

### Qué se guarda y cómo
| Petición | Estrategia | Caché |
| --- | --- | --- |
| Páginas del recorrido: `/sst/actividad/:id`, `/sst/certificado`, `/sst/induccion` y las de `/contratistas` (formatos y documentos son paneles de la página de la actividad) | **red primero**; la copia si no hay red, si tarda más de 3 s o si el servidor falla (5xx). Si la red redirige (sesión vencida) o responde 403 (otra audiencia) se borra la copia; sin red ni copia → `/offline` | usuario |
| Entrada `/sst`, `/contratistas` | red (el servidor redirige a la siguiente actividad); sin red → la última actividad guardada de esa audiencia, o `/offline` | — |
| Datos: `GET …/programa`, `…/cursos/:id`, `…/formatos/:actividadId`, `…/peligros/catalogo`, `/api/contratistas/documentos` (también las de `/api/induccion`) | **red primero**, sin red la última copia | usuario |
| PDFs de formatos enviados (`…/formatos/:id/pdf`) y soportes subidos (`/api/contratistas/archivos/:id`) | **caché primero** (son inmutables) | usuario |
| PDF del certificado | stale-while-revalidate (puede revocarse) | usuario |
| Formatos de descarga (`/docs/**`) | stale-while-revalidate | del despliegue |

**Por qué los datos van con red primero y no con stale-while-revalidate:** las islas piden el programa justo
después de un logro (video completo, evaluación aprobada) para ver el estado que calculó el servidor. Con
stale-while-revalidate recibirían el de antes del logro. Las páginas también van a la red primero: con la copia al
instante, tras un despliegue se abría el HTML viejo, que pide archivos que ya no existen, y quedaba sin JavaScript.
Lo que llega después de los 3 s no se guarda (sus archivos no se han pedido: sin red no funcionaría). Si se vio la
copia, se corrige sola: `useProgramaEnVivo` pide el programa al montar (con red) y lo
reemplaza sin toasts; si cambió el estado de la actividad abierta (su panel también está viejo, p. ej. un formato
que ya se envió), olvida la copia y recarga desde la red.

### Nunca se guarda
- El panel: `/admin/**` y `/api/admin/**` no se interceptan (prueba en `test/pwa-rutas.test.ts`).
- Login, `/api/sst/me`, `/api/sst/cuenta` (trae el nombre del admin), la verificación pública, los POST y
  cualquier ruta que no esté en la lista de permitidos.
- Respuestas que no sean 200 del mismo origen o que vengan de una redirección (un 401, el login de una sesión
  vencida, la página 503 de "servicio no disponible").

### Datos de otra persona
- **Al salir** ("Salir" del header) y **al entrar** (login correcto, por si quien usó antes el celular no
  salió): `limpiarCacheUsuario()` borra la caché `volador-usuario-v1` y avisa al service worker, que sube su
  *generación*: una respuesta que iba en camino de guardarse cuando se limpió se descarta (no reaparece la
  página de quien salió).
- Las páginas se guardan sin la query (`?empresa=` no cambia lo que se ve con sesión).

### Sin conexión
- `/offline` lista las páginas del recorrido guardadas en el celular ("Puedes abrir sin señal").

### Limitaciones conocidas
- Los formatos Word/Excel se abren en visores externos (Google, Office): sin red no cargan aunque el archivo
  esté guardado; la descarga directa sí funciona.
- Las copias se refrescan al visitarlas con red; una actividad que nunca se abrió con red no está disponible sin
  conexión.
- No se pudo probar el service worker en un navegador real en esta sesión (Chromium no arranca en el WSL y
  Docker no estaba disponible); queda cubierto por las e2e de la fase 5 (escritas, sin correr).

## Fase 3 · Cola de escritura

### Piezas
- **Motor genérico** (`frontend/src/core/pwa/cola/`): `cola.ts` (`crearCola`: encolar, procesar, iniciar y cerrar
  sesión; almacén y ejecutor inyectados), `tipos.ts` y `almacenIdb.ts` (IndexedDB con **idb-keyval**, ~600 B:
  solo hacía falta clave-valor; `idb` aporta cursores e índices que aquí no se usan). Los `File`/`Blob` de las
  subidas se guardan tal cual.
- **Recorrido** (`frontend/src/modules/sst/services/cola/`): `datos.ts` (qué se encola y cómo se envía),
  `colaSst.ts` (instancia, `/api/sst/me` para saber de quién es la sesión, candado entre pestañas con Web Locks,
  evento `volador:cola`), `useColaPendiente.ts` (hook del shell, con `useReducer`) y `usePendienteDe.ts` (cada
  panel sabe si su envío espera y recibe su desenlace).
- Indicador: `shell/EstadoConexion.tsx` sobre el detalle de la actividad: "Sin conexión…", **"N pendientes de
  enviar"** con "Enviar ahora", o "Tu sesión venció… Ingresar".

### Qué se encola (solo cuando el envío falla por `sin_red`)
| Envío | Ref (una por) | Cómo no se duplica en el servidor |
| --- | --- | --- |
| Formato digital (datos + firma) | actividad | regla propia: una respuesta por persona y formato → 409 `formato_enviado` = ya enviado |
| Identificación de peligros | curso | una por persona → 409 `peligros_registrados` = ya enviado |
| Respuestas de la evaluación (intento ya abierto con red) | curso | el intento se cierra al calificar → 409 `intento_cerrado` = ya enviado |
| "Marcar como firmado / leído" | actividad | idempotente en el servidor |
| Subida de soportes del contratista | requisito + dosis | **`Idempotency-Key` existente (0022)**: la cola reusa la clave del intento que falló |

### Reglas
- **Reintentos:** al volver la red (`online`), al montar el shell y cada 20 s con red y algo pendiente. Cada
  pendiente espera 5 s, 15 s, 30 s, 1 min, 2 min y luego 5 min entre fallos. La vuelta se corta en la primera falla
  de red (lo demás tampoco saldría) o con 401 (se conserva todo y se pide ingresar).
- **Fallas del servidor** (5xx, 429, 408 o un 2xx ilegible): el envío se conserva y se aplaza con la misma espera,
  sin frenar a los demás. Mientras uno anterior espera, el 409 de otro también se aplaza (puede depender de aquel).
- **Rechazos del servidor** (validación, actividad bloqueada…): dejan de salir solos pero **no se borran**. Se ven
  sobre la actividad con el motivo, "Reintentar" y "Quitar" (con confirmación); enviarlo bien o encolar otro con la
  misma `ref` reemplaza al rechazado.
- **Duplicados locales:** una pendiente por `ref`; encolar otra vez devuelve la que ya estaba (salvo la rechazada).
- **Dueño:** cada pendiente lleva el `trabajadorId` de la sesión (lo fija el login; si la sesión es anterior a
  esta versión, `/api/sst/me`). Al procesar, lo que no es de la sesión actual se borra sin enviarse. Al
  **entrar** otra persona se borra lo ajeno. Al **salir** se borra la cola (con confirmación si hay pendientes).
- Desde la cola el aviso es uno solo ("Se envió: …", del shell); el panel solo actualiza su estado.

## Fase 4 · Video sin conexión
- `useEnLinea` (`core/pwa/useEnLinea.ts`, `useSyncExternalStore` sobre `online`/`offline`).
- `useCursoVideo` pausa el video al perder la red y `CursoVideo` tapa el escenario con **"Necesitas señal para ver
  este video"** (y deshabilita Reproducir). El reproductor **no se desmonta**: conserva la posición, y los
  latidos pendientes los reintenta `useVideoProgress` como siempre; al volver la señal se sigue donde iba.
- El video nunca se guarda: Stream es de otro origen (el service worker no lo toca) y, por si un video quedara
  algún día en `/images` o `/docs`, `estrategiaDe` manda a la red todo `.mp4`, `.webm`, `.mov`, `.m3u8`, `.ts`
  y `.m4s` (prueba en `test/pwa-rutas.test.ts`). Nada cambia en las reglas anti-adelanto ni en el servidor.
- Los latidos de progreso **no** van a la cola: el servidor rechaza un `delta` mayor que el tiempo real
  transcurrido, así que reenviarlos tarde no sumaría nada (y la regla anti-trampa se mantiene).

## Fase 5 · Pruebas

### Unitarias (vitest, en `pnpm test`)
- `frontend/test/serviceWorker.test.ts`: corre el `/sw.js` compilado contra un navegador de mentira (`swFalso.ts`):
  despliegue con versión nueva y HTML viejo guardado, red lenta, 5xx, 403 y documento sin hash corregido.
- `frontend/test/cola.test.ts`: encolar sin dueño, sin duplicar por `ref` y conservando la clave de
  idempotencia; envío, 409 de "ya estaba" contra rechazo real, orden; **reintentos** (sin red corta la vuelta y
  cuenta el intento, espera creciente con tope, no antes de tiempo salvo "Enviar ahora", misma clave en cada
  intento, 503 = red, 401 conserva sin contar); 500 y 429 (se aplazan sin perderse) y lo rechazado; **dueño y cierre de sesión** (lo ajeno nunca se envía, al entrar
  otra persona se borra, al salir no queda nada); guardas de lo leído de IndexedDB y el reducer del indicador.
- `frontend/test/pwa-rutas.test.ts` (9): lista de permitidos del service worker (panel, login, POST, video).
- `vitest.config.ts` ahora tiene los alias `@core`, `@modules` y `@app/modules.config` del tsconfig.

### E2E (Playwright, `frontend/tests/e2e/pwa.spec.ts`) — escritas, **no se corrieron**
- Sin API (build + preview): manifiesto e íconos; sin red una página no guardada muestra "Sin conexión"; el
  panel nunca queda en caché.
- Con API (`PUBLIC_PWA_DEV=true pnpm dev` y `PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker pwa`;
  solo escritorio, en serie, reinician al trabajador 123456789): la actividad se ve sin red y aparece en
  `/offline`, y al salir se borra la caché; "Marcar como firmado" sin red queda como "1 pendiente de enviar" y se
  envía solo al volver la red; el video sin red muestra "Necesitas señal para ver este video".

## Resumen: qué funciona sin conexión y qué no

### Funciona sin señal
- **Abrir la app instalada** (`/sst`): lleva a la última actividad que se abrió con red.
- **Ver** las actividades del recorrido ya abiertas antes con red (panel lateral, avance, formatos de descarga,
  textos), el certificado y los PDFs de formatos enviados y soportes subidos que ya se abrieron.
- **Formatos digitales:** diligenciar, firmar y enviar; queda "pendiente de enviar" y sale solo con la señal.
- **Identificación de peligros:** completar y enviar (a la cola).
- **Evaluación:** responder y enviar **si el intento se abrió con red** (las preguntas las elige el servidor);
  la calificación llega al volver la señal.
- **"Marcar como firmado / leído"** y **subir soportes** del contratista (con su clave de idempotencia).
- Indicador "N pendientes de enviar", envío automático al volver la red y "Enviar ahora".
- Páginas públicas (`/`, capacitaciones, reportes, privacidad) y la página "Sin conexión" con lo guardado.

### No funciona sin señal (por diseño)
- **Ver videos** ("Necesitas señal para ver este video"): no se guardan ni se pueden adelantar; los latidos
  de progreso no se encolan (el servidor no aceptaría tiempo que no pasó).
- **Abrir una evaluación** por primera vez, ver la calificación antes de que llegue, la **vista previa en PDF**
  de un formato (la arma el servidor) y "No poseo este documento" (ver pendientes-pwa.md).
- **Ingresar** (login) y **salir** del servidor: sin red "Salir" borra lo del celular, pero la sesión del
  servidor sigue viva hasta que venza (la cookie es httpOnly).
- Actividades que nunca se abrieron con red, formatos Word/Excel en los visores externos, la verificación
  pública de certificados y todo el **panel** del responsable SST (nunca se guarda).
- Con señal muy débil `navigator.onLine` puede decir que hay red: los envíos igual caen a la cola si fallan por
  red, pero el aviso "Sin conexión" puede no aparecer.

### Sin verificar en navegador
En esta sesión no se pudo abrir un navegador (Chromium no arranca en el WSL y Docker no estaba disponible): el
service worker, la cola en IndexedDB y los avisos se verificaron con tipos, lint, build, pruebas unitarias y
curl contra `pnpm dev`. Falta correr `pwa.spec.ts` y una prueba manual en un celular real (instalar, modo avión).
