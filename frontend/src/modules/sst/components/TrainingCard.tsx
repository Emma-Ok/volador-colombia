import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { IconBadge } from '@core/ui/atoms/IconBadge';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { cardSurface, focusRing } from '@core/ui/tokens';
import type { TrainingLibrary, TrainingResource, TrainingResourceKind } from '@modules/sst/domain/types';

export interface TrainingCardProps {
  readonly resource: TrainingResource;
  readonly library: TrainingLibrary;
  readonly onView: (resource: TrainingResource) => void;
}

const kindIcon: Record<TrainingResourceKind, IconName> = {
  video: 'film',
  presentation: 'presentation',
  link: 'link',
  document: 'file-text',
};

/**
 * Recurso de la biblioteca. Un solo DOM:
 * - Móvil: fila compacta (IconBadge, título, meta); toda la fila abre el visor y el icono de la derecha abre
 *   en pestaña nueva.
 * - Desde 768px: tarjeta `rounded-xl` con badges, descripción, etiquetas y acciones alineadas abajo.
 */
export function TrainingCard({ resource, library, onView }: TrainingCardProps) {
  const { labels } = library;
  const titleId = `recurso-${resource.id}`;
  const canEmbed = resource.embedUrl !== undefined && !resource.isPlaceholder;
  const viewLabel = resource.kind === 'video' ? labels.watch : labels.open;
  const kind = library.kindLabels[resource.kind];
  const provider = library.providerLabels[resource.provider];

  return (
    <li
      aria-labelledby={titleId}
      className={cn(cardSurface, 'relative flex items-center gap-3 p-3 md:flex-col md:items-stretch md:gap-4 md:p-5')}
    >
      <div className="flex shrink-0 items-start justify-between gap-2">
        <IconBadge icon={kindIcon[resource.kind]} />
        <div className="hidden flex-wrap justify-end gap-1.5 md:flex">
          {resource.isPlaceholder ? <Badge variant="warning">{labels.comingSoon}</Badge> : <Badge>{provider}</Badge>}
          {resource.durationLabel && <Badge variant="mono">{resource.durationLabel}</Badge>}
        </div>
      </div>

      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h3
          id={titleId}
          className={cn(
            'line-clamp-2 text-sm font-medium text-ink md:text-base md:line-clamp-none',
            resource.isPlaceholder && 'text-ink-subtle',
          )}
        >
          {resource.title}
        </h3>
        {/* Meta (móvil) y resumen accesible del tipo. */}
        <p className="flex flex-wrap items-center gap-x-1.5 text-xs text-ink-subtle md:sr-only">
          <span>{kind}</span>
          <span aria-hidden="true">·</span>
          <span>{provider}</span>
          {resource.durationLabel && <span className="font-mono">{resource.durationLabel}</span>}
          {resource.isPlaceholder && <span>· {labels.comingSoon}</span>}
        </p>
        <p className="hidden text-sm text-ink-secondary md:block">{resource.description}</p>
        {resource.tags.length > 0 && (
          <ul className="mt-1 hidden flex-wrap gap-1.5 md:flex">
            {resource.tags.map((tag) => (
              <li key={tag}>
                <Badge>{tag}</Badge>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-auto hidden items-center gap-2 md:flex">
        <AccionesEscritorio resource={resource} labels={labels} canEmbed={canEmbed} viewLabel={viewLabel} onView={onView} />
      </div>

      {/* Móvil: toda la fila abre el visor; el icono de la derecha abre en pestaña nueva. */}
      <AccionesMovil resource={resource} labels={labels} canEmbed={canEmbed} viewLabel={viewLabel} titleId={titleId} onView={onView} />
    </li>
  );
}

interface AccionesProps {
  readonly resource: TrainingResource;
  readonly labels: TrainingLibrary['labels'];
  readonly canEmbed: boolean;
  readonly viewLabel: string;
  readonly onView: (resource: TrainingResource) => void;
}

/** Desde 768px: "Próximamente", ver en el visor + abrir afuera, o solo abrir afuera. */
function AccionesEscritorio({ resource, labels, canEmbed, viewLabel, onView }: AccionesProps) {
  if (resource.isPlaceholder) {
    return (
      <Button variant="outline" disabled>
        {labels.comingSoon}
      </Button>
    );
  }
  if (!canEmbed) {
    return (
      <Button href={resource.externalUrl} external icon="external" iconPosition="end">
        {labels.openExternal}
      </Button>
    );
  }
  return (
    <>
      <Button icon={resource.kind === 'video' ? 'play' : 'presentation'} aria-haspopup="dialog" onClick={() => onView(resource)}>
        {viewLabel}
      </Button>
      <Button href={resource.externalUrl} external variant="outline" icon="external" className="px-0 desk:w-9" title={labels.openExternal}>
        <span className="sr-only">{labels.openExternal}</span>
      </Button>
    </>
  );
}

/** Móvil: la fila entera es el botón del visor (o un enlace real si no hay visor); el icono abre en pestaña nueva. */
function AccionesMovil({ resource, labels, canEmbed, viewLabel, titleId, onView }: AccionesProps & { readonly titleId: string }) {
  if (resource.isPlaceholder) {
    return <button type="button" disabled aria-label={labels.comingSoon} className="absolute inset-0 cursor-not-allowed md:hidden" />;
  }
  if (!canEmbed) {
    // Sin visor: la fila es un enlace real (funciona sin JS y se puede abrir con el menú del navegador).
    return (
      <a
        href={resource.externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={labels.openExternal}
        aria-describedby={titleId}
        className={cn('absolute inset-0 rounded-xl md:hidden', focusRing)}
      />
    );
  }
  return (
    <>
      <button
        type="button"
        aria-label={viewLabel}
        aria-describedby={titleId}
        aria-haspopup="dialog"
        onClick={() => onView(resource)}
        className={cn('absolute inset-0 cursor-pointer rounded-xl md:hidden', focusRing)}
      />
      <a
        href={resource.externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={labels.openExternal}
        className={cn(
          'relative z-10 flex size-11 shrink-0 items-center justify-center rounded-lg text-ink-subtle hover:bg-surface-muted hover:text-ink md:hidden',
          focusRing,
        )}
      >
        <Icon name="external" label={labels.openExternal} />
      </a>
    </>
  );
}
