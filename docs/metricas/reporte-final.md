# Reporte final: fases 1–6 (rama `refactor/arquitectura`)

Generado al cerrar la fase 6. Las cifras de líneas son `wc -l` (líneas físicas, comentarios incluidos) de los
`.ts/.tsx` versionados en `backend/src`, `frontend/src` y `shared/src`:

- **Antes:** `docs/metricas/lineas-antes.txt`, tomado al empezar la fase 4 (`fc74095`, ya con las fases 1–3).
- **Después:** `docs/metricas/lineas-despues.txt`.

## Resumen

| | Antes | Después |
|---|---|---|
| Pruebas (vitest, backend) | 267 | **291** |
| Archivos `.ts/.tsx` en `src/` | 183 | 241 |
| Líneas totales | 32472 | 35568 |
| Archivo más grande | 2653 (`supabaseRepositories.ts`) | 1913 (`database.types.ts`, generado) |
| Archivos > 600 líneas | 9 | 6 |
| Archivos > 400 líneas | 21 | 13 |
| Entradas en `eslint.excepciones.js` | 57 (fase 3) | **39** |

Las líneas totales suben (+3096) por la separación en capas: imports, interfaces de los
puertos, firmas de los subcomponentes y JSDoc. Lo que se buscaba era bajar el tamaño de cada unidad, no el total.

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
| `frontend/src/modules/sst/domain/types.ts` | 795 | 795 |
| `frontend/src/modules/admin/components/ProgramaEditor.tsx` | 757 | 757 |
| `frontend/src/modules/sst/components/programa/FormatoDigital.tsx` | 749 | 67 |
| `frontend/src/modules/admin/domain/types.ts` | 703 | 703 |
| `frontend/src/modules/admin/data/admin.data.ts` | 692 | 692 |
| `backend/src/services/adminContratistasService.ts` | 661 | — |
| `backend/src/services/contenidoService.ts` | 600 | — |
| `frontend/src/modules/sst/components/programa/ProgramaShell.tsx` | 588 | 193 |
| `frontend/src/modules/admin/components/EvaluacionEditor.tsx` | 563 | 563 |
| `frontend/src/modules/sst/components/capacitacion/EvaluacionWizard.tsx` | 562 | 186 |
| `shared/src/reglas.ts` | 535 | 569 |
| `backend/src/services/formatosService.ts` | 532 | — |
| `backend/src/services/programaService.ts` | 531 | — |
| `backend/src/services/contenidoProgramasService.ts` | 506 | — |
| `frontend/src/modules/sst/components/capacitacion/PeligrosWizard.tsx` | 502 | 502 |
| `frontend/src/modules/sst/components/programa/DocumentoPanel.tsx` | 464 | 54 |
| `backend/src/services/evaluacionService.ts` | 460 | — |
| `frontend/src/modules/admin/components/ContratistaRevision.tsx` | 419 | 419 |
| `frontend/src/modules/admin/components/PreguntaForm.tsx` | 381 | 381 |
| `frontend/src/modules/admin/components/VideosPanel.tsx` | 373 | 373 |
| `backend/src/services/formatoPdf.ts` | 371 | — |
| `shared/src/formatosReglas.ts` | 357 | 357 |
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

## Los 15 archivos más grandes hoy

| Archivo | Líneas |
|---|---|
| `backend/src/adaptadores/supabase/database.types.ts` | 1913 |
| `frontend/src/modules/sst/domain/types.ts` | 795 |
| `frontend/src/modules/admin/components/ProgramaEditor.tsx` | 757 |
| `frontend/src/modules/admin/domain/types.ts` | 703 |
| `frontend/src/modules/admin/data/admin.data.ts` | 692 |
| `backend/src/aplicacion/admin.ts` | 610 |
| `backend/src/aplicacion/adminContratistas.ts` | 576 |
| `shared/src/reglas.ts` | 569 |
| `frontend/src/modules/admin/components/EvaluacionEditor.tsx` | 563 |
| `backend/src/aplicacion/contenido.ts` | 514 |
| `frontend/src/modules/sst/components/capacitacion/PeligrosWizard.tsx` | 502 |
| `frontend/src/modules/admin/components/ContratistaRevision.tsx` | 419 |
| `backend/src/aplicacion/contenidoProgramas.ts` | 408 |
| `frontend/src/modules/admin/components/PreguntaForm.tsx` | 381 |
| `frontend/src/modules/admin/components/VideosPanel.tsx` | 373 |

## Pruebas

- 267 al empezar.
- 273 tras la fase 2 (trigger solo-borrador, carrera de edición y límites).
- 285 tras la fase 4 (`arquitectura.test.ts` y `dominio.test.ts`).
- 289 tras la fase 5 (reglas compartidas: respuesta completa y `pasoActual`).
- 291 tras la fase 6 (`resumirPrograma` de módulos y documentos).

El número nunca bajó.

## Excepciones de ESLint que quedan (39)

