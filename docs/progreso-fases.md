# Progreso por fases (trabajo autónomo)

Rama de las fases 1–2: `feat/gestor-contenido`. Fases 3–6: `refactor/arquitectura` (se crea desde la anterior).
Sin push ni deploy. Base de pruebas: **267** (backend, vitest) al empezar; nunca puede bajar.

## Estado

- **Fase actual:** terminadas las 6 (sin push ni deploy)

| Fase | Estado | Commits |
|---|---|---|
| 1 · Celular | hecha | `a47485a` (Alta 1–4), `5cc6ed6` (Media 5–9, migración 0022), `4f590a6` (Baja 10–16), `b239eaa` (encabezado en drawer) |
| 2 · Seguridad del gestor | hecha | `f2a3f1a` (Media 1 + Baja 5, migraciones 0023/0024), `4cd3b8d` (Media 2 + Bajas 3, 4, 8) |
| 3 · Políticas de código | hecha | `4efe79f` (ESLint + 57 excepciones con tope); skills y CLAUDE.md: locales (ver notas) |
| 4 · Backend hexagonal | hecha | `064dc8b` estructura, `ef9e509` acceso, `e48d7be` cursos/progreso, `11b744b` evaluación, `68496d3` certificados, `61e4033` peligros, `50a5b71` programa, `2f83d16` contenido, `a97751e` formatos, `3c7f10c` contratistas, `6d1a91c` admin + correo, `ad87d7a` pruebas |
| 5 · Frontend | hecha | `547443c` CursoVideo, `568141f` regla de respuesta a shared, `395a3b7` EvaluacionWizard, `8b89815` DocumentoPanel, `3d13761` FormatoDigital, `0c79558` hoyBogota único, `c45e5a4` ProgramaShell, `5ebaeac` pasoActual a shared |
| 6 · Cierre | hecha | Backend: `9b85e16` 61 → 51, `ca09a69` 51 → 39, `847bdf3` 39 → 35, `ec76b71` 35 → 29 (adaptadores), `54b4e00` 29 → 23, `afcae7e` 23 → 21, `1c63434` 21 → 19. Frontend: `637e6b9` 19 → 10, `5d5cb04` 10 → 9, `ad6d6d8` 9 → 7, `d7c30be` 7 → 6, `fe7c0ab` 6 → 5, `3950d12` 5 → 4, `9657d81` 4 → 3, `858c52e` 3 → 2, `d49da50` 2 → 1, `61a98c2` 1 → 0 (lista eliminada), `153c79e` hints. ADR `96ef015`; reporte final al cerrar |

## Pendientes y notas

- Fase 1: verificado a 360 px contra dev (trabajador y contratista): `scrollWidth` = 360 y la barra "Continuar"
  dentro de la pantalla; e2e `layout` (sin scroll horizontal) en verde en móvil y escritorio.

- La e2e `programa` (móvil) está desactualizada: en dev la primera actividad es un formato digital y la prueba
  busca "Marcar como firmado". No es de estos cambios.
- Punto 17 de la revisión móvil (offset de los toasts en iPhone) quedó fuera del alcance pedido.

- Fase 2: 0023 (trigger solo-borrador en preguntas/opciones + funciones atómicas con `for update`) y 0024
  (`contenido_crear_pregunta`) aplicadas en dev; advisors sin hallazgos nuevos. Los seeds usan
  `set volador.carga_inicial = 'on'`. Pruebas: 267 → 273. Pendientes 6, 7, 9, 11–13 en `docs/pendientes-seguridad.md`.

- Fase 3: `.claude/` y los `CLAUDE.md` están en `.gitignore`: las skills `arquitectura-backend` y
  `calidad-frontend`, la sección "Políticas de código" del CLAUDE.md raíz y el arreglo verificar ↔ verificacion
  (corrige solo errores triviales de tipos o lint; lo demás lo propone) quedan en disco, fuera de los commits.
