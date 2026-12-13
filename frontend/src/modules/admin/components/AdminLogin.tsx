import { useId, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { fieldControl } from '@core/ui/tokens';
import type { AdminContent } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import { useAdminLogin } from '@modules/admin/services/useAdminLogin';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface AdminLoginProps {
  /** Ruta del panel a la que volver (ya saneada en el servidor). */
  readonly next: string;
  readonly texts: AdminContent['login'];
  readonly networkError: string;
}

const inputClass = cn(fieldControl, 'h-11');

/**
 * Ingreso del admin (isla): correo → Supabase Auth envía un enlace (y un código si la plantilla lo trae). El enlace
 * se canjea en `/admin/auth/confirmar`; el código, aquí. Los dos crean la misma cookie `sst_admin`.
 */
function AdminLoginIsla({ next, texts, networkError }: AdminLoginProps) {
  const id = useId();
  const login = useAdminLogin(next, texts, networkError);
  const { paso, error } = login;
  const errorId = `${id}-error`;
  const errorEl = (
    <p id={errorId} role="alert" className={cn('min-h-5 text-sm text-danger', !error && 'sr-only')}>
      {error}
    </p>
  );

  if (paso === 'email') return <PasoEmail id={id} login={login} texts={texts} errorEl={errorEl} />;
  return <PasoCodigo id={id} login={login} texts={texts} errorEl={errorEl} />;
}

interface PasoProps {
  readonly id: string;
  readonly login: ReturnType<typeof useAdminLogin>;
  readonly texts: AdminContent['login'];
  readonly errorEl: ReactNode;
}

/** Paso 1: el correo del responsable (se le envía el enlace y el código). */
function PasoEmail({ id, login, texts, errorEl }: PasoProps) {
  const errorId = `${id}-error`;
  return (
    <form onSubmit={(e) => void login.pedir(e)} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-email`} className="text-sm font-medium text-ink">
          {texts.emailLabel}
        </label>
        <input
          ref={login.emailRef}
          id={`${id}-email`}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          value={login.email}
          onChange={(e) => {
            login.setEmail(e.target.value);
            login.setError(null);
          }}
          aria-invalid={login.error ? true : undefined}
          aria-describedby={`${id}-email-hint ${errorId}`}
          className={inputClass}
        />
        <p id={`${id}-email-hint`} className="text-xs text-ink-subtle">
          {texts.emailHint}
        </p>
      </div>
      {errorEl}
      <div>
        <Button type="submit" icon="mail" disabled={login.enviando} aria-disabled={login.enviando}>
          {login.enviando ? texts.requesting : texts.requestCode}
        </Button>
      </div>
    </form>
  );
}

/** Paso 2: el código del correo; permite cambiar el correo o reenviar. */
function PasoCodigo({ id, login, texts, errorEl }: PasoProps) {
  const errorId = `${id}-error`;
  return (
    <form onSubmit={(e) => void login.verificar(e)} noValidate className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-semibold text-ink">{texts.codeTitle}</h2>
        <p className="text-sm text-pretty text-zinc-700">{texts.codeSent}</p>
        <p className="text-xs text-pretty text-ink-subtle">{formatTemplate(texts.codeSentNote, { email: login.email })}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-codigo`} className="text-sm font-medium text-ink">
          {texts.codeLabel}
        </label>
        <input
          ref={login.codigoRef}
          id={`${id}-codigo`}
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={12}
          required
          value={login.codigo}
          onChange={(e) => {
            login.setCodigo(e.target.value.replaceAll(/[^\d\s]/g, ''));
            login.setError(null);
          }}
          aria-invalid={login.error ? true : undefined}
          aria-describedby={`${id}-codigo-hint ${id}-sesion ${errorId}`}
          className={cn(inputClass, 'max-w-56 font-mono text-lg tracking-[0.3em]')}
        />
        <p id={`${id}-codigo-hint`} className="text-xs text-ink-subtle">
          {texts.codeHint}
        </p>
        <p id={`${id}-sesion`} className="text-xs text-pretty text-ink-secondary">
          {texts.sessionNotice}
        </p>
      </div>
      {errorEl}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" icon="arrow-right" iconPosition="end" disabled={login.enviando} aria-disabled={login.enviando}>
          {login.enviando ? texts.verifying : texts.verify}
        </Button>
        <Button type="button" variant="ghost" onClick={login.cambiarCorreo} disabled={login.enviando}>
          {texts.changeEmail}
        </Button>
        <Button type="button" variant="ghost" icon="refresh" onClick={() => void login.pedir()} disabled={login.enviando}>
          {texts.resend}
        </Button>
      </div>
    </form>
  );
}

export const AdminLogin = conLimiteDeError(AdminLoginIsla, 'AdminLogin');
