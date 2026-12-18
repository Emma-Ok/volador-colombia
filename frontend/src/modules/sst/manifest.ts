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

/**
 * Ingreso de contratistas y visitantes (0012): el mismo motor del recorrido (`ProgramaShell`) con su propio
 * programa, API (`/api/contratistas`) y rutas (`/contratistas`). Mismo ingreso con cédula + fecha + código.
 */
export const contratistasManifest = defineModule({
  id: 'contratistas',
  title: 'Contratistas',
  shortTitle: 'Contratistas',
  description: 'Ingreso de contratistas y visitantes: inducción de seguridad, formatos y documentos.',
  href: '/contratistas',
  status: 'active',
  icon: 'id-card',
  order: 2,
});
