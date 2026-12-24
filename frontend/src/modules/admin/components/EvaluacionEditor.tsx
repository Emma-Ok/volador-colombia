import { useId } from 'react';
import type { EvaluacionContenido } from '@volador/shared';
import { ProveedorTooltips } from '@core/ui/molecules/ProveedorTooltips';
import { useEvaluacionEditor, type TextsEvaluacionEditor } from '@modules/admin/services/useEvaluacionEditor';
import { DialogosEvaluacion } from '@modules/admin/components/evaluacion/EvaluacionDialogos';
import { ConfigForm, EncabezadoEvaluacion, ListaPreguntas } from '@modules/admin/components/evaluacion/EvaluacionPiezas';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface EvaluacionEditorProps {
  readonly inicial: EvaluacionContenido;
  readonly volverHref: string;
  readonly texts: TextsEvaluacionEditor;
  readonly networkError: string;
}

/**
 * Editor de la evaluación de un curso (isla). El rol `sst` edita el borrador (reglas, preguntas, orden, claves),
 * revisa la vista previa sin claves y publica tras ver el resumen de cambios; el rol `consulta` solo ve.
 * Cada acción devuelve el detalle actualizado del servidor (fuente de verdad).
 */
function EvaluacionEditorIsla({ inicial, volverHref, texts: t, networkError }: EvaluacionEditorProps) {
  const id = useId();
  const editor = useEvaluacionEditor(inicial, t, networkError);
  const { config, version } = editor;

  return (
    <ProveedorTooltips>
      <div className="flex flex-col gap-6">
        <EncabezadoEvaluacion editor={editor} t={t} volverHref={volverHref} />
        {config && <ConfigForm id={id} editor={editor} t={t} config={config} />}
        {version && <ListaPreguntas id={id} editor={editor} t={t} preguntas={version.preguntas} />}
      </div>
      <DialogosEvaluacion editor={editor} t={t} />
    </ProveedorTooltips>
  );
}

export const EvaluacionEditor = conLimiteDeError(EvaluacionEditorIsla, 'EvaluacionEditor');
