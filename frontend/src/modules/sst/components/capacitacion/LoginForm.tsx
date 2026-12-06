import { useId, useState, type SubmitEvent } from 'react';
import { privacidad } from '@core/config/privacidad';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { DateSelects, isRealDate } from '@core/ui/molecules/DateSelects';
import { focusRing } from '@core/ui/tokens';
import type { CapacitacionLoginTexts } from '@modules/sst/domain/types';
import { login } from '@modules/sst/services/capacitacionApi';
import { formatTemplate } from '@modules/sst/services/progress';

export interface LoginFormProps {
  readonly texts: CapacitacionLoginTexts;
  /** Código que llegó por QR (`?empresa=`), ya normalizado. */
  readonly initialCodigo: string;
  /** A dónde ir después de ingresar (ruta interna ya validada). */
  readonly destination: string;
  /** Año más reciente de la lista (lo calcula el servidor: mismo HTML en SSR e hidratación). */
  readonly maxYear: number;
}

const inputClass = cn(
  // text-base (16px): el iPhone no hace zoom al enfocar.
  'h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 shadow-none',
  'placeholder:text-zinc-400 aria-invalid:border-red-600',
  focusRing,
);

/**
 * Ingreso del trabajador: cédula + fecha de expedición + código de empresa. Sin contraseña; la sesión es una
 * cookie httpOnly. La fecha se compara en el servidor; aquí solo se guía (completa y existente).
 */
export function LoginForm({ texts, initialCodigo, destination, maxYear }: LoginFormProps) {
  const id = useId();
  const [cedula, setCedula] = useState('');
  const [fecha, setFecha] = useState('');
  const [fechaError, setFechaError] = useState<string | null>(null);
  const [codigo, setCodigo] = useState(initialCodigo);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const fromQr = initialCodigo !== '' && codigo === initialCodigo;

  const onSubmit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    const problemaFecha = fecha === '' ? texts.fechaIncompleta : isRealDate(fecha) ? null : texts.fechaInvalida;
    setFechaError(problemaFecha);
    if (problemaFecha) return;
    setSubmitting(true);
    setError(null);
    const result = await login({ cedula, fechaExpedicion: fecha, codigoEmpresa: codigo });
    if (result.ok) {
      window.location.assign(destination);
      return;
    }
    setSubmitting(false);
    setError(result.status === 0 || result.message === '' ? texts.networkError : result.message);
  };

  const errorId = `${id}-error`;
  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-cedula`} className="text-sm font-medium text-zinc-900">
          {texts.cedulaLabel}
        </label>
        <input
          id={`${id}-cedula`}
          name="cedula"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="next"
          required
          value={cedula}
          onChange={(event) => {
            setCedula(event.target.value);
            setError(null);
          }}
          aria-describedby={`${id}-cedula-hint${error ? ` ${errorId}` : ''}`}
          aria-invalid={error ? true : undefined}
          className={cn(inputClass, 'font-mono tracking-wide')}
        />
        <p id={`${id}-cedula-hint`} className="text-xs text-zinc-500">
          {texts.cedulaHint}
        </p>
      </div>

      <div className="flex flex-col gap-1.5">
        <DateSelects
          legend={texts.fechaLabel}
          hint={texts.fechaHint}
          value={fecha}
          maxYear={maxYear}
          name="fechaExpedicion"
          onChange={(valor) => {
            setFecha(valor);
            setFechaError(null);
            setError(null);
          }}
          invalid={fechaError !== null || error !== null}
          errorId={fechaError ? `${id}-fecha-error` : errorId}
        />
        {fechaError && (
          <p id={`${id}-fecha-error`} className="text-xs font-medium text-red-700">
            {fechaError}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-codigo`} className="text-sm font-medium text-zinc-900">
          {texts.codigoLabel}
        </label>
        <input
          id={`${id}-codigo`}
          name="codigoEmpresa"
          autoComplete="off"
          autoCapitalize="characters"
          enterKeyHint="go"
          spellCheck={false}
          required
          value={codigo}
          onChange={(event) => {
            setCodigo(event.target.value.toUpperCase());
            setError(null);
          }}
          aria-describedby={`${id}-codigo-hint${error ? ` ${errorId}` : ''}`}
          aria-invalid={error ? true : undefined}
          className={cn(inputClass, 'font-mono tracking-wide uppercase')}
        />
        <p id={`${id}-codigo-hint`} className="text-xs text-zinc-500">
          {fromQr ? formatTemplate(texts.codigoFromQr, { codigo: initialCodigo }) : texts.codigoHint}
        </p>
      </div>

      <p id={errorId} role="alert" className={cn('min-h-5 text-sm text-red-700', !error && 'sr-only')}>
        {error}
      </p>

      <div>
        <Button type="submit" size="lg" icon="arrow-right" iconPosition="end" disabled={submitting} aria-disabled={submitting}>
          {submitting ? texts.submitting : texts.submit}
        </Button>
      </div>

      {/* Aviso de tratamiento de datos (Ley 1581 de 2012). */}
      <p className="text-xs leading-relaxed text-zinc-500" data-aviso-privacidad>
        {privacidad.avisoCorto.texto}{' '}
        <a href={privacidad.href} className={cn('font-medium text-zinc-700 underline underline-offset-2', focusRing)}>
          {privacidad.avisoCorto.enlace}
        </a>
      </p>
    </form>
  );
}
