import { defineModule } from '@core/modules/registry';
import { cobrascoInduction } from '@modules/sst/data/cobrasco.data';
import { sstHubMetricsTemplate, sstNav } from '@modules/sst/data/navigation.data';
import { formatTemplate, getTrackableIds } from '@modules/sst/services/progress';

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
  metrics: formatTemplate(sstHubMetricsTemplate, {
    activities: getTrackableIds(cobrascoInduction).length,
    steps: cobrascoInduction.steps.length,
  }),
});
