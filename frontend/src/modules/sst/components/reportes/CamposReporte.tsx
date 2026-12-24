import type { FormularioReporte } from '@volador/shared';
import { LIMITES_REPORTE, TIPOS_REPORTE } from '@volador/shared/reportes-reglas';
import { cn } from '@core/lib/cn';
import { fieldError, fieldLabel } from '@core/ui/tokens';
import type { ReporteNuevoTexts } from '@modules/sst/data/reporteNuevo.data';
import { formatTemplate } from '@modules/sst/services/progress';
import type { CampoReporte, CamposReporte as Campos, ErroresReporte } from '@modules/sst/services/reporteReducer';
import { Campo } from '@core/ui/molecules/Campo';
import { Opcion } from '@core/ui/molecules/Opcion';

export interface CamposReporteProps {
  readonly campos: Campos;
  readonly errores: ErroresReporte;
  readonly formulario: FormularioReporte;
  readonly texts: ReporteNuevoTexts['form'];
  readonly cambiar: (campo: CampoReporte, valor: string) => void;
}

const idDe = (campo: CampoReporte) => `reporte-${campo}`;

function ErrorDeCampo({ campo, error }: { readonly campo: CampoReporte; readonly error: string | undefined }) {
  if (!error) return null;
  return (
    <p id={`${idDe(campo)}-error`} className={fieldError}>
      {error}
    </p>
  );
}

/** Los cinco campos del reporte: tipo, categoría, lugar, sede y descripción. */
export function CamposReporte({ campos, errores, formulario, texts, cambiar }: CamposReporteProps) {
  return (
    <>
      <TipoReporteCampo valor={campos.tipo} error={errores.tipo} texts={texts.tipo} cambiar={cambiar} />
      <CategoriaCampo valor={campos.categoriaId} error={errores.categoriaId} formulario={formulario} texts={texts} cambiar={cambiar} />
      <Campo id={idDe('lugar')} etiqueta={texts.lugar.label} ayuda={texts.lugar.hint} error={errores.lugar}>
        {(control) => (
          <input
            {...control}
            data-campo="lugar"
            value={campos.lugar}
            maxLength={LIMITES_REPORTE.lugar}
            autoComplete="off"
            enterKeyHint="next"
            required
            onChange={(e) => cambiar('lugar', e.target.value)}
          />
        )}
      </Campo>
      <Campo id={idDe('sede')} etiqueta={texts.sede.label} ayuda={formulario.sede ? texts.sede.hint : undefined} error={errores.sede}>
        {(control) => (
          <input
            {...control}
            data-campo="sede"
            value={campos.sede}
            maxLength={LIMITES_REPORTE.sede}
            autoComplete="off"
            enterKeyHint="next"
            onChange={(e) => cambiar('sede', e.target.value)}
          />
        )}
      </Campo>
      <Campo id={idDe('descripcion')} etiqueta={texts.descripcion.label} ayuda={texts.descripcion.hint} error={errores.descripcion}>
        {(control) => (
          <>
            <textarea
              {...control}
              data-campo="descripcion"
              value={campos.descripcion}
              rows={5}
              maxLength={LIMITES_REPORTE.descripcion}
              required
              onChange={(e) => cambiar('descripcion', e.target.value)}
              className={cn(control.className, 'py-2')}
            />
            <p className="text-right font-mono text-xs text-ink-subtle tabular-nums">
              {formatTemplate(texts.contador, { n: campos.descripcion.length, max: LIMITES_REPORTE.descripcion })}
            </p>
          </>
        )}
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
          <Opcion
            key={tipo}
            tipo="radio"
            name="reporte-tipo"
            value={tipo}
            checked={valor === tipo}
            required
            data-campo={i === 0 ? 'tipo' : undefined}
            onChange={() => cambiar('tipo', tipo)}
            ayuda={texts.opciones[tipo].ayuda}
            className={cn('text-body', error && 'border-danger')}
          >
            {texts.opciones[tipo].titulo}
          </Opcion>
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
    <Campo id={idDe('categoriaId')} etiqueta={texts.categoria.label} ayuda={descripcion ?? undefined} ayudaAbajo error={error}>
      {(control) => (
        <select {...control} data-campo="categoriaId" value={valor} required onChange={(e) => cambiar('categoriaId', e.target.value)}>
          <option value="">{texts.categoria.elegir}</option>
          {formulario.categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      )}
    </Campo>
  );
}
