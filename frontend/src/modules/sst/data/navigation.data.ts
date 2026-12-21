import { API_SST } from '@volador/shared/reglas';
import type { AccountMenuConfig } from '@core/navigation/AccountMenu';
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

/**
 * Cifras del módulo en el inicio (página estática: no consulta la base). Refleja el programa sembrado en
 * `0005_programa_actividades.sql`; si cambia el número de actividades o secciones, actualízalo aquí.
 */
export const sstHubMetrics = '12 actividades · 3 secciones · certificado';

/** Saludo de la sesión en el header (todas las páginas del portal). */
export const sstAccountMenu = {
  endpoint: API_SST.cuenta,
  logoutEndpoint: API_SST.logout,
  afterLogoutHref: '/',
  adminHref: '/admin',
  adminLoginHref: '/admin/ingresar',
  reporte: { href: unsafeReportChannel.pageHref, label: unsafeReportChannel.quickAccessLabel },
  labels: {
    greeting: 'Hola, {nombre}',
    logout: 'Salir',
    admin: 'Panel SST',
    adminAria: 'Ir al Panel SST de administración',
    adminLogin: 'Ingreso administrador',
    adminLoginAria: 'Ingreso administrador del Panel SST',
    logoutPendientes:
      'Tienes {n} envío(s) sin conexión esperando la señal. Si sales ahora se borran de este celular y tendrás que hacerlos de nuevo. ¿Salir de todos modos?',
  },
} as const satisfies AccountMenuConfig;
