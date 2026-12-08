import { useId, type ReactNode } from 'react';
import type { TrabajadorBasico } from '@volador/shared';
import { TIPOS_TRABAJADOR, type TipoTrabajador } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { DateSelects } from '@core/ui/molecules/DateSelects';
import { choiceIdle, fieldControl } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { useTrabajadorForm, type CampoTrabajador } from '@modules/admin/services/useTrabajadorForm';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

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

const inputClass = cn(fieldControl, 'h-11');

type Campo = CampoTrabajador;

/** Formulario de trabajador (isla): validación en el cliente para guiar; la definitiva la hace el backend. */
function TrabajadorFormIsla({ inicial, texts, tipos, networkError, cancelHref, onCancel, onSaved }: TrabajadorFormProps) {
  const id = useId();
  const form = useTrabajadorForm(inicial, texts, networkError, onSaved);
  const { invalidos, error, guardando } = form;

  const field = (campo: Campo | 'cargo', label: string, control: ReactNode, hint?: string, mensaje?: string) => (
    <CampoForm
      id={id}
      campo={campo}
      label={label}
      hint={hint}
      mensaje={mensaje}
      invalido={campo !== 'cargo' && invalidos.has(campo)}
      texts={texts}
    >
      {control}
    </CampoForm>
  );
  const aria = (campo: Campo, hint = false) => ariaDe(id, campo, invalidos.has(campo), hint);

  return (
    <form onSubmit={(e) => void form.enviar(e)} noValidate className="flex flex-col gap-4">
      {field(
        'cedula',
        texts.cedulaLabel,
        <input
          id={`${id}-cedula`}
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          value={form.cedula}
          onChange={(e) => form.setCedula(e.target.value)}
          className={cn(inputClass, 'font-mono tracking-wide')}
          {...aria('cedula', true)}
        />,
        texts.cedulaHint,
        texts.cedulaInvalida,
      )}
      {field(
        'nombre',
        texts.nombreLabel,
        <input
          id={`${id}-nombre`}
          autoComplete="off"
          maxLength={160}
          value={form.nombre}
          onChange={(e) => form.setNombre(e.target.value)}
          className={inputClass}
          {...aria('nombre')}
        />,
      )}
      {field(
        'cargo',
        texts.cargoLabel,
        <input
          id={`${id}-cargo`}
          autoComplete="off"
          maxLength={120}
          value={form.cargo}
          onChange={(e) => form.setCargo(e.target.value)}
          className={inputClass}
        />,
      )}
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
        <Button type="submit" icon="check" disabled={guardando} aria-disabled={guardando}>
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
        <p id={`${id}-fecha-error`} className="text-xs font-medium text-danger">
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
        <p id={`${id}-tipo-error`} className="text-xs font-medium text-danger">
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

interface CampoFormProps {
  readonly id: string;
  readonly campo: Campo | 'cargo';
  readonly label: string;
  readonly hint: string | undefined;
  readonly mensaje: string | undefined;
  readonly invalido: boolean;
  readonly texts: AdminContent['form'];
  readonly children: ReactNode;
}

/** Etiqueta, control, pista y error de un campo (el cargo es opcional y nunca se marca inválido). */
function CampoForm({ id, campo, label, hint, mensaje, invalido, texts, children }: CampoFormProps) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${campo}`} className="flex items-baseline justify-between gap-2 text-sm font-medium text-ink">
        {label}
        {campo === 'cargo' && <span className="text-xs font-normal text-ink-subtle">{texts.optional}</span>}
      </label>
      {children}
      {hint && (
        <p id={`${id}-${campo}-hint`} className="text-xs text-ink-subtle">
          {hint}
        </p>
      )}
      {invalido && (
        <p id={`${id}-${campo}-error`} className="text-xs font-medium text-danger">
          {mensaje ?? texts.requerido}
        </p>
      )}
    </div>
  );
}

/** Atributos ARIA de un campo obligatorio: inválido y descrito por su pista y su error. */
function ariaDe(id: string, campo: Campo, invalido: boolean, hint: boolean) {
  return {
    'aria-invalid': invalido || undefined,
    'aria-required': true,
    'aria-describedby': [hint ? `${id}-${campo}-hint` : '', invalido ? `${id}-${campo}-error` : ''].filter(Boolean).join(' ') || undefined,
  };
}

export const TrabajadorForm = conLimiteDeError(TrabajadorFormIsla, 'TrabajadorForm');
