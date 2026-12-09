import { useState } from 'react';
import { pedir } from '@core/api/cliente';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { limpiarCacheUsuario } from '@core/pwa/cacheUsuario';
import { contarPendientesLocales, vaciarColaLocal } from '@core/pwa/cola/almacenIdb';
import { AccountDrawerView, AccountMenuView, type AccountMenuConfig } from '@core/navigation/AccountMenuView';
import { useCuenta } from '@core/navigation/useCuenta';

export type { AccountMenuConfig } from '@core/navigation/AccountMenuView';

/** Salir del portal: confirma si hay envíos sin conexión en espera y borra lo guardado de esta persona. */
function useLogout(config: AccountMenuConfig) {
  const [leaving, setLeaving] = useState(false);
  const logout = async () => {
    const pendientes = await contarPendientesLocales().catch(() => 0);
    if (pendientes > 0 && !window.confirm(config.labels.logoutPendientes.replace('{n}', String(pendientes)))) return;
    setLeaving(true);
    await pedir<void>(config.logoutEndpoint, { method: 'POST' }, null);
    // Lo guardado para usar sin conexión (copias y envíos en espera) es de esta persona: no queda en el celular.
    await Promise.all([limpiarCacheUsuario(), vaciarColaLocal().catch(() => undefined)]);
    window.location.assign(config.afterLogoutHref);
  };
  return { leaving, logout };
}

/**
 * Saludo del header: "Hola, {nombre} · Salir" con sesión de trabajador y "Panel SST" con sesión de admin. Se pide
 * en el navegador (las páginas de contenido son estáticas); sin sesión no muestra nada.
 */
function AccountMenuIsla({ config }: { readonly config: AccountMenuConfig }) {
  const status = useCuenta(config.endpoint);
  const { leaving, logout } = useLogout(config);
  return <AccountMenuView status={status} config={config} leaving={leaving} onLogout={() => void logout()} />;
}

/** "Panel SST" dentro del menú del celular (comparte el pedido de la cuenta con el header). */
function AccountDrawerIsla({ config }: { readonly config: AccountMenuConfig }) {
  return <AccountDrawerView status={useCuenta(config.endpoint)} config={config} />;
}

export const AccountMenu = conLimiteDeError(AccountMenuIsla, 'AccountMenu');
export const AccountDrawer = conLimiteDeError(AccountDrawerIsla, 'AccountDrawer');
