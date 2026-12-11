import type { BrandIdentity } from '@core/ui/brand/types';

/**
 * Configuración global del portal (core, agnóstica a los módulos).
 *
 * Pendiente 1 de `docs/pendientes-contenido.md`: falta el logotipo oficial. Al subir `public/images/brand/logo.svg` (o `logo.png`) con las
 * dimensiones de `brand.logoCandidates` se usa solo en el build; mientras tanto se muestra el monograma.
 */
export const site = {
  name: 'Volador Colombia',
  legalName: 'Volador Colombia SAS',
  description: 'Portal corporativo de Volador Colombia: inducción, formación y herramientas para colaboradores y contratistas.',
  lang: 'es-CO',
  locale: 'es_CO',
  themeColor: '#ffffff',
  brand: {
    monogram: 'VC',
    logoCandidates: [
      { src: '/images/brand/logo.svg', alt: 'Volador Colombia', width: 212, height: 32 },
      { src: '/images/brand/logo.png', alt: 'Volador Colombia', width: 424, height: 64 },
    ],
  } satisfies BrandIdentity,
  /** Navegación global fija; los módulos los añade la capa de composición. */
  nav: [{ label: 'Inicio', href: '/' }],
  home: {
    title: 'Somos Volador Colombia SAS',
    intro:
      'Este es el portal de nuestros colaboradores y contratistas. Aquí encuentras la inducción, la formación y las herramientas de cada área, en un solo lugar y desde tu celular.',
    modulesTitle: 'Módulos del portal',
    /** `{module}`: primer módulo activo (lo resuelve `modules.config.ts`; el core no nombra módulos). */
    modulesIntroTemplate: 'Empieza por {module}. Los demás módulos se habilitarán a medida que estén listos.',
    comingSoonLabel: 'Próximamente',
    openModuleLabel: 'Abrir módulo',
  },
  notFound: {
    code: '404',
    title: 'Página no encontrada',
    message: 'La página que buscas no existe o fue movida.',
    backLabel: 'Volver al inicio',
  },
  ui: {
    skipToContent: 'Saltar al contenido',
    mainNavLabel: 'Navegación principal',
    closeLabel: 'Cerrar',
  },
} as const;

export type SiteConfig = typeof site;
