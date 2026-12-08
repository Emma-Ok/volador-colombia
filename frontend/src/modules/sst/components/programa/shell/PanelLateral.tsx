import type { ProgramaTrabajador } from '@volador/shared';
import { LayoutGroup } from 'motion/react';
import { Button } from '@core/ui/atoms/Button';
import { ActionDock } from '@core/ui/molecules/ActionDock';
import type { InduccionContent, QuickLink } from '@modules/sst/domain/types';
import { WizardHeader } from '@modules/sst/components/WizardHeader';
import { ProgramaSidebar } from '@modules/sst/components/programa/ProgramaSidebar';
import type { Continuar } from '@modules/sst/lib/programaVista';
import type { ProgressSummary } from '@modules/sst/services/progress';

const ROW_INDICATOR_ID = 'induccion-fila-activa';

/** Lo que muestra el panel lateral (en escritorio y en el drawer del celular). */
export interface PanelLateralProps {
  readonly programa: ProgramaTrabajador;
  readonly content: InduccionContent;
  readonly titulo: string;
  readonly summary: ProgressSummary;
  readonly quickLinks: readonly QuickLink[];
  /** Id de la actividad abierta o `certificado`. */
  readonly abierta: string;
  readonly isDesktop: boolean;
}

/** Proyecto, progreso N/total y %, accesos rápidos. */
export function CabeceraPrograma({
  programa,
  content,
  titulo,
  summary,
  quickLinks,
  enDrawer,
}: PanelLateralProps & { readonly enDrawer: boolean }) {
  return (
    <WizardHeader
      title={titulo}
      subtitle={programa.programa.nombre}
      labels={content.labels}
      summary={summary}
      ready
      links={quickLinks}
      titleId={enDrawer ? 'induccion-titulo-drawer' : 'induccion-titulo'}
    />
  );
}

/** Secciones con sus actividades (y candados). */
export function ListaPrograma({ programa, content, abierta, isDesktop, enDrawer }: PanelLateralProps & { readonly enDrawer: boolean }) {
  return (
    <LayoutGroup id={enDrawer ? 'induccion-lista-drawer' : 'induccion-lista'}>
      <ProgramaSidebar
        programa={programa}
        content={content}
        abierta={abierta}
        tooltips={isDesktop && !enDrawer}
        indicatorLayoutId={enDrawer ? undefined : ROW_INDICATOR_ID}
        domIds={!enDrawer}
      />
    </LayoutGroup>
  );
}

/** Escritorio: panel lateral de 24rem con "Continuar: …" abajo; el blanco llega al borde izquierdo. */
export function PanelEscritorio({ continuar, ...props }: PanelLateralProps & { readonly continuar: Continuar | null }) {
  return (
    <aside
      aria-labelledby="induccion-titulo"
      className="relative hidden min-w-0 desk:flex desk:h-full desk:w-[24rem] desk:shrink-0 desk:flex-col desk:border-r desk:border-line desk:bg-surface desk:before:absolute desk:before:inset-y-0 desk:before:right-full desk:before:w-[50vw] desk:before:bg-surface"
    >
      <div className="pr-4">
        <CabeceraPrograma {...props} enDrawer={false} />
      </div>
      <div data-sidebar-scroll className="-ml-3 min-h-0 flex-1 pr-3 pl-3 scroll-zone">
        <ListaPrograma {...props} enDrawer={false} />
      </div>
      {continuar && (
        <ActionDock className="desk:border-t desk:border-line desk:py-4 desk:pr-4">
          <Button
            href={continuar.href}
            size="md"
            icon={continuar.icon}
            iconPosition="end"
            className="max-w-full min-w-0 justify-start"
            data-dock-desktop
          >
            <span className="truncate">{continuar.label}</span>
          </Button>
        </ActionDock>
      )}
    </aside>
  );
}
