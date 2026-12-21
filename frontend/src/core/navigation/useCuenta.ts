import { useEffect, useState } from 'react';
import { obtener } from '@core/api/cliente';

/**
 * Estado de la cuenta que responde el endpoint del saludo (siempre 200): la persona con sesión en el portal y, si
 * además tiene sesión en el panel, su acceso. `null` en lo que no tenga sesión. Lo decide el backend con las
 * cookies httpOnly: el navegador no puede inventarse el acceso al panel (y la API del panel lo vuelve a exigir).
 */
export interface AccountStatus {
  readonly trabajador: { readonly nombre: string; readonly audiencia?: string } | null;
  readonly admin: { readonly nombre: string | null } | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isAccountStatus(value: unknown): value is AccountStatus {
  if (!isRecord(value)) return false;
  const { trabajador, admin } = value;
  return (trabajador === null || (isRecord(trabajador) && typeof trabajador['nombre'] === 'string')) && (admin === null || isRecord(admin));
}

/** Un solo pedido por página aunque lo usen varias islas (header y menú del celular). */
const pedidos = new Map<string, Promise<AccountStatus | null>>();

export function cargarCuenta(endpoint: string): Promise<AccountStatus | null> {
  const enCurso = pedidos.get(endpoint);
  if (enCurso) return enCurso;
  const pedido = obtener(endpoint, isAccountStatus).then((r) => (r.ok ? r.data : null));
  pedidos.set(endpoint, pedido);
  return pedido;
}

/** Cuenta de quien navega (`null` mientras carga, sin sesión o si falla). */
export function useCuenta(endpoint: string): AccountStatus | null {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  useEffect(() => {
    let vigente = true;
    void cargarCuenta(endpoint).then((s) => {
      if (vigente) setStatus(s);
    });
    return () => {
      vigente = false;
    };
  }, [endpoint]);
  return status;
}
