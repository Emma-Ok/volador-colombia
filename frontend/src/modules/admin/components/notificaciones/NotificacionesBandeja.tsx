import { useState } from 'react';
import type { ListaNotificaciones, Notificacion } from '@volador/shared';
import { Button } from '@core/ui/atoms/Button';
import { BotonConCarga } from '@core/ui/atoms/BotonConCarga';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { cardSurface } from '@core/ui/tokens';
import { cn } from '@core/lib/cn';
import type { NotificacionesTexts } from '@modules/admin/data/admin.notificaciones.data';
import { notificacionesApi } from '@modules/admin/services/notificacionesApi';
import { NotificacionResumen } from './NotificacionResumen';

export interface NotificacionesBandejaProps {
  readonly lista: ListaNotificaciones;
  readonly texts: Pick<NotificacionesTexts, 'bandeja' | 'prioridades'>;
}

const leidaAhora = (n: Notificacion): Notificacion => (n.leidaEn === null ? { ...n, leidaEn: new Date().toISOString() } : n);

/** Lógica de la bandeja: marcar una, todas, o abrir (marca y navega). */
function useBandeja(lista: ListaNotificaciones) {
  const [items, setItems] = useState(lista.items);
  const [noLeidas, setNoLeidas] = useState(lista.noLeidas);
  const [error, setError] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  const marcar = async (n: Notificacion): Promise<boolean> => {
    if (n.leidaEn !== null) return true;
    const r = await notificacionesApi.leer(n.id);
    setError(!r.ok);
    if (!r.ok) return false;
    setNoLeidas(r.data.noLeidas);
    setItems((actuales) => actuales.map((x) => (x.id === n.id ? leidaAhora(x) : x)));
    return true;
  };

  const abrir = async (n: Notificacion) => {
    const ok = await marcar(n);
    if (ok && n.enlace) window.location.assign(n.enlace);
  };

  const leerTodas = async () => {
    setOcupado(true);
    const r = await notificacionesApi.leerTodas();
    setOcupado(false);
    setError(!r.ok);
    if (!r.ok) return;
    setNoLeidas(r.data.noLeidas);
    setItems((actuales) => actuales.map(leidaAhora));
  };

  return { items, noLeidas, error, ocupado, marcar, abrir, leerTodas };
}

/** Bandeja del admin (`/admin/notificaciones`, isla): la página trae la lista filtrada desde el servidor. */
function NotificacionesBandejaIsla({ lista, texts }: NotificacionesBandejaProps) {
  const { items, noLeidas, error, ocupado, marcar, abrir, leerTodas } = useBandeja(lista);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-end gap-2">
        <p role="status" className={cn('mr-auto text-label', error ? 'text-danger' : 'text-ink-secondary')}>
          {error ? texts.bandeja.error : ''}
        </p>
        {noLeidas > 0 && (
          <Button variant="outline" size="sm" icon="check" onClick={() => void leerTodas()} cargando={ocupado}>
            {texts.bandeja.leerTodas}
          </Button>
        )}
      </div>
      {items.length === 0 ? (
        <p className={cn(cardSurface, 'px-4 py-8 text-center text-label text-ink-secondary')}>{texts.bandeja.vacio}</p>
      ) : (
        <ul className={cn(cardSurface, 'divide-y divide-line-soft')}>
          {items.map((n) => (
            <li
              key={n.id}
              className={cn('flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start', n.leidaEn === null && 'bg-surface-subtle/60')}
            >
              <div className="min-w-0 flex-1">
                <NotificacionResumen notificacion={n} texts={texts} />
              </div>
              <div className="flex shrink-0 gap-2 pl-5 sm:pl-0">
                {n.leidaEn === null && (
                  <BotonConCarga variant="ghost" size="sm" onClick={() => marcar(n)}>
                    {texts.bandeja.marcarLeida}
                  </BotonConCarga>
                )}
                {n.enlace && (
                  <BotonConCarga variant="outline" size="sm" icon="arrow-right" iconPosition="end" onClick={() => abrir(n)}>
                    {texts.bandeja.abrir}
                  </BotonConCarga>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export const NotificacionesBandeja = conLimiteDeError(NotificacionesBandejaIsla, 'NotificacionesBandeja');
