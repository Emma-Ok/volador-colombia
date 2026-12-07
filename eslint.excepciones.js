// Lista TEMPORAL de excepciones a las políticas de código (eslint.config.js). Cada archivo tiene como tope su
// valor al crear la lista (líneas sin vacías ni comentarios, complejidad, profundidad): puede bajar, no subir.
// Al partir un archivo, baja su tope o quítalo de la lista. Objetivo: vaciarla (fase 6).
export const EXCEPCIONES = {
  'backend/src/aplicacion/admin.ts': { 'max-lines': 536, 'max-lines-per-function': 397, 'complexity': 18 },
  'backend/src/aplicacion/adminContratistas.ts': { 'max-lines': 517, 'max-lines-per-function': 394, 'complexity': 17 },
  'backend/src/aplicacion/contenido.ts': { 'max-lines': 451, 'max-lines-per-function': 343 },
  'backend/src/aplicacion/contenidoProgramas.ts': { 'max-lines-per-function': 316, 'complexity': 23 },
  'frontend/src/modules/admin/components/AdminLogin.tsx': { 'max-lines-per-function': 142 },
  'frontend/src/modules/admin/components/ContratistaRevision.tsx': { 'max-lines-per-function': 174, 'complexity': 26, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/EvaluacionEditor.tsx': { 'max-lines': 534, 'max-lines-per-function': 416, 'complexity': 59, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/ListaAcciones.tsx': { 'max-lines-per-function': 132 },
  'frontend/src/modules/admin/components/PreguntaForm.tsx': { 'max-lines-per-function': 286, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/ProgramaEditor.tsx': { 'max-lines': 721, 'max-lines-per-function': 302, 'complexity': 44, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/TrabajadorAcciones.tsx': { 'max-lines-per-function': 138 },
  'frontend/src/modules/admin/components/TrabajadorForm.tsx': { 'max-lines-per-function': 169, 'complexity': 18 },
  'frontend/src/modules/admin/components/VideosPanel.tsx': { 'max-lines-per-function': 237 },
  'frontend/src/modules/admin/data/admin.data.ts': { 'max-lines': 686 },
  'frontend/src/modules/admin/domain/types.ts': { 'max-lines': 643 },
  'frontend/src/modules/sst/components/ReportCard.tsx': { 'max-lines-per-function': 113 },
  'frontend/src/modules/sst/components/TrainingCard.tsx': { 'max-lines-per-function': 106, 'complexity': 15, 'no-nested-ternary': 'off' },
  'frontend/src/modules/sst/components/capacitacion/LoginForm.tsx': { 'max-lines-per-function': 116, 'no-nested-ternary': 'off' },
  'frontend/src/modules/sst/components/capacitacion/PeligrosWizard.tsx': { 'max-lines': 456, 'max-lines-per-function': 175, 'complexity': 26, 'no-nested-ternary': 'off' },
  'frontend/src/modules/sst/components/programa/FirmaCanvas.tsx': { 'max-lines-per-function': 155 },
  'frontend/src/modules/sst/components/programa/ModuloPanel.tsx': { 'max-lines-per-function': 181, 'complexity': 19, 'no-nested-ternary': 'off' },
  'frontend/src/modules/sst/domain/types.ts': { 'max-lines': 573 },
  'frontend/src/modules/sst/services/useVideoProgress.ts': { 'max-lines-per-function': 184, 'complexity': 15 },
};
