import type { NavItem, SectionNav } from '@core/navigation/types';
import type { IconName } from '@core/ui/icons/iconNames';

export type ModuleStatus = 'active' | 'coming-soon';

export interface ModuleManifest {
  readonly id: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly description: string;
  readonly href: string;
  readonly status: ModuleStatus;
  readonly icon: IconName;
  readonly order: number;
  /** Cifras del módulo para el inicio (p. ej. "10 actividades · 3 pasos"), derivadas de sus datos. */
  readonly metrics?: string;
  /** Navegación interna del módulo (pestañas bajo el header). */
  readonly nav?: {
    readonly label: string;
    readonly items: readonly NavItem[];
  };
}

/** Declara un módulo del portal. Identidad tipada: valida la forma en compilación. */
export function defineModule(m: ModuleManifest): ModuleManifest {
  return Object.freeze({ ...m });
}

/** Ordena por `order` y luego por `title` (estable, no muta la entrada). */
export function sortModules(ms: readonly ModuleManifest[]): ModuleManifest[] {
  return [...ms].sort((a, b) => a.order - b.order || a.title.localeCompare(b.title, 'es'));
}

/** Navegación de sección que el layout muestra para un módulo (o `undefined` si no tiene). */
export function sectionNavOf(m: ModuleManifest): SectionNav | undefined {
  if (!m.nav) return undefined;
  return { title: m.title, subtitle: m.description, href: m.href, label: m.nav.label, items: m.nav.items };
}
