import { useState } from 'react';
import { mensajeDeError } from '@core/api/mensajes';
import { Button } from '@core/ui/atoms/Button';
import { Confirmacion } from '@core/ui/molecules/Confirmacion';
import { sinConexionContent as textos } from '@modules/sst/data/sinConexion.data';
import { formatTemplate } from '@modules/sst/services/progress';
import { useColaPendiente } from '@modules/sst/services/cola/useColaPendiente';
import { Aviso } from '@core/ui/molecules/Aviso';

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

/** Lo que el servidor rechazó, con su motivo: sigue en el celular hasta que se envíe bien o la persona lo quite. */
export function Rechazados(cola: Readonly<Pick<Cola, 'rechazados' | 'quitar' | 'enviarAhora' | 'enviando' | 'enLinea'>>) {
  const { rechazados, quitar } = cola;
  const [porQuitar, setPorQuitar] = useState<Cola['rechazados'][number] | null>(null);
  const confirmar = () => {
    if (porQuitar) quitar(porQuitar.ref);
    setPorQuitar(null);
  };
  return (
    <>
      {rechazados.map((p) => (
        <Aviso
          key={p.id}
          role="status"
          tono="danger"
          data-envio-rechazado={p.ref}
          titulo={formatTemplate(textos.rechazado, { etiqueta: p.etiqueta })}
          accion={
            <div className="flex flex-wrap gap-2">
              {cola.enLinea && (
                <Button size="sm" variant="outline" icon="refresh" onClick={cola.enviarAhora} cargando={cola.enviando}>
                  {textos.reintentarUno}
                </Button>
              )}
              <Button size="sm" variant="outline" onClick={() => setPorQuitar(p)}>
                {textos.quitar}
              </Button>
            </div>
          }
        >
          {p.rechazo && <p>{mensajeDeError(p.rechazo)}</p>}
          <p>{textos.rechazadoGuardado}</p>
        </Aviso>
      ))}
      <Confirmacion
        abierto={porQuitar !== null}
        onCerrar={() => setPorQuitar(null)}
        titulo={textos.quitarTitulo}
        mensaje={formatTemplate(textos.quitarMensaje, { etiqueta: porQuitar?.etiqueta ?? '' })}
        cancelar={textos.cancelar}
        confirmar={textos.quitar}
        onConfirmar={confirmar}
        peligro
      />
    </>
  );
}

/**
 * Aviso de la conexión y de la cola sobre el detalle de la actividad: sin red, que lo enviado se guarda; con envíos
 * en espera, cuántos ("N pendientes de enviar") y "Enviar ahora"; con la sesión vencida, "Ingresar". Lo rechazado va
 * aparte, con su motivo. Con red y la cola vacía no muestra nada.
 */
export function EstadoConexion({ onEntregado, loginHref }: EstadoConexionProps) {
  const cola = useColaPendiente(onEntregado);
  const hayRechazados = cola.rechazados.length > 0;
  if (cola.enLinea && cola.total === 0 && !hayRechazados) return null;
  const conexion = (!cola.enLinea || cola.total > 0) && (
    <Aviso
      role="status"
      data-estado-conexion={cola.enLinea ? 'en-linea' : 'sin-red'}
      data-pendientes={cola.total}
      icono={cola.enLinea ? 'upload' : 'wifi-off'}
      accion={<Accion cola={cola} loginHref={loginHref} />}
    >
      <Mensaje {...cola} />
    </Aviso>
  );
  return (
    <div className="flex flex-col gap-2">
      {conexion}
      {hayRechazados && <Rechazados {...cola} />}
    </div>
  );
}
