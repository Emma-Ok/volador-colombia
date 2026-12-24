import { useId } from 'react';
import type { TrabajadorBasico } from '@volador/shared';
import { TIPOS_TRABAJADOR, type TipoTrabajador } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { DateSelects } from '@core/ui/molecules/DateSelects';
import { choiceIdle, fieldError } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { useTrabajadorForm, type CampoTrabajador } from '@modules/admin/services/useTrabajadorForm';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { Campo } from '@core/ui/molecules/Campo';

export interface TrabajadorFormProps {
  /** Sin `inicial`: crea y lleva al detalle. Con `inicial`: edita (PATCH) y llama a `onSaved`. */
  readonly inicial?: TrabajadorBasico;
  readonly texts: AdminContent['form'];
  readonly tipos: AdminContent['tipos'];
  readonly networkError: string;
  readonly cancelHref?: string;
  readonly onCancel?: () => void;
  readonly onSaved?: (trabajador: TrabajadorBasico) => void;
}

/** Formulario de trabajador (isla): validación en el cliente para guiar; la definitiva la hace el backend. */
function TrabajadorFormIsla({ inicial, texts, tipos, networkError, cancelHref, onCancel, onSaved }: TrabajadorFormProps) {
  const id = useId();
  const form = useTrabajadorForm(inicial, texts, networkError, onSaved);
  const { invalidos, error, guardando } = form;

  const errorDe = (campo: CampoTrabajador, mensaje: string = texts.requerido) => (invalidos.has(campo) ? mensaje : undefined);

  return (
    <form onSubmit={(e) => void form.enviar(e)} noValidate className="flex flex-col gap-4">
      <Campo etiqueta={texts.cedulaLabel} ayuda={texts.cedulaHint} error={errorDe('cedula', texts.cedulaInvalida)}>
        {(control) => (
          <input
            {...control}
            aria-required
            inputMode="numeric"
            autoComplete="off"
            maxLength={20}
            value={form.cedula}
            onChange={(e) => form.setCedula(e.target.value)}
            className={cn(control.className, 'font-mono tracking-wide')}
          />
        )}
      </Campo>
      <Campo etiqueta={texts.nombreLabel} error={errorDe('nombre')}>
        {(control) => (
          <input
            {...control}
            aria-required
            autoComplete="off"
            maxLength={160}
            value={form.nombre}
            onChange={(e) => form.setNombre(e.target.value)}
          />
        )}
      </Campo>
      <Campo etiqueta={texts.cargoLabel} opcional={texts.optional}>
        {(control) => (
          <input {...control} autoComplete="off" maxLength={120} value={form.cargo} onChange={(e) => form.setCargo(e.target.value)} />
        )}
      </Campo>
      <CampoFecha
        id={id}
        texts={texts}
        fecha={form.fecha}
        mensaje={form.fechaMensaje}
        invalido={invalidos.has('fecha')}
        onFecha={(valor) => {
          form.setFecha(valor);
          form.quitarInvalido('fecha');
        }}
      />
      <CampoTipo id={id} texts={texts} tipos={tipos} tipo={form.tipo} invalido={invalidos.has('tipo')} onTipo={form.setTipo} />
      <PieFormulario texts={texts} error={error} guardando={guardando} cancelHref={cancelHref} onCancel={onCancel} />
    </form>
  );
}

interface PieFormularioProps {
  readonly texts: TrabajadorFormProps['texts'];
  readonly error: string | null;
  readonly guardando: boolean;
  readonly cancelHref: TrabajadorFormProps['cancelHref'];
  readonly onCancel: TrabajadorFormProps['onCancel'];
}

/** Error del servidor (anunciado), Guardar y Cancelar. */
function PieFormulario({ texts, error, guardando, cancelHref, onCancel }: PieFormularioProps) {
  return (
    <>
      <p role="alert" className={cn('text-sm text-danger', !error && 'sr-only')}>
        {error}
      </p>
      <div className="flex flex-wrap items-center gap-2 border-t border-line-soft pt-4">
        <Button type="submit" icon="check" cargando={guardando}>
          {guardando ? texts.guardando : texts.guardar}
        </Button>
        <Cancelar texts={texts} cancelHref={cancelHref} onCancel={onCancel} guardando={guardando} />
      </div>
    </>
  );
}

interface CampoFechaProps {
  readonly id: string;
  readonly texts: TrabajadorFormProps['texts'];
  readonly fecha: string;
  readonly mensaje: string;
  readonly invalido: boolean;
  readonly onFecha: (valor: string) => void;
}

/** Fecha de expedición (día, mes y año) con su error. */
function CampoFecha({ id, texts, fecha, mensaje, invalido, onFecha }: CampoFechaProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <DateSelects
        legend={texts.fechaLabel}
        hint={texts.fechaHint}
        value={fecha}
        maxYear={new Date().getFullYear()}
        onChange={onFecha}
        invalid={invalido}
        errorId={`${id}-fecha-error`}
      />
      {invalido && (
        <p id={`${id}-fecha-error`} className={fieldError}>
          {mensaje}
        </p>
      )}
    </div>
  );
}

interface CampoTipoProps {
  readonly id: string;
  readonly texts: AdminContent['form'];
  readonly tipos: AdminContent['tipos'];
  readonly tipo: TipoTrabajador | '';
  readonly invalido: boolean;
  readonly onTipo: (tipo: TipoTrabajador) => void;
}

/** Tipo (Trabajador / Contratista) como opciones grandes. */
function CampoTipo({ id, texts, tipos, tipo, invalido, onTipo }: CampoTipoProps) {
  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={invalido ? `${id}-tipo-error` : undefined}>
      <legend className="mb-1.5 text-sm font-medium text-ink">{texts.tipoLabel}</legend>
      <div className="grid grid-cols-2 gap-2">
        {TIPOS_TRABAJADOR.map((t) => (
          <label
            key={t}
            className={cn(
              'flex min-h-11 cursor-pointer items-center justify-center rounded-lg border bg-surface px-3 text-sm font-medium text-zinc-800',
              'has-[:checked]:border-ink has-[:checked]:bg-surface-subtle has-[:checked]:ring-1 has-[:checked]:ring-ink',
              'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
              invalido ? 'border-danger' : choiceIdle,
            )}
          >
            <input type="radio" name={`${id}-tipo`} value={t} checked={tipo === t} onChange={() => onTipo(t)} className="sr-only" />
            {tipos[t]}
          </label>
        ))}
      </div>
      {invalido && (
        <p id={`${id}-tipo-error`} className={fieldError}>
          {texts.requerido}
        </p>
      )}
    </fieldset>
  );
}

/** Cancelar: un enlace (página) o un botón (diálogo); sin ninguno de los dos, nada. */
function Cancelar({
  texts,
  cancelHref,
  onCancel,
  guardando,
}: {
  readonly texts: AdminContent['form'];
  readonly cancelHref: string | undefined;
  readonly onCancel: (() => void) | undefined;
  readonly guardando: boolean;
}) {
  if (cancelHref) {
    return (
      <Button href={cancelHref} variant="ghost">
        {texts.cancelar}
      </Button>
    );
  }
  if (!onCancel) return null;
  return (
    <Button type="button" variant="ghost" onClick={onCancel} disabled={guardando}>
      {texts.cancelar}
    </Button>
  );
}

export const TrabajadorForm = conLimiteDeError(TrabajadorFormIsla, 'TrabajadorForm');
