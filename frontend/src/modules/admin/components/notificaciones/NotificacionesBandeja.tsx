import type { ListaNotificaciones, Notificacion } from '@volador/shared';
import { CATEGORIAS_NOTIFICACION } from '@volador/shared/notificaciones/categorias-reglas';
import type { PrioridadNotificacion } from '@volador/shared/notificaciones-reglas';
import { cn } from '@core/lib/cn';
import { BotonConCarga } from '@core/ui/atoms/BotonConCarga';
import { Button } from '@core/ui/atoms/Button';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { EstadoCarga } from '@core/ui/molecules/EstadoCarga';
import { Tabs, type TabItem } from '@core/ui/molecules/Tabs';
import { cardSurface } from '@core/ui/tokens';
import type { NotificacionesTexts } from '@modules/admin/data/admin.notificaciones.data';
import { claseNotificacion } from '@modules/admin/lib/categoriasNotificacion';
import { esTabBandeja, noLeidasDeTab, PARAMETRO_TAB, TABS_FIJOS, type TabBandeja } from '@modules/admin/lib/bandejaNotificaciones';
import { useBandejaNotificaciones } from '@modules/admin/services/useBandejaNotificaciones';
import { NotificacionResumen } from './NotificacionResumen';

type Textos = Pick<NotificacionesTexts, 'bandeja' | 'prioridades' | 'categorias'>;

export interface NotificacionesBandejaProps {
  readonly lista: ListaNotificaciones;
  readonly tabInicial: TabBandeja;
  readonly prioridad: PrioridadNotificacion | undefined;
  readonly texts: Textos;
}

type Bandeja = ReturnType<typeof useBandejaNotificaciones>;

function etiquetaTab(tab: TabBandeja, texts: Textos): string {
  if (tab === 'todas') return texts.bandeja.tabs.todas;
  if (tab === 'sin-leer') return texts.bandeja.tabs.sinLeer;
  return texts.categorias[tab];
}

function vacioDe(tab: TabBandeja, texts: Textos): string {
  if (tab === 'todas') return texts.bandeja.vacioTodas;
  if (tab === 'sin-leer') return texts.bandeja.vacioSinLeer;
  return texts.bandeja.vacioCategoria.replace('{categoria}', () => texts.categorias[tab]);
}

function Fila({ n, b, texts }: { readonly n: Notificacion; readonly b: Bandeja; readonly texts: Textos }) {
  return (
    <li
      className={cn('flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-start', claseNotificacion(n.evento, n.leidaEn !== null))}
      data-notificacion={n.evento}
    >
      <div className="min-w-0 flex-1">
        <NotificacionResumen notificacion={n} texts={texts} />
      </div>
      <div className="flex shrink-0 gap-2 pl-5 sm:pl-0">
        {n.leidaEn === null && (
          <BotonConCarga variant="ghost" size="sm" onClick={() => b.marcar(n)}>
            {texts.bandeja.marcarLeida}
          </BotonConCarga>
        )}
        {n.enlace && (
          <BotonConCarga variant="outline" size="sm" icon="arrow-right" iconPosition="end" onClick={() => b.abrir(n)}>
            {texts.bandeja.abrir}
          </BotonConCarga>
        )}
      </div>
    </li>
  );
}

/** Lista del tab activo con su estado (esqueleto, error con Reintentar, vacío) y la paginación. */
function PanelTab({ b, texts }: { readonly b: Bandeja; readonly texts: Textos }) {
  const { lista, tab } = b;
  const paginas = Math.max(1, Math.ceil(lista.total / lista.porPagina));
  return (
    <div className="flex flex-col gap-3">
      <EstadoCarga
        estado={b.estado}
        carga="lista"
        filas={4}
        etiquetaCarga={texts.bandeja.cargando}
        mensajeError={texts.bandeja.errorLista}
        onReintentar={() => void b.cargar(tab, lista.pagina)}
        mensajeVacio={vacioDe(tab, texts)}
      >
        <ul className={cn(cardSurface, 'divide-y divide-line-soft overflow-hidden')}>
          {lista.items.map((n) => (
            <Fila key={n.id} n={n} b={b} texts={texts} />
          ))}
        </ul>
      </EstadoCarga>
      {b.estado === 'listo' && paginas > 1 && (
        <nav
          className="flex items-center justify-between gap-3"
          aria-label={texts.bandeja.pagina.replace('{pagina}', () => String(lista.pagina)).replace('{paginas}', () => String(paginas))}
        >
          <Button
            variant="outline"
            size="sm"
            icon="arrow-left"
            disabled={lista.pagina <= 1}
            onClick={() => void b.cargar(tab, lista.pagina - 1)}
          >
            {texts.bandeja.anterior}
          </Button>
          <p className="text-label text-ink-secondary">
            {texts.bandeja.pagina.replace('{pagina}', () => String(lista.pagina)).replace('{paginas}', () => String(paginas))}
          </p>
          <Button
            variant="outline"
            size="sm"
            icon="arrow-right"
            iconPosition="end"
            disabled={lista.pagina >= paginas}
            onClick={() => void b.cargar(tab, lista.pagina + 1)}
          >
            {texts.bandeja.siguiente}
          </Button>
        </nav>
      )}
    </div>
  );
}

/**
 * Bandeja del admin (`/admin/notificaciones`, isla): tabs Todas · Sin leer · una por categoría, cada uno con sus no
 * leídas. El tab va en la URL (`?tab=`, "atrás" funciona); el primero llega con la página.
 */
function NotificacionesBandejaIsla({ lista, tabInicial, prioridad, texts }: NotificacionesBandejaProps) {
  const b = useBandejaNotificaciones(lista, tabInicial, prioridad);
  const porCategoria = b.lista.noLeidasPorCategoria;
  // "Otras" solo aparece si hay alguna (hoy todos los eventos tienen categoría).
  const ids: TabBandeja[] = [
    ...TABS_FIJOS,
    ...CATEGORIAS_NOTIFICACION.filter((c) => c !== 'otras' || porCategoria.otras > 0 || b.tab === 'otras'),
  ];
  const tabs: TabItem[] = ids.map((id) => ({
    id,
    etiqueta: etiquetaTab(id, texts),
    contador: noLeidasDeTab(b.lista, id),
    contenido: id === b.tab ? <PanelTab b={b} texts={texts} /> : null,
  }));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex min-h-9 flex-wrap items-center justify-end gap-2">
        <p role="status" className={cn('mr-auto text-label', b.error ? 'text-danger' : 'text-ink-secondary')}>
          {b.error ? texts.bandeja.error : ''}
        </p>
        {b.lista.noLeidas > 0 && (
          <Button variant="outline" size="sm" icon="check" onClick={() => void b.leerTodas()} cargando={b.ocupado}>
            {texts.bandeja.leerTodas}
          </Button>
        )}
      </div>
      <Tabs
        tabs={tabs}
        etiqueta={texts.bandeja.tabs.label}
        inicial={tabInicial}
        parametroUrl={PARAMETRO_TAB}
        onCambiar={(id) => {
          if (!esTabBandeja(id)) return;
          // Página 1 al cambiar de tab: se quita `?pagina=` antes de que Tabs escriba el `?tab=`.
          const url = new URL(window.location.href);
          url.searchParams.delete('pagina');
          url.searchParams.delete('noLeidas');
          window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}`);
          void b.cargar(id);
        }}
      />
    </div>
  );
}

export const NotificacionesBandeja = conLimiteDeError(NotificacionesBandejaIsla, 'NotificacionesBandeja');
