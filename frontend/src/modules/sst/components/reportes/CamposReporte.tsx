import type { ReactNode } from 'react';
import type { FormularioReporte } from '@volador/shared';
import { LIMITES_REPORTE, TIPOS_REPORTE } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { choiceChecked, choiceIdle, fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';
import { formatTemplate } from '@modules/sst/services/progress';
import type { CampoReporte, CamposReporte as Campos, ErroresReporte } from '@modules/sst/services/reporteReducer';

export interface CamposReporteProps {
  readonly campos: Campos;
  readonly errores: ErroresReporte;
  readonly formulario: FormularioReporte;
  readonly texts: ReporteNuevoTexts['form'];
  readonly cambiar: (campo: CampoReporte, valor: string) => void;
}

const idDe = (campo: CampoReporte) => `reporte-${campo}`;

/** Atributos comunes de un control: foco al primer error (`data-campo`), estado inválido y descripciones. */
function controlDe(campo: CampoReporte, error: string | undefined, conAyuda = true) {
  const descripciones = [conAyuda && `${idDe(campo)}-ayuda`, error && `${idDe(campo)}-error`].filter(Boolean);
  return {
    id: idDe(campo),
    'data-campo': campo,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': descripciones.length > 0 ? descripciones.join(' ') : undefined,
  };
}

function ErrorDeCampo({ campo, error }: { readonly campo: CampoReporte; readonly error: string | undefined }) {
  if (!error) return null;
  return (
    <p id={`${idDe(campo)}-error`} className={fieldError}>
      {error}
    </p>
  );
}

interface CampoProps {
  readonly campo: CampoReporte;
  readonly label: string;
  readonly hint?: string | undefined;
  readonly error: string | undefined;
  readonly children: ReactNode;
}

/** Etiqueta arriba, ayuda entre la etiqueta y el control, y el error debajo. */
function Campo({ campo, label, hint, error, children }: CampoProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={idDe(campo)} className={fieldLabel}>
        {label}
      </label>
      {hint && (
        <p id={`${idDe(campo)}-ayuda`} className={fieldHint}>
          {hint}
        </p>
      )}
      {children}
      <ErrorDeCampo campo={campo} error={error} />
    </div>
  );
}

/** Los cinco campos del reporte: tipo, categoría, lugar, sede y descripción. */
export function CamposReporte({ campos, errores, formulario, texts, cambiar }: CamposReporteProps) {
  return (
    <>
      <TipoReporteCampo valor={campos.tipo} error={errores.tipo} texts={texts.tipo} cambiar={cambiar} />
      <CategoriaCampo valor={campos.categoriaId} error={errores.categoriaId} formulario={formulario} texts={texts} cambiar={cambiar} />
      <Campo campo="lugar" label={texts.lugar.label} hint={texts.lugar.hint} error={errores.lugar}>
        <input
          {...controlDe('lugar', errores.lugar)}
          value={campos.lugar}
          maxLength={LIMITES_REPORTE.lugar}
          autoComplete="off"
          enterKeyHint="next"
          required
          onChange={(e) => cambiar('lugar', e.target.value)}
          className={cn(fieldControl, 'h-11')}
        />
      </Campo>
      <Campo campo="sede" label={texts.sede.label} hint={formulario.sede ? texts.sede.hint : undefined} error={errores.sede}>
        <input
          {...controlDe('sede', errores.sede, formulario.sede !== null)}
          value={campos.sede}
          maxLength={LIMITES_REPORTE.sede}
          autoComplete="off"
          enterKeyHint="next"
          onChange={(e) => cambiar('sede', e.target.value)}
          className={cn(fieldControl, 'h-11')}
        />
      </Campo>
      <Campo campo="descripcion" label={texts.descripcion.label} hint={texts.descripcion.hint} error={errores.descripcion}>
        <textarea
          {...controlDe('descripcion', errores.descripcion)}
          value={campos.descripcion}
          rows={5}
          maxLength={LIMITES_REPORTE.descripcion}
          required
          onChange={(e) => cambiar('descripcion', e.target.value)}
          className={cn(fieldControl, 'py-2')}
        />
        <p className="text-right font-mono text-xs text-ink-subtle tabular-nums">
          {formatTemplate(texts.contador, { n: campos.descripcion.length, max: LIMITES_REPORTE.descripcion })}
        </p>
      </Campo>
    </>
  );
}

interface TipoProps {
  readonly valor: Campos['tipo'];
  readonly error: string | undefined;
  readonly texts: ReporteNuevoTexts['form']['tipo'];
  readonly cambiar: CamposReporteProps['cambiar'];
}

/** Acto o condición, cada uno con su explicación: es lo que más se confunde. */
function TipoReporteCampo({ valor, error, texts, cambiar }: TipoProps) {
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${idDe('tipo')}-error` : undefined}>
      <legend className={cn(fieldLabel, 'mb-2')}>{texts.legend}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {TIPOS_REPORTE.map((tipo, i) => (
          <label
            key={tipo}
            className={cn(
              'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border bg-surface px-3 py-2.5',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
              valor === tipo ? choiceChecked : choiceIdle,
              error && 'border-danger',
            )}
          >
            <input
              type="radio"
              name="reporte-tipo"
              value={tipo}
              checked={valor === tipo}
              required
              data-campo={i === 0 ? 'tipo' : undefined}
              onChange={() => cambiar('tipo', tipo)}
              className="mt-0.5 size-5 shrink-0 accent-zinc-900"
            />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-body font-medium text-ink">{texts.opciones[tipo].titulo}</span>
              <span className={fieldHint}>{texts.opciones[tipo].ayuda}</span>
            </span>
          </label>
        ))}
      </div>
      <ErrorDeCampo campo="tipo" error={error} />
    </fieldset>
  );
}

interface CategoriaProps {
  readonly valor: string;
  readonly error: string | undefined;
  readonly formulario: FormularioReporte;
  readonly texts: ReporteNuevoTexts['form'];
  readonly cambiar: CamposReporteProps['cambiar'];
}

/** Categorías activas (las administra el panel); la descripción de la elegida se muestra debajo. */
function CategoriaCampo({ valor, error, formulario, texts, cambiar }: CategoriaProps) {
  const descripcion = formulario.categorias.find((c) => c.id === valor)?.descripcion;
  return (
    <Campo campo="categoriaId" label={texts.categoria.label} error={error}>
      <select
        {...controlDe('categoriaId', error, Boolean(descripcion))}
        value={valor}
        required
        onChange={(e) => cambiar('categoriaId', e.target.value)}
        className={cn(fieldControl, 'h-11')}
      >
        <option value="">{texts.categoria.elegir}</option>
        {formulario.categorias.map((c) => (
          <option key={c.id} value={c.id}>
            {c.nombre}
          </option>
        ))}
      </select>
      {descripcion && (
        <p id={`${idDe('categoriaId')}-ayuda`} className={fieldHint}>
          {descripcion}
        </p>
      )}
    </Campo>
  );
}
