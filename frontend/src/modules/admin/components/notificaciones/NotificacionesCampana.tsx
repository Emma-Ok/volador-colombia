import type { Notificacion } from '@volador/shared';
import { Icon } from '@core/ui/icons/Icon';
import { Button } from '@core/ui/atoms/Button';
import { Popover, PopoverContent, PopoverTrigger } from '@core/ui/primitives/popover';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { focusRing } from '@core/ui/tokens';
import { cn } from '@core/lib/cn';
import type { NotificacionesTexts } from '@modules/admin/data/admin.notificaciones.data';
import { useCampana } from '@modules/admin/services/useCampana';
import { NotificacionResumen } from './NotificacionResumen';

export interface NotificacionesCampanaProps {
  readonly texts: Pick<NotificacionesTexts, 'campana' | 'prioridades' | 'bandeja'>;
  /** `/admin/notificaciones`. */
  readonly verTodasHref: string;
}

/** Más de 99 se muestra como "99+". */
const contador = (n: number) => (n > 99 ? '99+' : String(n));

function ListaCampana({
  estado,
  items,
  texts,
  onAbrir,
}: {
  readonly estado: ReturnType<typeof useCampana>['estado'];
  readonly items: readonly Notificacion[];
  readonly texts: NotificacionesCampanaProps['texts'];
  readonly onAbrir: (n: Notificacion) => void;
}) {
  if (estado === 'cargando' && items.length === 0)
    return <p className="px-4 py-6 text-label text-ink-secondary">{texts.campana.cargando}</p>;
  if (estado === 'error') return <p className="px-4 py-6 text-label text-danger">{texts.campana.error}</p>;
  if (items.length === 0) return <p className="px-4 py-6 text-label text-ink-secondary">{texts.campana.vacio}</p>;
  return (
    <ul className="max-h-[min(28rem,70vh)] divide-y divide-line-soft overflow-y-auto">
      {items.map((n) => (
        <li key={n.id}>
          <button
            type="button"
            onClick={() => onAbrir(n)}
            className={cn('w-full px-4 py-3 text-left hover:bg-surface-subtle', focusRing, n.leidaEn === null && 'bg-surface-subtle/60')}
          >
            <NotificacionResumen notificacion={n} texts={texts} compacta />
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Campana del encabezado del panel (isla): contador de no leídas y desplegable con las últimas 10. */
function NotificacionesCampanaIsla({ texts, verTodasHref }: NotificacionesCampanaProps) {
  const { noLeidas, abierta, estado, items, cambiarAbierta, abrir, leerTodas } = useCampana();
  const etiqueta =
    noLeidas > 0 ? `${texts.campana.abrir}, ${texts.campana.sinLeer.replace('{n}', () => String(noLeidas))}` : texts.campana.abrir;

  return (
    <Popover open={abierta} onOpenChange={cambiarAbierta}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={etiqueta}
          className={cn(
            'relative flex size-11 shrink-0 items-center justify-center rounded-lg border border-line-strong bg-surface text-ink hover:bg-surface-subtle desk:size-9',
            focusRing,
          )}
        >
          <Icon name="bell" />
          {noLeidas > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-danger px-1 font-mono text-[0.6875rem] leading-none text-white tabular-nums"
            >
              {contador(noLeidas)}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label={texts.campana.titulo}>
        <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <p className="text-label font-semibold text-ink">{texts.campana.titulo}</p>
          {noLeidas > 0 && (
            <Button variant="ghost" size="sm" onClick={() => void leerTodas()}>
              {texts.campana.leerTodas}
            </Button>
          )}
        </div>
        <ListaCampana estado={estado} items={items} texts={texts} onAbrir={(n) => void abrir(n)} />
        <div className="border-t border-line p-2">
          <Button variant="ghost" size="sm" fullWidth href={verTodasHref}>
            {texts.campana.verTodas}
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export const NotificacionesCampana = conLimiteDeError(NotificacionesCampanaIsla, 'NotificacionesCampana');
