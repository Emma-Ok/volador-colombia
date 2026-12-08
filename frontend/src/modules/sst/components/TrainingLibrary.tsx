import { useCallback, useMemo, useState } from 'react';
import { cn } from '@core/lib/cn';
import { DESKTOP_QUERY, useMediaQuery } from '@core/ui/hooks/useMediaQuery';
import { IconBadge } from '@core/ui/atoms/IconBadge';
import { MotionList } from '@core/ui/motion/MotionList';
import { DetailSheet } from '@core/ui/molecules/DetailSheet';
import { SectionHeader } from '@core/ui/molecules/SectionHeader';
import { focusRing } from '@core/ui/tokens';
import type { MediaItem, TrainingLibrary as TrainingLibraryData, TrainingResource } from '@modules/sst/domain/types';
import { MediaFrame } from '@modules/sst/components/MediaFrame';
import { TrainingCard } from '@modules/sst/components/TrainingCard';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface TrainingLibraryProps {
  readonly library: TrainingLibraryData;
}

const ALL = 'all';

function toMedia(resource: TrainingResource): MediaItem | null {
  if (resource.embedUrl === undefined || resource.isPlaceholder) return null;
  return { id: resource.id, title: resource.title, embedUrl: resource.embedUrl, externalUrl: resource.externalUrl };
}

/** Isla de la biblioteca: filtro por categoría + visor (drawer en móvil, diálogo en escritorio). Solo consulta. */
function TrainingLibraryIsla({ library }: TrainingLibraryProps) {
  const { labels, categories } = library;
  const [filter, setFilter] = useState<string>(ALL);
  const [activeResource, setActiveResource] = useState<TrainingResource | null>(null);
  const active = activeResource ? toMedia(activeResource) : null;
  const close = useCallback(() => setActiveResource(null), []);
  const videoLabels = {
    fullscreen: labels.fullscreen,
    exitFullscreen: labels.exitFullscreen,
    openInProvider: labels.openInDrive,
  };
  const isDesktop = useMediaQuery(DESKTOP_QUERY);

  const visible = useMemo(() => (filter === ALL ? categories : categories.filter((c) => c.id === filter)), [categories, filter]);
  const chips = [
    { id: ALL, title: labels.filterAll, count: categories.reduce((n, c) => n + c.resources.length, 0) },
    ...categories.map((c) => ({ id: c.id, title: c.title, count: c.resources.length })),
  ];

  return (
    <div>
      <FiltroCategorias labels={labels} chips={chips} filter={filter} onFilter={setFilter} />

      <MotionList as="div" className="mt-6 flex flex-col gap-8 md:mt-10 md:gap-12">
        {visible.map((category) => {
          const headingId = `categoria-${category.id}`;
          return (
            <section key={category.id} aria-labelledby={headingId}>
              <SectionHeader id={headingId} title={category.title} description={category.description} />
              {category.resources.length === 0 ? (
                <div className="mt-4 flex items-center gap-3 rounded-xl border border-dashed border-line-strong bg-surface p-4">
                  <IconBadge icon="inbox" />
                  <p className="text-sm text-ink-secondary">{labels.empty}</p>
                </div>
              ) : (
                <ul className="mt-4 grid grid-cols-1 gap-2 md:grid-cols-2 md:gap-4 lg:grid-cols-3">
                  {category.resources.map((resource) => (
                    <TrainingCard
                      key={resource.id}
                      resource={resource}
                      library={library}
                      onView={(r) => setActiveResource(toMedia(r) ? r : null)}
                    />
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </MotionList>

      <DetailSheet
        open={active !== null}
        onClose={close}
        title={active?.title ?? ''}
        closeLabel={library.close}
        variant={isDesktop ? 'dialog' : 'drawer'}
      >
        {active && (
          <MediaFrame
            media={active}
            openExternalLabel={labels.openExternal}
            fallbackHint={labels.embedFallbackHint}
            video={activeResource?.kind === 'video' && activeResource.provider === 'drive' ? videoLabels : undefined}
          />
        )}
      </DetailSheet>
    </div>
  );
}

interface Chip {
  readonly id: string;
  readonly title: string;
  readonly count: number;
}

/** Filtro por categoría: chips con su conteo (desplazables en móvil). */
function FiltroCategorias({
  labels,
  chips,
  filter,
  onFilter,
}: {
  readonly labels: TrainingLibraryProps['library']['labels'];
  readonly chips: readonly Chip[];
  readonly filter: string;
  readonly onFilter: (id: string) => void;
}) {
  return (
    <div
      role="group"
      aria-label={labels.filterGroup}
      className="-mx-5 flex gap-2 overflow-x-auto px-5 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0"
    >
      {chips.map((chip) => {
        const pressed = filter === chip.id;
        return (
          <button
            key={chip.id}
            type="button"
            aria-pressed={pressed}
            onClick={() => onFilter(chip.id)}
            className={cn(
              'inline-flex h-11 shrink-0 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors md:h-9',
              pressed ? 'border-ink bg-ink text-white' : 'border-line bg-surface text-zinc-700 hover:bg-surface-muted hover:text-ink',
              focusRing,
            )}
          >
            {chip.title}
            <span className={cn('font-mono text-xs tabular-nums', pressed ? 'text-zinc-200' : 'text-ink-subtle')}>{chip.count}</span>
          </button>
        );
      })}
    </div>
  );
}

export const TrainingLibrary = conLimiteDeError(TrainingLibraryIsla, 'TrainingLibrary');
