import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import type { AccountStatus } from '@core/navigation/useCuenta';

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
    /** Texto visible del acceso al panel ("Panel SST"). */
    readonly admin: string;
    /** Nombre accesible del acceso al panel: debe contener el texto visible (WCAG 2.5.3). */
    readonly adminAria: string;
    /** Confirmación al salir con envíos sin conexión en espera (`{n}`: cuántos). */
    readonly logoutPendientes: string;
  };
}

const linkClass = cn(
  'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink',
  focusRing,
);

/** Acceso al panel: borde y texto `ink` (contraste alto) para que se distinga del saludo. */
const adminClass = cn(
  'inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line px-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle',
  focusRing,
);

/** ¿Se muestra el acceso al panel? Solo con sesión de admin validada por el backend; al trabajador, nunca. */
export const muestraPanel = (status: AccountStatus | null): boolean => Boolean(status?.admin);

interface ViewProps {
  readonly status: AccountStatus | null;
  readonly config: AccountMenuConfig;
  readonly leaving: boolean;
  readonly onLogout: () => void;
}

/** Saludo del header (presentación pura, sin pedidos: la isla le pasa el estado). */
export function AccountMenuView({ status, config, leaving, onLogout }: ViewProps) {
  if (!status || (!status.trabajador && !status.admin)) return null;
  const { labels } = config;
  return (
    <div className="flex items-center gap-1" data-account-menu>
      {muestraPanel(status) && (
        <a href={config.adminHref} aria-label={labels.adminAria} className={adminClass} data-account-admin>
          <Icon name="shield" />
          <span className="hidden sm:inline">{labels.admin}</span>
        </a>
      )}
      {status.trabajador && (
        <>
          <span className="hidden max-w-48 truncate text-sm text-ink-secondary md:inline" data-account-greeting>
            {labels.greeting.replace('{nombre}', status.trabajador.nombre)}
          </span>
          <span aria-hidden="true" className="hidden text-zinc-300 md:inline">
            ·
          </span>
          <button type="button" onClick={onLogout} disabled={leaving} className={cn(linkClass, 'cursor-pointer disabled:opacity-60')}>
            <Icon name="log-out" />
            <span className="hidden sm:inline">{labels.logout}</span>
            <span className="sr-only sm:hidden">{labels.logout}</span>
          </button>
        </>
      )}
    </div>
  );
}

/** Entrada "Panel SST" del menú del celular (drawer). Sin sesión de admin no se renderiza nada. */
export function AccountDrawerView({ status, config }: { readonly status: AccountStatus | null; readonly config: AccountMenuConfig }) {
  if (!muestraPanel(status)) return null;
  return (
    <div className="border-t border-line-soft p-2" data-account-drawer>
      <a
        href={config.adminHref}
        aria-label={config.labels.adminAria}
        className={cn('flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm font-medium text-ink hover:bg-surface-subtle', focusRing)}
        data-account-admin
      >
        <Icon name="shield" />
        {config.labels.admin}
      </a>
    </div>
  );
}
