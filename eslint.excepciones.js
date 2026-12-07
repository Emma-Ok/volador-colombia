// Lista TEMPORAL de excepciones a las políticas de código (eslint.config.js). Cada archivo tiene como tope su
// valor al crear la lista (líneas sin vacías ni comentarios, complejidad, profundidad): puede bajar, no subir.
// Al partir un archivo, baja su tope o quítalo de la lista. Objetivo: vaciarla (fase 6).
export const EXCEPCIONES = {
  'frontend/src/modules/admin/components/ContratistaRevision.tsx': { 'max-lines-per-function': 174, 'complexity': 26, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/EvaluacionEditor.tsx': { 'max-lines': 534, 'max-lines-per-function': 416, 'complexity': 59, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/PreguntaForm.tsx': { 'max-lines-per-function': 286, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/ProgramaEditor.tsx': { 'max-lines': 721, 'max-lines-per-function': 302, 'complexity': 44, 'no-nested-ternary': 'off' },
  'frontend/src/modules/admin/components/TrabajadorForm.tsx': { 'max-lines-per-function': 169, 'complexity': 18 },
  'frontend/src/modules/admin/components/VideosPanel.tsx': { 'max-lines-per-function': 237 },
  'frontend/src/modules/sst/components/capacitacion/PeligrosWizard.tsx': { 'max-lines': 456, 'max-lines-per-function': 175, 'complexity': 26, 'no-nested-ternary': 'off' },
  'frontend/src/modules/sst/components/programa/FirmaCanvas.tsx': { 'max-lines-per-function': 155 },
  'frontend/src/modules/sst/components/programa/ModuloPanel.tsx': { 'max-lines-per-function': 181, 'complexity': 19, 'no-nested-ternary': 'off' },
  'frontend/src/modules/sst/services/useVideoProgress.ts': { 'max-lines-per-function': 184, 'complexity': 15 },
};
