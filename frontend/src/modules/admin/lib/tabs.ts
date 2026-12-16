import { tabDeUrl } from '@core/ui/tabs';
import { adminTabsContent } from '@modules/admin/data/admin.tabs.data';

export type VistaConTabs = 'resumen' | 'trabajador' | 'contratista';

/** El tab que abre la página según `?tab=`: sin él, o con uno que no existe, el primero. */
export function tabInicial(vista: VistaConTabs, url: URL): string {
  const ids = adminTabsContent[vista].tabs.map((t) => t.id);
  return tabDeUrl(url.search, 'tab', ids, ids[0] ?? '');
}
