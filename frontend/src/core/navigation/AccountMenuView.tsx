import { cn } from '@core/lib/cn';
import { Giro } from '@core/ui/atoms/Cargando';
import { Icon } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import type { IconName } from '@core/ui/icons/iconNames';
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
  /** Ingreso al panel (sin sesión de admin): ocupa el mismo lugar que el acceso al panel. */
  readonly adminLoginHref: string;
  /** Acceso directo a reportar un riesgo: siempre visible en el header del portal (no en el panel). */
  readonly reporte: { readonly href: string; readonly label: string };
  readonly labels: {
    /** "Hola, {nombre}". */
    readonly greeting: string;
    readonly logout: string;
    /** Texto visible del acceso al panel ("Panel SST"). */
    readonly admin: string;
    /** Nombre accesible del acceso al panel: debe contener el texto visible (WCAG 2.5.3). */
    readonly adminAria: string;
    /** Texto visible del ingreso al panel ("Ingreso administrador"). */
    readonly adminLogin: string;
    /** Nombre accesible del ingreso: contiene el texto visible (WCAG 2.5.3). */
    readonly adminLoginAria: string;
    /** Confirmación al salir con envíos sin conexión en espera (`{n}`: cuántos). */
    readonly logoutPendientes: string;
  };
}

const linkClass = cn(
  'inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium text-ink-secondary transition-colors hover:text-ink',
  focusRing,
);

/**
 * Acceso al panel como botón secundario (`button-outline` de DESIGN.md): borde `line-strong`, texto `ink` (17.7:1)
 * y 44px de alto, para que se distinga del saludo y de la navegación.
 */
const adminClass = cn(
  'inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-sm font-medium text-ink transition-colors hover:bg-surface-subtle',
  focusRing,
);

/** ¿Se muestra el acceso al panel? Solo con sesión de admin validada por el backend; al trabajador, nunca. */
export const muestraPanel = (status: AccountStatus | null): boolean => Boolean(status?.admin);

/**
 * Lo que va en el lugar del acceso al panel: "Panel SST" con sesión de admin; si no (también mientras carga o si
 * `/cuenta` falla), "Ingreso administrador". Nunca los dos: es un solo enlace que cambia de destino.
 */
export interface AccesoAdmin {
  readonly href: string;
  readonly texto: string;
  readonly aria: string;
  readonly icono: IconName;
  readonly tipo: 'panel' | 'ingreso';
}

export function accesoAdmin(status: AccountStatus | null, config: AccountMenuConfig): AccesoAdmin {
  const { labels } = config;
  return muestraPanel(status)
    ? { href: config.adminHref, texto: labels.admin, aria: labels.adminAria, icono: 'shield', tipo: 'panel' }
    : { href: config.adminLoginHref, texto: labels.adminLogin, aria: labels.adminLoginAria, icono: 'lock', tipo: 'ingreso' };
}

interface ViewProps {
  readonly status: AccountStatus | null;
  readonly config: AccountMenuConfig;
  readonly leaving: boolean;
  readonly onLogout: () => void;
}

/**
 * Enlace al panel del header. En el celular, "Panel SST" queda como icono (por debajo de 360px, solo en el menú: no
 * cabe junto a "Reportar riesgo") y el ingreso solo va en el menú. Con el
 * saludo del trabajador al lado, el texto aparece desde 1024px (antes no cabía junto a la navegación).
 */
function AccesoAdminHeader({ status, config }: Pick<ViewProps, 'status' | 'config'>) {
  const acceso = accesoAdmin(status, config);
  const enCelular = acceso.tipo === 'panel' ? 'inline-flex max-[359px]:hidden' : 'hidden sm:inline-flex';
  const conTexto = status?.trabajador ? 'hidden lg:inline' : 'hidden sm:inline';
  return (
    <a
      href={acceso.href}
      aria-label={acceso.aria}
      title={acceso.texto}
      className={cn(adminClass, enCelular)}
      data-account-admin={acceso.tipo}
    >
      <Icon name={acceso.icono} />
      <span className={conTexto}>{acceso.texto}</span>
    </a>
  );
}

/**
 * Lado derecho del header (presentación pura, sin pedidos: la isla le pasa el estado): saludo y salida con sesión de
 * trabajador, y siempre el acceso al panel ("Panel SST" o "Ingreso administrador").
 */
export function AccountMenuView({ status, config, leaving, onLogout }: ViewProps) {
  const { labels } = config;
  const trabajador = status?.trabajador;
  return (
    <div className="flex items-center gap-1" data-account-menu>
      {trabajador && (
        <>
          <span className="hidden max-w-48 truncate text-sm text-ink-secondary md:inline" data-account-greeting>
            {labels.greeting.replace('{nombre}', () => trabajador.nombre)}
          </span>
          <span aria-hidden="true" className="hidden text-zinc-300 md:inline">
            ·
          </span>
          <button
            type="button"
            onClick={onLogout}
            disabled={leaving}
            aria-busy={leaving || undefined}
            className={cn(linkClass, 'cursor-pointer disabled:opacity-60')}
          >
            {leaving ? <Giro /> : <Icon name="log-out" />}
            <span className="hidden sm:inline">{labels.logout}</span>
            <span className="sr-only sm:hidden">{labels.logout}</span>
          </button>
        </>
      )}
      <AccesoAdminHeader status={status} config={config} />
    </div>
  );
}

/** Entrada del menú del celular (drawer): "Panel SST" con sesión de admin; si no, "Ingreso administrador". */
export function AccountDrawerView({ status, config }: { readonly status: AccountStatus | null; readonly config: AccountMenuConfig }) {
  const acceso = accesoAdmin(status, config);
  return (
    <div className="border-t border-line-soft p-2" data-account-drawer>
      <a
        href={acceso.href}
        aria-label={acceso.aria}
        className={cn(
          'flex min-h-11 items-center gap-2 rounded-lg border border-line-strong px-3 text-sm font-medium text-ink hover:bg-surface-subtle',
          focusRing,
        )}
        data-account-admin={acceso.tipo}
      >
        <Icon name={acceso.icono} />
        {acceso.texto}
      </a>
    </div>
  );
}