- ESLint: 192 archivos de `src/` (.ts/.tsx; los .astro no). Al empezar: 57 con excepción (62 ternarios anidados,
  56 complejidad, 54 funciones largas, 17 archivos > 400 líneas, 7 > 600, 1 profundidad).
- El contenedor `volador-dev` tiene node_modules en volúmenes propios: si hace falta ESLint dentro, `pnpm install`
  en el contenedor (no lo necesita para `pnpm dev`).

- Fase 4: cada dominio = puertos/<d>.ts + adaptadores/supabase/<d>.ts (sale de adaptadores/supabase/index.ts) +
  services/<d>Service.ts → aplicacion/<d>.ts + reglas puras → dominio/<d>.ts. Hecho para los 10 dominios; `services/`,
  `repositories/`, `routes/`, `middleware/` y `db/` ya no existen. Pruebas 273 → 285 (arquitectura.test.ts verifica
  las dependencias entre capas; dominio.test.ts, reglas puras). Las rutas ya solo validaban y delegaban. Los topes de ESLint se recalculan con `ESLINT_SIN_EXCEPCIONES=1` (bajan o
  siguen al código movido).

- Fase 5: los cinco componentes salieron de la lista de excepciones (lógica en hooks `services/use*.ts`,
  reducers puros en `lib/*Reducer.ts`, subcomponentes en `programa/{documento,formato,shell}/` y
  `capacitacion/evaluacion/`). Reglas duplicadas a `@volador/shared/reglas` con pruebas: respuesta completa
  (`seleccionCompleta`, `gruposCompletos`, `textoAbiertoCompleto`) y `pasoActual`. Pruebas 285 → 289.
  E2E `programa` contra dev: 5 pasan; fallan "Recorrido completo (escritorio)" (espera 12 actividades y el programa
  de dev tiene 6) y la de celular (busca "Marcar como firmado"): ambas por los datos de dev, no por el refactor.
  Humo temporal (no commiteado) contra dev en celular y escritorio, 4/4: pasos del formato digital, errores,
  borrador restaurado, dock oculto a medias, drawer, sin scroll horizontal, atajo →, certificado bloqueado y módulo.

- Fase 6: ADR en `docs/decisiones/ADR-arquitectura-hexagonal.md`, solo en disco: `docs/decisiones/` está en
  `.gitignore` (decisión 0001) y el ADR salió del índice con `git rm --cached`. Reporte en `docs/metricas/reporte-final.md` con las líneas de antes y
  después (`lineas-antes.txt` / `lineas-despues.txt`). E2E en dev: la biblioteca falla de forma intermitente por la
  hidratación lenta; contra preview pasa 16/16. Lista de excepciones de ESLint: 57 → 0; `eslint.excepciones.js` y
  `ESLINT_SIN_EXCEPCIONES` se eliminaron. Pruebas 291 → 295 (`validarCampo` y `calcularCampos`).
  Verificación: los componentes del trabajador con Playwright contra dev (reproductor, módulo, firma) y contra
  preview (tarjetas, reportes, a11y); los del panel admin solo con tipos, lint y build porque el modo automático no
  permitió crear una sesión de admin en la BD de dev (`execute_sql`). Si se permite, conviene un humo del panel:
  editor de programa y de evaluación, formulario de pregunta, revisión de contratista, videos y trabajadores.

## Manejo de errores (7 fases, pedido del 2026-12-07)

Pruebas al empezar: 295. Sin push.

- [x] 1. `AppError` + subclases en `dominio/errores.ts`; `app.onError` → `{ codigo, mensaje }` + log con `requestId`.
  Los 12 `try/catch` del backend recuperan algo (valor por defecto, error traducido o envío que no debe tumbar la
  petición): no había ninguno que solo relanzara o solo registrara. Pruebas: 301.
- [x] 2. `Result<T,E>` (`dominio/resultado.ts`) en validación y duplicados: validadores del dominio (CSV,
  datos y firma del formato, datos de la subida) y casos de uso (crear/editar/importar trabajadores, subir
  documento, vista previa y envío de formato, videos, agregar actividad, peligros). Las rutas responden con
  `responderResultado`. Permisos, inexistentes e infraestructura se siguen lanzando. Pruebas: 305.
