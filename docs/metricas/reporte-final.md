# Reporte final: fases 1–6 (rama `refactor/arquitectura`)

Generado al cerrar la fase 6. Las cifras de líneas son `wc -l` (líneas físicas, comentarios incluidos) de los
`.ts/.tsx` versionados en `backend/src`, `frontend/src` y `shared/src`:

- **Antes:** `docs/metricas/lineas-antes.txt`, tomado al empezar la fase 4 (`fc74095`, ya con las fases 1–3).
- **Después:** `docs/metricas/lineas-despues.txt`.

## Resumen

| | Antes | Después |
|---|---|---|
| Pruebas (vitest, backend) | 267 | **295** |
| Archivos `.ts/.tsx` en `src/` | 183 | 273 |
| Líneas totales | 32472 | 37430 |
| Archivo más grande | 2653 (`supabaseRepositories.ts`) | 1913 (`database.types.ts`, generado); escrito a mano: 569 (`shared/src/reglas.ts`) |
| Archivos > 600 líneas | 9 | 1 (el generado) |
| Archivos > 400 líneas | 21 | 4 |
| Excepciones de ESLint | 57 archivos (fase 3) | **0**: se eliminó `eslint.excepciones.js` |

Las cifras de esta tabla son líneas físicas (`wc -l`). ESLint cuenta sin las vacías ni los comentarios: con esa
cuenta ningún archivo escrito a mano pasa de 400 líneas, ninguna función de 80, ninguna complejidad de 12, ninguna
profundidad de 4 y no queda ningún ternario anidado.

Las líneas totales suben (+4958) por la separación en capas y en piezas: imports, interfaces de los
puertos, props de los subcomponentes y JSDoc. Lo que se buscaba era bajar el tamaño de cada unidad, no el total.

## Archivos de 300 líneas o más al empezar

"—" = el archivo ya no existe porque se partió:

- `repositories/supabaseRepositories.ts` → `adaptadores/supabase/<dominio>.ts`;
- `repositories/types.ts` → `puertos/<dominio>.ts`;
- `services/*Service.ts` → `aplicacion/<dominio>.ts` + `dominio/<dominio>.ts`.

| Archivo | Antes | Después |
|---|---|---|
| `backend/src/repositories/supabaseRepositories.ts` | 2653 | — |
| `backend/src/services/adminService.ts` | 1027 | — |
| `backend/src/repositories/types.ts` | 1012 | — |
| `frontend/src/modules/sst/domain/types.ts` | 795 | 345 |
| `frontend/src/modules/admin/components/ProgramaEditor.tsx` | 757 | 35 |
| `frontend/src/modules/sst/components/programa/FormatoDigital.tsx` | 749 | 67 |
| `frontend/src/modules/admin/domain/types.ts` | 703 | 322 |
| `frontend/src/modules/admin/data/admin.data.ts` | 692 | 278 |
| `backend/src/services/adminContratistasService.ts` | 661 | — |
| `backend/src/services/contenidoService.ts` | 600 | — |
| `frontend/src/modules/sst/components/programa/ProgramaShell.tsx` | 588 | 193 |
| `frontend/src/modules/admin/components/EvaluacionEditor.tsx` | 563 | 35 |
| `frontend/src/modules/sst/components/capacitacion/EvaluacionWizard.tsx` | 562 | 186 |
| `shared/src/reglas.ts` | 535 | 569 |
| `backend/src/services/formatosService.ts` | 532 | — |
| `backend/src/services/programaService.ts` | 531 | — |
| `backend/src/services/contenidoProgramasService.ts` | 506 | — |
| `frontend/src/modules/sst/components/capacitacion/PeligrosWizard.tsx` | 502 | 343 |
| `frontend/src/modules/sst/components/programa/DocumentoPanel.tsx` | 464 | 54 |
| `backend/src/services/evaluacionService.ts` | 460 | — |
| `frontend/src/modules/admin/components/ContratistaRevision.tsx` | 419 | 287 |
| `frontend/src/modules/admin/components/PreguntaForm.tsx` | 381 | 315 |
| `frontend/src/modules/admin/components/VideosPanel.tsx` | 373 | 375 |
| `backend/src/services/formatoPdf.ts` | 371 | — |
| `shared/src/formatosReglas.ts` | 357 | 371 |
| `shared/src/admin.ts` | 355 | 355 |
| `backend/src/services/contratistasService.ts` | 334 | — |
| `shared/src/contenido.ts` | 322 | 322 |

### Los cinco componentes de la fase 5

| Componente | Antes | Después (archivo raíz) | Dónde quedó la lógica |
|---|---|---|---|
| `ProgramaShell.tsx` | 588 | 193 | `lib/programaVista.ts`, `services/useProgramaEnVivo.ts`, `programa/shell/*` |
| `FormatoDigital.tsx` | 749 | 67 | `lib/formatoReducer.ts`, `services/useDiligenciarFormato.ts`, `programa/formato/*` |
| `DocumentoPanel.tsx` | 464 | 54 | `services/useSubidaDocumento.ts`, `programa/documento/*` |
| `EvaluacionWizard.tsx` | 562 | 186 | `lib/evaluacionReducer.ts`, `capacitacion/evaluacion/*` |
| `CursoVideo.tsx` | 211 | 233 | `services/useCursoVideo.ts`; el archivo crece (subcomponentes con JSDoc) pero sale de las excepciones (función 166 → < 80, complejidad 30 → ≤ 12) |

### Componentes partidos en la fase 6

