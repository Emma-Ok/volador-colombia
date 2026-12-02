import type { NavItem } from '@core/navigation/types';
import type { QuickLink } from '@modules/sst/domain/types';
import { unsafeReportChannel } from '@modules/sst/data/reports.data';
import { sstTrainingLibrary } from '@modules/sst/data/trainings.data';

/** Pestañas del módulo SG-SST (header). */
export const sstNav = {
  label: 'Secciones de SG-SST',
  items: [
    { label: 'Inducción', href: '/sst', exact: true },
    { label: 'Capacitaciones', href: sstTrainingLibrary.pageHref },
    { label: 'Reportes', href: unsafeReportChannel.pageHref },
  ],
} as const satisfies { readonly label: string; readonly items: readonly NavItem[] };

/** Accesos destacados del panel lateral de la inducción: Reportar (prioritario) y Biblioteca. */
export const sstQuickLinks = [
  {
    id: 'reportes',
    title: unsafeReportChannel.quickAccessLabel,
    description: 'Actos o condiciones inseguras',
    href: unsafeReportChannel.pageHref,
    icon: 'alert',
    tone: 'danger',
  },
  {
    id: 'capacitaciones',
    title: sstTrainingLibrary.quickAccessLabel,
    description: 'Capacitaciones y recursos',
    href: sstTrainingLibrary.pageHref,
    icon: 'library',
    tone: 'neutral',
  },
] as const satisfies readonly QuickLink[];

/** Cifras del módulo en el inicio: `{activities}` cuenta solo las actividades publicadas. */
export const sstHubMetricsTemplate = '{activities} actividades · {steps} pasos';
