import type { ReactNode } from 'react';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { Tabs, type TabItem } from '@core/ui/molecules/Tabs';

export interface TabsDePaginaProps {
  readonly tabs: readonly Omit<TabItem, 'contenido'>[];
  readonly etiqueta: string;
  /** Tab de la URL, calculado en el servidor (`tabDeUrl`): el HTML ya sale con el panel correcto a la vista. */
  readonly inicial: string;
  /** Un slot de Astro por tab, con el `id` del tab como nombre (sin guiones: Astro los pasa a camelCase). */
  readonly [panel: string]: unknown;
}

/**
 * `Tabs` para páginas Astro (isla): los paneles llegan ya dibujados por el servidor como slots y aquí solo se
 * muestran u ocultan. Las islas de un panel oculto siguen funcionando; con `client:visible` esperan a que se abra.
 */
function TabsDePaginaIsla({ tabs, etiqueta, inicial, ...paneles }: TabsDePaginaProps) {
  return (
    <Tabs
      etiqueta={etiqueta}
      inicial={inicial}
      parametroUrl="tab"
      tabs={tabs.map((t) => ({ ...t, contenido: paneles[t.id] as ReactNode }))}
    />
  );
}

export const TabsDePagina = conLimiteDeError(TabsDePaginaIsla, 'TabsDePagina');
