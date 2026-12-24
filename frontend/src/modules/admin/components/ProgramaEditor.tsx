import type { ProgramaContenido } from '@volador/shared';
import { ProveedorTooltips } from '@core/ui/molecules/ProveedorTooltips';
import { useProgramaEditor, type TextsProgramaEditor } from '@modules/admin/services/useProgramaEditor';
import { DialogosPrograma } from '@modules/admin/components/programa/ProgramaDialogos';
import { EncabezadoPrograma, SeccionPrograma } from '@modules/admin/components/programa/ProgramaPiezas';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface ProgramaEditorProps {
  readonly inicial: ProgramaContenido;
  readonly volverHref: string;
  readonly videosHref: string;
  /** Editor de la evaluación de cada curso. */
  readonly evaluacionHrefs: Readonly<Record<string, string>>;
  readonly texts: TextsProgramaEditor;
  readonly networkError: string;
}

/**
 * Editor del programa de una audiencia (isla). Sin borrador muestra la versión publicada; el rol `sst` crea el
 * borrador y ahí ordena (subir/bajar), edita, agrega o quita actividades y publica tras ver el resumen. Cada acción
 * devuelve el detalle actualizado del servidor (fuente de verdad). Rol `consulta`: solo ve.
 */
function ProgramaEditorIsla({ inicial, volverHref, videosHref, evaluacionHrefs, texts: t, networkError }: ProgramaEditorProps) {
  const editor = useProgramaEditor(inicial, t, networkError);
  return (
    <ProveedorTooltips>
      <div className="flex flex-col gap-6">
        <EncabezadoPrograma editor={editor} t={t} volverHref={volverHref} />
        {editor.version?.secciones.map((s) => (
          <SeccionPrograma key={s.id} editor={editor} t={t} s={s} />
        ))}
      </div>
      <DialogosPrograma editor={editor} t={t} videosHref={videosHref} evaluacionHrefs={evaluacionHrefs} />
    </ProveedorTooltips>
  );
}

export const ProgramaEditor = conLimiteDeError(ProgramaEditorIsla, 'ProgramaEditor');