- `backend/src/adaptadores/supabase/acceso.ts`: { 'max-lines-per-function': 111 }
- `backend/src/adaptadores/supabase/contenido.ts`: { 'max-lines-per-function': 206 }
- `backend/src/adaptadores/supabase/contratistas.ts`: { 'max-lines-per-function': 143 }
- `backend/src/adaptadores/supabase/evaluacion.ts`: { 'max-lines-per-function': 169 }
- `backend/src/adaptadores/supabase/formatos.ts`: { 'max-lines-per-function': 135, 'no-nested-ternary': 'off' }
- `backend/src/adaptadores/supabase/programa.ts`: { 'max-lines-per-function': 112, 'complexity': 16, 'no-nested-ternary': 'off' }
- `backend/src/aplicacion/admin.ts`: { 'max-lines': 536, 'max-lines-per-function': 397, 'complexity': 18 }
- `backend/src/aplicacion/adminContratistas.ts`: { 'max-lines': 517, 'max-lines-per-function': 394, 'complexity': 17 }
- `backend/src/aplicacion/certificados.ts`: { 'max-lines-per-function': 145, 'complexity': 18 }
- `backend/src/aplicacion/contenido.ts`: { 'max-lines': 451, 'max-lines-per-function': 343 }
- `backend/src/aplicacion/contenidoProgramas.ts`: { 'max-lines-per-function': 316, 'complexity': 23 }
- `backend/src/aplicacion/contratistas.ts`: { 'max-lines-per-function': 121, 'complexity': 18 }
- `backend/src/aplicacion/evaluacion.ts`: { 'max-lines-per-function': 134 }
- `backend/src/aplicacion/formatos.ts`: { 'max-lines-per-function': 133 }
- `backend/src/aplicacion/index.ts`: { 'max-lines-per-function': 134 }
- `backend/src/aplicacion/programa.ts`: { 'max-lines-per-function': 145 }
- `backend/src/dominio/admin.ts`: { 'max-lines-per-function': 104, 'complexity': 40, 'no-nested-ternary': 'off' }
- `backend/src/dominio/formatos.ts`: { 'complexity': 32, 'no-nested-ternary': 'off' }
- `frontend/src/modules/admin/components/AdminLogin.tsx`: { 'max-lines-per-function': 142 }
- `frontend/src/modules/admin/components/ContratistaRevision.tsx`: { 'max-lines-per-function': 174, 'complexity': 26, 'no-nested-ternary': 'off' }
- `frontend/src/modules/admin/components/EvaluacionEditor.tsx`: { 'max-lines': 534, 'max-lines-per-function': 416, 'complexity': 59, 'no-nested-ternary': 'off' }
- `frontend/src/modules/admin/components/ListaAcciones.tsx`: { 'max-lines-per-function': 132 }
- `frontend/src/modules/admin/components/PreguntaForm.tsx`: { 'max-lines-per-function': 286, 'no-nested-ternary': 'off' }
- `frontend/src/modules/admin/components/ProgramaEditor.tsx`: { 'max-lines': 721, 'max-lines-per-function': 302, 'complexity': 44, 'no-nested-ternary': 'off' }
- `frontend/src/modules/admin/components/TrabajadorAcciones.tsx`: { 'max-lines-per-function': 138 }
- `frontend/src/modules/admin/components/TrabajadorForm.tsx`: { 'max-lines-per-function': 169, 'complexity': 18 }
- `frontend/src/modules/admin/components/VideosPanel.tsx`: { 'max-lines-per-function': 237 }
- `frontend/src/modules/admin/data/admin.data.ts`: { 'max-lines': 686 }
- `frontend/src/modules/admin/domain/types.ts`: { 'max-lines': 643 }
- `frontend/src/modules/sst/components/ReportCard.tsx`: { 'max-lines-per-function': 113 }
- `frontend/src/modules/sst/components/TrainingCard.tsx`: { 'max-lines-per-function': 106, 'complexity': 15, 'no-nested-ternary': 'off' }
- `frontend/src/modules/sst/components/capacitacion/LoginForm.tsx`: { 'max-lines-per-function': 116, 'no-nested-ternary': 'off' }
- `frontend/src/modules/sst/components/capacitacion/PeligrosWizard.tsx`: { 'max-lines': 456, 'max-lines-per-function': 175, 'complexity': 26, 'no-nested-ternary': 'off' }
- `frontend/src/modules/sst/components/programa/FirmaCanvas.tsx`: { 'max-lines-per-function': 155 }
- `frontend/src/modules/sst/components/programa/ModuloPanel.tsx`: { 'max-lines-per-function': 181, 'complexity': 19, 'no-nested-ternary': 'off' }
- `frontend/src/modules/sst/domain/types.ts`: { 'max-lines': 573 }
- `frontend/src/modules/sst/services/useVideoProgress.ts`: { 'max-lines-per-function': 184, 'complexity': 15 }
- `shared/src/contenidoReglas.ts`: { 'complexity': 26, 'no-nested-ternary': 'off' }
- `shared/src/formatosReglas.ts`: { 'complexity': 53, 'no-nested-ternary': 'off' }

## Lo que no se alcanzó

- **Vaciar la lista de excepciones.** Quedan 39 archivos. Los más grandes son las fábricas de casos de uso del
  backend (`aplicacion/admin.ts`, `adminContratistas.ts`, `contenido.ts`, `contenidoProgramas.ts`) y de los
  adaptadores. Cada una es una sola función que devuelve el objeto del servicio, y partirlas exige separar cada
  servicio en grupos de operaciones con su propio cableado. También quedan los editores del panel
  (`ProgramaEditor`, `EvaluacionEditor`, `PreguntaForm`, `VideosPanel`, `ContratistaRevision`), `PeligrosWizard` y
  los archivos de datos y tipos (`admin.data.ts`, `domain/types.ts`).
- **E2E `programa` contra dev.** Fallan "Recorrido completo (escritorio)" y la prueba de celular porque la spec espera el
  programa de 12 actividades con formatos de descarga, y el de dev tiene 6 con formatos digitales. Ya fallaban antes
  y no son del refactor. La spec necesita actualizarse a los datos actuales.
- **E2E de la biblioteca en dev.** Algunas pruebas fallan de forma intermitente porque la isla se hidrata más lento
  con el servidor de desarrollo. Contra el build de producción (`astro preview`) pasan 16 de 16.
- Pendientes de seguridad 6, 7, 9 y 11–13: `docs/pendientes-seguridad.md`.
- Punto 17 de la revisión móvil (offset de los toasts en iPhone): fuera del alcance pedido.
