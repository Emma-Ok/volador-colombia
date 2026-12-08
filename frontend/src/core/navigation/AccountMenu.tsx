import { useEffect, useState } from 'react';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import { obtener, pedir } from '@core/api/cliente';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { limpiarCacheUsuario } from '@core/pwa/cacheUsuario';
import { contarPendientesLocales, vaciarColaLocal } from '@core/pwa/cola/almacenIdb';

/**
 * Estado de la cuenta que responde `endpoint` (siempre 200): la persona con sesión en el portal y, si además
 * tiene sesión en el panel, su acceso. `null` en lo que no tenga sesión.
 */
interface AccountStatus {
  readonly trabajador: { readonly nombre: string } | null;
  readonly admin: { readonly nombre: string | null } | null;
}

/** Configuración que inyecta la capa de composición (`modules.config.ts`): el core no conoce rutas de módulos. */
export interface AccountMenuConfig {
  readonly endpoint: string;
  /** POST que cierra la sesión del portal. */
  readonly logoutEndpoint: string;
  /** A dónde ir después de salir. */
  readonly afterLogoutHref: string;
  /** Panel de quien administra (solo si tiene esa sesión). */
  readonly adminHref: string;
  readonly labels: {
    /** "Hola, {nombre}". */
    readonly greeting: string;
    readonly logout: string;
    readonly admin: string;
    /** Confirmación al salir con envíos sin conexión en espera (`{n}`: cuántos). */
    readonly logoutPendientes: string;
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isAccountStatus(value: unknown): value is AccountStatus {
  if (!isRecord(value)) return false;
  const { trabajador, admin } = value;
  return (trabajador === null || (isRecord(trabajador) && typeof trabajador['nombre'] === 'string')) && (admin === null || isRecord(admin));
}

const linkClass = cn(
  'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink',
  focusRing,
);

/**
 * Saludo del header: "Hola, {nombre} · Salir" con sesión de trabajador y "Panel SST" con sesión de admin. Se pide
 * en el navegador (las páginas de contenido son estáticas); sin sesión no muestra nada.
 */
function AccountMenuIsla({ config }: { readonly config: AccountMenuConfig }) {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    let vigente = true;
    void obtener(config.endpoint, isAccountStatus).then((r) => {
      if (vigente && r.ok) setStatus(r.data);
    });
    return () => {
      vigente = false;
    };
  }, [config.endpoint]);

  if (!status || (!status.trabajador && !status.admin)) return null;

  const logout = async () => {
    const pendientes = await contarPendientesLocales().catch(() => 0);
    if (pendientes > 0 && !window.confirm(config.labels.logoutPendientes.replace('{n}', String(pendientes)))) return;
    setLeaving(true);
    await pedir<void>(config.logoutEndpoint, { method: 'POST' }, null);
    // Lo guardado para usar sin conexión (copias y envíos en espera) es de esta persona: no queda en el celular.
    await Promise.all([limpiarCacheUsuario(), vaciarColaLocal().catch(() => undefined)]);
    window.location.assign(config.afterLogoutHref);
  };

  return (
    <div className="flex items-center gap-1" data-account-menu>
      {status.admin && (
        <a href={config.adminHref} className={linkClass} data-account-admin>
          <Icon name="shield" />
          <span className="hidden sm:inline">{config.labels.admin}</span>
          <span className="sr-only sm:hidden">{config.labels.admin}</span>
        </a>
      )}
      {status.trabajador && (
        <>
          <span className="hidden max-w-48 truncate text-sm text-ink-secondary md:inline" data-account-greeting>
            {config.labels.greeting.replace('{nombre}', status.trabajador.nombre)}
          </span>
          <span aria-hidden="true" className="hidden text-zinc-300 md:inline">
            ·
          </span>
          <button
            type="button"
            onClick={() => void logout()}
            disabled={leaving}
            className={cn(linkClass, 'cursor-pointer disabled:opacity-60')}
          >
            <Icon name="log-out" />
            <span className="hidden sm:inline">{config.labels.logout}</span>
            <span className="sr-only sm:hidden">{config.labels.logout}</span>
          </button>
        </>
      )}
    </div>
  );
}

export const AccountMenu = conLimiteDeError(AccountMenuIsla, 'AccountMenu');
