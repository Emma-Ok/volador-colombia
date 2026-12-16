import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { focusRing } from '@core/ui/tokens';
import { indiceTrasTecla, tabDeUrl, urlConTab } from '@core/ui/tabs';

export interface TabItem {
  readonly id: string;
  readonly etiqueta: string;
  /** Contador opcional (badge), p. ej. pendientes. */
  readonly contador?: number | undefined;
  readonly contenido: ReactNode;
}

export interface TabsProps {
  readonly tabs: readonly TabItem[];
  /** Nombre accesible de la lista de pestañas. */
  readonly etiqueta: string;
  /** Tab inicial (el primero si falta). La página lo calcula de `?tab=` para que el HTML del servidor ya coincida. */
  readonly inicial?: string | undefined;
  /** Sincroniza el tab con la URL (`?{parametro}=`): cada clic es una entrada del historial y "atrás" vuelve. */
  readonly parametroUrl?: string | undefined;
  readonly onCambiar?: ((id: string) => void) | undefined;
  readonly className?: string | undefined;
}

const reducirMovimiento = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Estado del tab activo, sincronizado con la URL si se pide (y con "atrás"/"adelante" del navegador). */
function useTabActivo({ tabs, inicial, parametroUrl, onCambiar }: Pick<TabsProps, 'tabs' | 'inicial' | 'parametroUrl' | 'onCambiar'>) {
  const ids = tabs.map((t) => t.id);
  const primero = ids[0] ?? '';
  const [activo, setActivo] = useState(inicial !== undefined && ids.includes(inicial) ? inicial : primero);
  const clave = ids.join('|');
  // Lo leen los oyentes de la URL sin volver a suscribirse en cada dibujo.
  const actual = useRef(activo);
  actual.current = activo;
  const avisar = useRef(onCambiar);
  avisar.current = onCambiar;

  useEffect(() => {
    if (!parametroUrl) return;
    const lista = clave.split('|');
    // "Atrás"/"adelante" también cambian de tab y avisan (quien carga datos por tab los vuelve a pedir).
    const leer = () => {
      const id = tabDeUrl(window.location.search, parametroUrl, lista, lista[0] ?? '');
      if (id === actual.current) return;
      setActivo(id);
      avisar.current?.(id);
    };
    leer();
    window.addEventListener('popstate', leer);
    return () => window.removeEventListener('popstate', leer);
  }, [parametroUrl, clave]);

  /** `historial`: un clic deja una entrada para "atrás"; recorrer con flechas solo reemplaza la actual. */
  const elegir = (id: string, historial: 'push' | 'replace') => {
    if (id === activo) return;
    setActivo(id);
    onCambiar?.(id);
    if (!parametroUrl) return;
    const url = urlConTab(window.location.href, parametroUrl, id, primero);
    if (historial === 'push') window.history.pushState(window.history.state, '', url);
    else window.history.replaceState(window.history.state, '', url);
  };

  return { activo, elegir };
}

/**
 * Pestañas accesibles (`tablist`/`tab`/`tabpanel`, foco itinerante): flechas, Inicio y Fin cambian de tab. En el
 * celular, si no caben, la fila se desliza de lado (sin barra visible) y el tab activo se mantiene a la vista.
 */
export function Tabs({ tabs, etiqueta, inicial, parametroUrl, onCambiar, className }: Readonly<TabsProps>) {
  const { activo, elegir } = useTabActivo({ tabs, inicial, parametroUrl, onCambiar });
  const base = useId();
  const botones = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    botones.current.get(activo)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: reducirMovimiento() ? 'auto' : 'smooth' });
  }, [activo]);

  const alTeclear = (evento: KeyboardEvent<HTMLDivElement>) => {
    const actual = tabs.findIndex((t) => t.id === activo);
    const siguiente = indiceTrasTecla(actual, evento.key, tabs.length);
    const tab = siguiente === null ? undefined : tabs[siguiente];
    if (!tab) return;
    evento.preventDefault();
    elegir(tab.id, 'replace');
    botones.current.get(tab.id)?.focus();
  };

  return (
    <div className={cn('flex flex-col gap-4', className)} data-tabs>
      <div
        role="tablist"
        aria-label={etiqueta}
        onKeyDown={alTeclear}
        className="-mx-4 flex snap-x overflow-x-auto scroll-smooth border-b border-line px-4 [scrollbar-width:none] motion-reduce:scroll-auto sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {tabs.map((tab) => {
          const seleccionado = tab.id === activo;
          return (
            <button
              key={tab.id}
              ref={(el) => {
                if (el) botones.current.set(tab.id, el);
                else botones.current.delete(tab.id);
              }}
              type="button"
              role="tab"
              id={`${base}-tab-${tab.id}`}
              aria-selected={seleccionado}
              aria-controls={`${base}-panel-${tab.id}`}
              tabIndex={seleccionado ? 0 : -1}
              onClick={() => elegir(tab.id, 'push')}
              className={cn(
                'relative flex min-h-11 shrink-0 cursor-pointer snap-start items-center gap-2 border-b-2 px-3 text-sm font-medium whitespace-nowrap transition-colors desk:min-h-10',
                focusRing,
                'focus-visible:ring-inset',
                seleccionado ? 'border-brand text-ink' : 'border-transparent text-ink-subtle hover:text-ink',
              )}
            >
              {tab.etiqueta}
              {tab.contador !== undefined && (
                <span
                  className={cn(
                    'min-w-5 rounded-md px-1.5 py-0.5 text-center font-mono text-xs tabular-nums',
                    seleccionado ? 'bg-ink text-white' : 'bg-surface-muted text-ink-secondary',
                  )}
                >
                  {tab.contador}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {tabs.map((tab) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`${base}-panel-${tab.id}`}
          aria-labelledby={`${base}-tab-${tab.id}`}
          hidden={tab.id !== activo}
          tabIndex={0}
          className={cn('rounded-lg', focusRing)}
        >
          {tab.contenido}
        </div>
      ))}
    </div>
  );
}
