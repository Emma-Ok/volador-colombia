import { useId, useState, type SubmitEvent, type ReactNode } from 'react';
import type { TrabajadorBasico } from '@volador/shared';
import { TIPOS_TRABAJADOR, type TipoTrabajador } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { DateSelects, isRealDate } from '@core/ui/molecules/DateSelects';
import { focusRing } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { normalizarCedula, trabajadorHref } from '@modules/admin/lib/admin';
import { crearTrabajador, editarTrabajador } from '@modules/admin/services/adminApi';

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

const inputClass = cn(
  'h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 shadow-none',
  'placeholder:text-zinc-400 aria-invalid:border-red-600',
  focusRing,
);

const CEDULA = /^\d{5,15}$/;

type Campo = 'cedula' | 'nombre' | 'tipo' | 'fecha';

/** `aaaa-mm-dd` de hoy (hora local): la fecha de expedición no puede ser futura. */
function hoyIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Formulario de trabajador (isla): validación en el cliente para guiar; la definitiva la hace el backend. */
export function TrabajadorForm({ inicial, texts, tipos, networkError, cancelHref, onCancel, onSaved }: TrabajadorFormProps) {
  const id = useId();
  const [cedula, setCedula] = useState(inicial?.cedula ?? '');
  const [nombre, setNombre] = useState(inicial?.nombre ?? '');
  const [cargo, setCargo] = useState(inicial?.cargo ?? '');
  const [tipo, setTipo] = useState<TipoTrabajador | ''>(inicial?.tipo ?? '');
  // Obligatoria: sin ella el trabajador no puede ingresar (segundo factor del login).
  const [fecha, setFecha] = useState(inicial?.fechaExpedicion ?? '');
  const [fechaMensaje, setFechaMensaje] = useState(texts.fechaIncompleta);
  const [invalidos, setInvalidos] = useState<ReadonlySet<Campo>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  const enviar = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cedulaLimpia = normalizarCedula(cedula);
    const malos = new Set<Campo>();
    if (!CEDULA.test(cedulaLimpia)) malos.add('cedula');
    if (nombre.trim() === '') malos.add('nombre');
    if (tipo === '') malos.add('tipo');
    if (fecha === '') {
      malos.add('fecha');
      setFechaMensaje(texts.fechaIncompleta);
    } else if (!isRealDate(fecha) || fecha > hoyIso()) {
      malos.add('fecha');
      setFechaMensaje(texts.fechaInvalida);
    }
    setInvalidos(malos);
    if (malos.size > 0 || tipo === '') return;

    setGuardando(true);
    setError(null);
    const datos = { cedula: cedulaLimpia, nombre: nombre.trim(), cargo: cargo.trim(), tipo, fechaExpedicion: fecha };
    const result = inicial ? await editarTrabajador(inicial.id, datos) : await crearTrabajador(datos);
    if (result.ok) {
      if (onSaved) {
        setGuardando(false);
        onSaved(result.data);
      } else {
        window.location.assign(trabajadorHref(result.data.id));
      }
      return;
    }
    setGuardando(false);
    if (result.status === 401) return window.location.reload();
    setError(result.status === 0 || !result.message ? networkError : result.message);
  };

  const field = (campo: Campo | 'cargo', label: string, control: ReactNode, hint?: string, mensaje?: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-${campo}`} className="flex items-baseline justify-between gap-2 text-sm font-medium text-zinc-900">
        {label}
        {campo === 'cargo' && <span className="text-xs font-normal text-zinc-500">{texts.optional}</span>}
      </label>
      {control}
      {hint && (
        <p id={`${id}-${campo}-hint`} className="text-xs text-zinc-500">
          {hint}
        </p>
      )}
      {campo !== 'cargo' && invalidos.has(campo) && (
        <p id={`${id}-${campo}-error`} className="text-xs font-medium text-red-700">
          {mensaje ?? texts.requerido}
        </p>
      )}
    </div>
  );

  const aria = (campo: Campo, hint = false) => ({
    'aria-invalid': invalidos.has(campo) || undefined,
    'aria-required': true,
    'aria-describedby': [hint ? `${id}-${campo}-hint` : '', invalidos.has(campo) ? `${id}-${campo}-error` : ''].filter(Boolean).join(' ') || undefined,
  });

  return (
    <form onSubmit={(e) => void enviar(e)} noValidate className="flex flex-col gap-4">
      {field(
        'cedula',
        texts.cedulaLabel,
        <input
          id={`${id}-cedula`}
          inputMode="numeric"
          autoComplete="off"
          maxLength={20}
          value={cedula}
          onChange={(e) => setCedula(e.target.value)}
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
          value={nombre}
          onChange={(e) => setNombre(e.target.value)}
          className={inputClass}
          {...aria('nombre')}
        />,
      )}
      {field(
        'cargo',
        texts.cargoLabel,
        <input id={`${id}-cargo`} autoComplete="off" maxLength={120} value={cargo} onChange={(e) => setCargo(e.target.value)} className={inputClass} />,
      )}
      <div className="flex flex-col gap-1.5">
        <DateSelects
          legend={texts.fechaLabel}
          hint={texts.fechaHint}
          value={fecha}
          maxYear={new Date().getFullYear()}
          onChange={(valor) => {
            setFecha(valor);
            if (invalidos.has('fecha')) setInvalidos(new Set([...invalidos].filter((c) => c !== 'fecha')));
          }}
          invalid={invalidos.has('fecha')}
          errorId={`${id}-fecha-error`}
        />
        {invalidos.has('fecha') && (
          <p id={`${id}-fecha-error`} className="text-xs font-medium text-red-700">
            {fechaMensaje}
          </p>
        )}
      </div>
      <fieldset className="flex flex-col gap-1.5" aria-describedby={invalidos.has('tipo') ? `${id}-tipo-error` : undefined}>
        <legend className="mb-1.5 text-sm font-medium text-zinc-900">{texts.tipoLabel}</legend>
        <div className="grid grid-cols-2 gap-2">
          {TIPOS_TRABAJADOR.map((t) => (
            <label
              key={t}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-center rounded-lg border bg-white px-3 text-sm font-medium text-zinc-800',
                'has-[:checked]:border-zinc-900 has-[:checked]:bg-zinc-50',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900/20 has-[:focus-visible]:ring-offset-2',
                invalidos.has('tipo') ? 'border-red-300' : 'border-zinc-200',
              )}
            >
              <input type="radio" name={`${id}-tipo`} value={t} checked={tipo === t} onChange={() => setTipo(t)} className="sr-only" />
              {tipos[t]}
            </label>
          ))}
        </div>
        {invalidos.has('tipo') && (
          <p id={`${id}-tipo-error`} className="text-xs font-medium text-red-700">
            {texts.requerido}
          </p>
        )}
      </fieldset>
      <p role="alert" className={cn('text-sm text-red-700', !error && 'sr-only')}>
        {error}
      </p>
      <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-4">
        <Button type="submit" icon="check" disabled={guardando} aria-disabled={guardando}>
          {guardando ? texts.guardando : texts.guardar}
        </Button>
        {cancelHref ? (
          <Button href={cancelHref} variant="ghost">
            {texts.cancelar}
          </Button>
        ) : (
          onCancel && (
            <Button type="button" variant="ghost" onClick={onCancel} disabled={guardando}>
              {texts.cancelar}
            </Button>
          )
        )}
      </div>
    </form>
  );
}