- [x] 3. zod: `EnvSchema` + `leerEnv` (una vez por objeto de bindings; `ErrorConfiguracion` nombra las variables,
  nunca los valores) y en `http/validacion.ts` los ayudantes `idDe`, `parametro`, `codigoCertificado`,
  `bandera`, `leerQuery` y `tokenEnlace` (requisito, acción, `?vista`, `?descargar`, `?t=` y tipo de subida
  pasan por zod; se quitaron las copias por archivo). Pruebas: 313.
- [x] 4. Logger JSON (`lib/log.ts`): una línea por evento con `nivel`, `evento`, `requestId` (contextStorage
  de Hono) y campos simples; `sinDatosPersonales` enmascara correos, cédulas/teléfonos, tokens y queries
  (conserva UUID). Los 54 `console.*` del backend pasan al logger. El SSR del frontend no se tocó. Pruebas: 317.
- [x] 5. Frontend: cliente API único, ErrorBoundary por isla, catálogo de mensajes.
  - `frontend/src/core/api/cliente.ts`: `pedir` / `obtener` nunca lanzan; `ApiResult<T>` = datos validados o
    `{status, codigo, mensaje}` (`status 0` sin respuesta; códigos propios `sin_red`, `tiempo_agotado`, `cancelado`,
    `respuesta_invalida`). Corte a los 20 s (vista previa del PDF: 30 s). Reintento solo de GET/HEAD (2, a 400 ms y
    1,2 s) ante sin red, tiempo agotado o 502/503/504; un POST no se repite solo. `capacitacionApi`, `adminApi`,
    `AccountMenu` y el QR de `AdminActions` lo usan; las subidas con XHR (avance) usan su `interpretar`.
  - `core/api/mensajes.ts`: `mensajeDeError(error, {respaldo, porCodigo})` reemplaza el
    `status === 0 || !message ? respaldo : message` repetido en 16 archivos (mismos textos).
  - `core/ui/LimiteDeError.tsx`: límite de error de React y `conLimiteDeError`; las 15 islas exportan la versión
    envuelta con el mismo nombre (las páginas `.astro` no cambian).
  - Pruebas: vitest en el frontend (`frontend/test/cliente.test.ts`, 11); `pnpm test` corre los dos workspaces.
- [x] 6. Husky + lint-staged + commitlint.
  - `"prepare": "husky"` (sin `.git`, como en Docker, solo avisa). `.husky/pre-commit` → `lint-staged.config.js`:
    prettier y ESLint en los archivos staged de `src/`, prettier en `test/` y en los `.js`/`.mjs` de la raíz y
    `scripts/`, `tsc --noEmit` de cada workspace tocado (shared → también backend y frontend) y `astro check` si hay
    `.astro`. Si algo falla, lint-staged devuelve el estado original y el commit no se hace.
  - `.husky/commit-msg` → `commitlint.config.js` (config-conventional; encabezado y cuerpo ≤ 100). Sin `subject-case`:
    los asuntos empiezan a veces con un nombre de componente. Los 60 commits anteriores ya tenían la forma
    `tipo(alcance): asunto`; varios tienen cuerpo a 120 (no se reescriben).
  - El ESLint del proyecto solo aplica los límites de la política; `any` lo cuida tsc estricto y la revisión.
- [x] 7. Skill `manejo-errores` (local) y mención en CLAUDE.md.
  - `.claude/skills/manejo-errores/SKILL.md` y `CLAUDE.md` están en `.gitignore` (copia local): formato en el cable,
    lanzar vs. `Result`, `onError` único, try/catch solo si recupera, zod en env y entrada, logger sin datos
    personales, cliente API, `mensajeDeError`, `conLimiteDeError`, hooks y pruebas. En `CLAUDE.md`: la mención en
    "Políticas de código", `dominio/errores.ts` y `resultado.ts` en la estructura y `pnpm test` con los dos workspaces.
- Pruebas: 295 → 328 (backend 317, frontend 11).