| Componente | Antes | Después (archivo raíz) | Dónde quedó la lógica |
|---|---|---|---|
| `ProgramaEditor.tsx` | 757 | 35 | `services/useProgramaEditor.ts`, `services/useActividadForm.ts`, `admin/components/programa/*` |
| `EvaluacionEditor.tsx` | 563 | 35 | `services/useEvaluacionEditor.ts`, `admin/components/evaluacion/*` |
| `PeligrosWizard.tsx` | 502 | 343 | `capacitacion/peligros/PeligrosPiezas.tsx` (la lógica ya estaba en `usePeligros`) |
| `ContratistaRevision.tsx` | 419 | 287 | `CertificadoIngreso.tsx` (tarjeta del certificado de ingreso) |
| `PreguntaForm.tsx` | 381 | 315 | `services/usePreguntaForm.ts` |
| `VideosPanel.tsx` | 373 | 375 | `services/useVideosPanel.ts`; el archivo queda igual de largo (subcomponentes) pero sus funciones cumplen |
| `useVideoProgress.ts` | 276 | 319 | Hooks pequeños en el mismo archivo: `useHeartbeat`, `useEnviosAutomaticos`, `useGuardasDeSalto`, `useEstadoReproduccion` |
| `admin/domain/types.ts`, `sst/domain/types.ts` | 703, 795 | 322, 345 | `domain/types/*.ts` (re-exportados) |
| `admin/data/admin.data.ts` | 692 | 278 | `admin.contenido.data.ts`, `admin.contratistas.data.ts` |

## Los 15 archivos más grandes hoy

| Archivo | Líneas |
|---|---|
| `backend/src/adaptadores/supabase/database.types.ts` | 1913 |
| `shared/src/reglas.ts` | 569 |
| `backend/src/aplicacion/contenidoProgramas.ts` | 446 |
| `backend/src/aplicacion/adminContratistas.ts` | 421 |
| `backend/src/aplicacion/contenido.ts` | 389 |
| `backend/src/aplicacion/admin.ts` | 385 |
| `backend/src/dominio/admin.ts` | 382 |
| `frontend/src/modules/admin/components/VideosPanel.tsx` | 375 |
| `shared/src/formatosReglas.ts` | 371 |
| `backend/src/aplicacion/formatoPdf.ts` | 368 |
| `shared/src/admin.ts` | 355 |
| `frontend/src/modules/sst/domain/types.ts` | 345 |
| `frontend/src/modules/sst/components/capacitacion/PeligrosWizard.tsx` | 343 |
| `frontend/src/modules/sst/components/programa/formato/Campo.tsx` | 335 |
| `backend/src/adaptadores/supabase/evaluacion.ts` | 330 |

## Pruebas

- 267 al empezar.
- 273 tras la fase 2 (trigger solo-borrador, carrera de edición y límites).
- 285 tras la fase 4 (`arquitectura.test.ts` y `dominio.test.ts`).
- 289 tras la fase 5 (reglas compartidas: respuesta completa y `pasoActual`).
- 291 en la fase 6 (`resumirPrograma` de módulos y documentos).
- 295 al cerrar la fase 6 (`validarCampo` y `calcularCampos` de los formatos, al partir `dominio/formatos.ts`).

El número nunca bajó.

## Excepciones de ESLint

Ninguna. La lista temporal (57 archivos al crearla en la fase 3) se vació en la fase 6 y se eliminaron
`eslint.excepciones.js` y su mecanismo en `eslint.config.js` (`ESLINT_SIN_EXCEPCIONES` ya no existe): las políticas
aplican igual a todo `src/` de los tres workspaces. Orden en que salieron: adaptadores y casos de uso del backend
(por grupos de operaciones con un contexto compartido), reglas puras del dominio y de `shared/`, tipos y datos del
frontend, y al final los componentes (lógica a hooks `services/use*.ts`, subcomponentes por pieza).

## Lo que no se alcanzó

- **E2E del panel admin.** Los componentes del panel que se partieron en la fase 6 (`ProgramaEditor`,
  `EvaluacionEditor`, `PreguntaForm`, `ContratistaRevision`, `VideosPanel`, `TrabajadorForm`, `TrabajadorAcciones`,
  `ListaAcciones`, `AdminLogin`) se verificaron con tipos, ESLint y build, no en el navegador: la prueba necesita
  una sesión de admin en la BD de dev y el modo automático no permitió crearla con `execute_sql`. Los del trabajador
  sí se probaron con Playwright contra dev (reproductor: latido aceptado, salto bloqueado y velocidad ≤ 1×; módulo:
  stepper y pasos; firma; tarjetas, reportes y accesibilidad contra preview). `PeligrosWizard` solo con tipos, lint
  y build: en dev no se llega a ese paso sin aprobar la evaluación.
- **E2E `programa` contra dev.** Fallan "Recorrido completo (escritorio)" y la prueba de celular porque la spec espera el
  programa de 12 actividades con formatos de descarga, y el de dev tiene 6 con formatos digitales. Ya fallaban antes
  y no son del refactor. La spec necesita actualizarse a los datos actuales.
- **E2E de la biblioteca en dev.** Algunas pruebas fallan de forma intermitente porque la isla se hidrata más lento
  con el servidor de desarrollo. Contra el build de producción (`astro preview`) pasan 16 de 16.
- Pendientes de seguridad 6, 7, 9 y 11–13: `docs/pendientes-seguridad.md`.
- Punto 17 de la revisión móvil (offset de los toasts en iPhone): fuera del alcance pedido.
