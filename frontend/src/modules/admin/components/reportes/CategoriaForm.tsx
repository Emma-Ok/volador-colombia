import { useId, useState } from 'react';
import type { CategoriaReporte } from '@volador/shared';
import { LIMITES_REPORTE } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';

export interface DatosCategoria {
  readonly nombre: string;
  readonly descripcion: string | null;
}

export interface CategoriaFormProps {
  /** `null`: categoría nueva. */
  readonly inicial: CategoriaReporte | null;
  readonly ocupado: boolean;
  readonly texts: AdminReportesTexts['config']['categorias'];
  readonly onGuardar: (datos: DatosCategoria) => void;
  readonly onCancelar: () => void;
}

/** Nombre y ayuda de una categoría, nueva o existente. */
export function CategoriaForm({ inicial, ocupado, texts, onGuardar, onCancelar }: CategoriaFormProps) {
  const id = useId();
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [descripcion, setDescripcion] = useState(inicial?.descripcion ?? '');
  const [error, setError] = useState<string | null>(null);

  const guardar = () => {
    if (!nombre.trim()) return setError(texts.nombreFalta);
    onGuardar({ nombre: nombre.trim(), descripcion: descripcion.trim() || null });
  };

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        guardar();
      }}
      className="flex flex-col gap-4"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-nombre`} className={fieldLabel}>
          {texts.nombre}
        </label>
        <input
          id={`${id}-nombre`}
          value={nombre}
          maxLength={LIMITES_REPORTE.categoriaNombre}
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(e) => {
            setNombre(e.target.value);
            setError(null);
          }}
          className={cn(fieldControl, 'h-11')}
        />
        {error && (
          <p id={`${id}-error`} className={fieldError}>
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-ayuda`} className={fieldLabel}>
          {texts.descripcion}
        </label>
        <p id={`${id}-ayuda-texto`} className={fieldHint}>
          {texts.descripcionHint}
        </p>
        <input
          id={`${id}-ayuda`}
          value={descripcion}
          maxLength={LIMITES_REPORTE.categoriaDescripcion}
          aria-describedby={`${id}-ayuda-texto`}
          onChange={(e) => setDescripcion(e.target.value)}
          className={cn(fieldControl, 'h-11')}
        />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" cargando={ocupado}>
          {inicial ? texts.guardar : texts.crear}
        </Button>
        <Button variant="ghost" size="sm" disabled={ocupado} onClick={onCancelar}>
          {texts.cancelar}
        </Button>
      </div>
    </form>
  );
}
