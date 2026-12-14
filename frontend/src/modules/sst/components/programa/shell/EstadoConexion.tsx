import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { sinConexionContent as textos } from '@modules/sst/data/sinConexion.data';
import { formatTemplate } from '@modules/sst/services/progress';
import { useColaPendiente } from '@modules/sst/services/cola/useColaPendiente';

interface EstadoConexionProps {
  /** Algo de la cola llegó al servidor: se refresca el programa. */
  readonly onEntregado: () => void;
  readonly loginHref: string;
}

/** "N pendiente(s) de enviar". */
function textoPendientes(total: number): string {
  return formatTemplate(total === 1 ? textos.pendientes : textos.pendientesPlural, { n: total });
}

type Cola = ReturnType<typeof useColaPendiente>;

function Mensaje({ total, enLinea, sinSesion, enviando }: Readonly<Cola>) {
  return (
    <p className="min-w-0 flex-1">
      {!enLinea && <span className="block">{textos.sinRed}</span>}
      {total > 0 && <strong className="font-semibold">{enviando ? textos.enviando : textoPendientes(total)}</strong>}
      {sinSesion && total > 0 && <span className="block">{textos.sinSesion}</span>}
    </p>
  );
}

/** Sesión vencida → "Ingresar"; con red y pendientes → "Enviar ahora". */
function Accion({ cola, loginHref }: { readonly cola: Cola; readonly loginHref: string }) {
  if (cola.total === 0) return null;
  if (cola.sinSesion) {
    return (
      <Button size="sm" variant="outline" href={loginHref}>
        {textos.ingresar}
      </Button>
    );
  }
  if (!cola.enLinea) return null;
  return (
    <Button size="sm" variant="outline" icon="refresh" onClick={cola.enviarAhora} cargando={cola.enviando}>
      {textos.reintentar}
    </Button>
  );
}

/**
 * Aviso de la conexión y de la cola sobre el detalle de la actividad: sin red, que lo enviado se guarda; con envíos
 * en espera, cuántos ("N pendientes de enviar") y "Enviar ahora"; con la sesión vencida, "Ingresar". Con red y
 * nada pendiente no muestra nada.
 */
export function EstadoConexion({ onEntregado, loginHref }: EstadoConexionProps) {
  const cola = useColaPendiente(onEntregado);
  if (cola.enLinea && cola.total === 0) return null;
  return (
    <div
      role="status"
      data-estado-conexion={cola.enLinea ? 'en-linea' : 'sin-red'}
      data-pendientes={cola.total}
      className={cn(
        'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border px-3 py-2 text-sm',
        'border-warning-line bg-warning-soft text-warning',
      )}
    >
      <Icon name={cola.enLinea ? 'upload' : 'wifi-off'} className="size-4 shrink-0" />
      <Mensaje {...cola} />
      <Accion cola={cola} loginHref={loginHref} />
    </div>
  );
}
