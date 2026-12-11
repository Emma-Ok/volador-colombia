import { site } from '@core/config/site';
import { defineModule, sortModules, type ModuleManifest } from '@core/modules/registry';
import type { AccountMenuConfig } from '@core/navigation/AccountMenu';
import type { NavItem } from '@core/navigation/types';
import { sstAccountMenu } from '@modules/sst/data/navigation.data';
import { contratistasManifest, sstManifest } from '@modules/sst/manifest';

/** ÚNICO punto que une el core con los módulos. Nuevo módulo = una línea aquí. */
export const modules: ModuleManifest[] = [
  sstManifest,
  contratistasManifest,
  defineModule({
    id: 'talento-humano',
    title: 'Talento Humano',
    shortTitle: 'TH',
    description: 'Vinculación, novedades y bienestar del personal.',
    href: '/talento-humano',
    status: 'coming-soon',
    icon: 'users',
    order: 3,
  }),
  defineModule({
    id: 'operaciones',
    title: 'Operaciones y Proyectos',
    shortTitle: 'Operaciones',
    description: 'Seguimiento de proyectos, frentes de obra y recursos.',
    href: '/operaciones',
    status: 'coming-soon',
    icon: 'cog',
    order: 4,
  }),
  defineModule({
    id: 'calidad',
    title: 'Gestión de Calidad',
    shortTitle: 'Calidad',
    description: 'Procedimientos, auditorías y mejora continua.',
    href: '/calidad',
    status: 'coming-soon',
    icon: 'badge-check',
    order: 5,
  }),
];

/** Navegación global: enlaces fijos del sitio + módulos activos. */
export const navItems: readonly NavItem[] = [
  ...site.nav,
  ...sortModules(modules)
    .filter((m) => m.status === 'active')
    .map((m) => ({ label: m.shortTitle, href: m.href })),
];

/** Introducción de la grilla de módulos del inicio, con el primer módulo activo. */
export const modulesIntro: string = site.home.modulesIntroTemplate.replace(
  '{module}',
  () => sortModules(modules).find((m) => m.status === 'active')?.title ?? site.name,
);

/** Saludo del header ("Hola, {nombre} · Salir" y "Panel SST"): lo aporta el módulo SST. */
export const accountMenu: AccountMenuConfig = sstAccountMenu;
