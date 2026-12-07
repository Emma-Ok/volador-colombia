import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Container } from '@core/ui/layout/Container';
import { ActionDock } from '@core/ui/molecules/ActionDock';
import { Progress } from '@core/ui/primitives/progress';
import { progressDone, progressFill, progressTrack } from '@core/ui/tokens';
import type { InduccionContent } from '@modules/sst/domain/types';
import type { Continuar } from '@modules/sst/lib/programaVista';
import { DOCK_CTA_DOM_ID, formatTemplate, type ProgressSummary } from '@modules/sst/services/progress';

interface BarraProgresoMovilProps {
  readonly titulo: string;
  readonly summary: ProgressSummary;
  readonly progressText: string;
  readonly content: InduccionContent;
  readonly onAbrirPanel: () => void;
}

/** Móvil: barra fija con el progreso siempre visible y el acceso al panel lateral (drawer). */
export function BarraProgresoMovil({ titulo, summary, progressText, content, onAbrirPanel }: BarraProgresoMovilProps) {
  const { labels } = content;
  return (
    <div className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur desk:hidden" data-mobile-progress>
      {/* 360 px: el título usa todo el ancho junto al botón (que queda solo con icono bajo 380 px) y el contador
          va al lado de la barra, no del título. */}
      <Container className="flex items-center gap-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs font-medium text-ink">{titulo}</p>
          <div className="mt-1.5 flex items-center gap-2">
            <Progress
              value={summary.percent}
              aria-label={labels.progressAriaLabel}
              aria-valuetext={progressText}
              className={cn('min-w-0 flex-1', progressTrack, summary.isComplete ? progressDone : progressFill)}
            />
            <span className="shrink-0 font-mono text-xs text-ink tabular-nums">
              {formatTemplate(labels.stepProgressTemplate, { completed: summary.completed, total: summary.total })}
              <span className="text-ink-subtle">{` · ${formatTemplate(labels.percentTemplate, { percent: summary.percent })}`}</span>
            </span>
          </div>
        </div>
        <Button variant="outline" size="sm" icon="list" aria-haspopup="dialog" onClick={onAbrirPanel} data-open-sidebar>
          <span className="max-[379px]:sr-only">{content.programa.openSidebar}</span>
        </Button>
      </Container>
    </div>
  );
}

/** Móvil: "Continuar" en la zona del pulgar (oculto con un formato o un archivo a medias). */
export function DockMovil({ continuar }: { readonly continuar: Continuar }) {
  return (
    <ActionDock className="desk:hidden">
      {/* Sin contador (ya está en la barra de arriba): el nombre de la actividad se lee en hasta dos líneas. */}
      <Button
        id={DOCK_CTA_DOM_ID}
        href={continuar.href}
        size="md"
        icon={continuar.icon}
        iconPosition="end"
        className="h-auto min-h-11 min-w-0 flex-1 justify-between py-2"
      >
        <span className="line-clamp-2 text-left whitespace-normal">{continuar.label}</span>
      </Button>
    </ActionDock>
  );
}
