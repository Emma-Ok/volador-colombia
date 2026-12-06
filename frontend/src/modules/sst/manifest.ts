import { defineModule } from '@core/modules/registry';
import { sstHubMetrics, sstNav } from '@modules/sst/data/navigation.data';

export const sstManifest = defineModule({
  id: 'sst',
  title: 'SG-SST',
  shortTitle: 'SST',
  description: 'Seguridad y Salud en el Trabajo',
  href: '/sst',
  status: 'active',
  icon: 'shield',
  order: 1,
  nav: sstNav,
  metrics: sstHubMetrics,
});
