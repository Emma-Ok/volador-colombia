import { useEffect, useId, useRef, useState, type SubmitEvent } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { focusRing } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import { solicitarCodigo, verificarCodigo } from '@modules/admin/services/adminApi';

export interface AdminLoginProps {
  /** Ruta del panel a la que volver (ya saneada en el servidor). */
  readonly next: string;
  readonly texts: AdminContent['login'];
  readonly networkError: string;
}

const inputClass = cn(
  'h-11 w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 shadow-none',
  'placeholder:text-zinc-400 aria-invalid:border-red-600',
  focusRing,
);

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CODIGO = /^\d{6,10}$/;

/**
 * Ingreso del admin (isla): correo → Supabase Auth envía un enlace (y un código si la plantilla lo trae). El enlace
 * se canjea en `/admin/auth/confirmar`; el código, aquí. Los dos crean la misma cookie `sst_admin`.
 */
export function AdminLogin({ next, texts, networkError }: AdminLoginProps) {
  const id = useId();
  const [paso, setPaso] = useState<'email' | 'codigo'>('email');
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const codigoRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const primera = useRef(true);

  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    (paso === 'codigo' ? codigoRef : emailRef).current?.focus();
  }, [paso]);

  const mensaje = (status: number, message: string) => (status === 0 || !message ? networkError : message);

  const pedir = async (event?: SubmitEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const limpio = email.trim().toLowerCase();
    if (!EMAIL.test(limpio)) return setError(texts.invalidEmail);
    setEnviando(true);
    setError(null);
    const result = await solicitarCodigo(limpio);
    setEnviando(false);
    if (!result.ok) return setError(mensaje(result.status, result.message));
    setEmail(limpio);
    setCodigo('');
    setPaso('codigo');
  };

  const verificar = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const limpio = codigo.replace(/\s/g, '');
    if (!CODIGO.test(limpio)) return setError(texts.invalidCode);
    setEnviando(true);
    setError(null);
    const result = await verificarCodigo(email, limpio);
    if (result.ok) return window.location.assign(next);
    setEnviando(false);
    setError(mensaje(result.status, result.message));
  };

  const errorId = `${id}-error`;
  const errorEl = (
    <p id={errorId} role="alert" className={cn('min-h-5 text-sm text-red-700', !error && 'sr-only')}>
      {error}
    </p>
  );

  if (paso === 'email') {
    return (
      <form onSubmit={(e) => void pedir(e)} noValidate className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-email`} className="text-sm font-medium text-zinc-900">
            {texts.emailLabel}
          </label>
          <input
            ref={emailRef}
            id={`${id}-email`}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setError(null);
            }}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${id}-email-hint ${errorId}`}
            className={inputClass}
          />
          <p id={`${id}-email-hint`} className="text-xs text-zinc-500">
            {texts.emailHint}
          </p>
        </div>
        {errorEl}
        <div>
          <Button type="submit" icon="mail" disabled={enviando} aria-disabled={enviando}>
            {enviando ? texts.requesting : texts.requestCode}
          </Button>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => void verificar(e)} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-zinc-900">{texts.codeTitle}</h2>
        <p className="text-sm text-pretty text-zinc-700">{texts.codeSent}</p>
        <p className="text-xs text-pretty text-zinc-500">{formatTemplate(texts.codeSentNote, { email })}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-codigo`} className="text-sm font-medium text-zinc-900">
          {texts.codeLabel}
        </label>
        <input
          ref={codigoRef}
          id={`${id}-codigo`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={12}
          required
          value={codigo}
          onChange={(e) => {
            setCodigo(e.target.value.replace(/[^\d\s]/g, ''));
            setError(null);
          }}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-codigo-hint ${errorId}`}
          className={cn(inputClass, 'max-w-56 font-mono text-lg tracking-[0.3em]')}
        />
        <p id={`${id}-codigo-hint`} className="text-xs text-zinc-500">
          {texts.codeHint}
        </p>
      </div>
      {errorEl}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" icon="arrow-right" iconPosition="end" disabled={enviando} aria-disabled={enviando}>
          {enviando ? texts.verifying : texts.verify}
        </Button>
        <Button
          type="button"
          variant="ghost"
          onClick={() => {
            setPaso('email');
            setError(null);
          }}
          disabled={enviando}
        >
          {texts.changeEmail}
        </Button>
        <Button type="button" variant="ghost" icon="refresh" onClick={() => void pedir()} disabled={enviando}>
          {texts.resend}
        </Button>
      </div>
    </form>
  );
}
