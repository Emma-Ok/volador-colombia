import type { ReactNode, RefObject } from 'react';
import type { ResultadoIntento } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Bloque } from '@core/ui/atoms/Skeleton';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import type { CapacitacionEvaluacionTexts } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';

export type EvaluacionTexts = CapacitacionEvaluacionTexts;
export type HeadingRef = RefObject<HTMLHeadingElement | null>;

export const headingClass = cn('text-lg font-semibold text-balance text-ink outline-none', focusRing, 'rounded-md');

export function LoadingSkeleton({ label }: { readonly label: string }) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div className="h-2 w-full rounded-full bg-surface-muted" />
      <Bloque className="h-6 w-3/4" />
      {[0, 1, 2, 3].map((i) => (
        <Bloque key={i} className="h-12 w-full rounded-lg" />
      ))}
    </div>
  );
}

interface StatusScreenProps {
  readonly headingRef: HeadingRef;
  readonly icon: IconName;
  readonly tone: 'success' | 'danger' | 'neutral';
  readonly title: string;
  readonly message?: string | undefined;
  readonly children?: ReactNode;
}

const toneClass: Record<StatusScreenProps['tone'], string> = {
  success: 'border-success-line bg-success-soft text-success',
  danger: 'border-danger-line bg-danger-soft text-danger',
  neutral: 'border-line bg-surface-subtle text-ink-secondary',
};

export function StatusScreen({ headingRef, icon, tone, title, message, children }: StatusScreenProps) {
  return (
    <div className="flex flex-col items-start gap-4">
      <span className={cn('flex size-9 items-center justify-center rounded-lg border', toneClass[tone])}>
        <Icon name={icon} className="size-5" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
          {title}
        </h2>
        {message && <p className="text-sm text-pretty text-ink-secondary">{message}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

const claseDesempeno: Record<ResultadoIntento['desempeno'], string> = {
  alto: 'border-success-line bg-success-soft text-emerald-800',
  bueno: 'border-line bg-surface-subtle text-zinc-700',
  insatisfactorio: 'border-danger-line bg-danger-soft text-danger',
};

/** Puntaje, nota sobre 10, desempeño y preguntas abiertas pendientes de revisión. */
function Puntaje({ resultado, texts }: { readonly resultado: ResultadoIntento; readonly texts: EvaluacionTexts }) {
  const notaTexto = resultado.nota.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const pendientes =
    resultado.pendientesRevision === 1 ? texts.pendingReviewOne : formatTemplate(texts.pendingReview, { n: resultado.pendientesRevision });
  return (
    <div className="flex flex-col gap-1.5" data-resultado-desempeno={resultado.desempeno}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-sm text-ink tabular-nums">
        <span>
          {resultado.pendientesRevision > 0
            ? formatTemplate(texts.scoreWithReview, { puntaje: resultado.puntaje, total: resultado.total, n: resultado.pendientesRevision })
            : formatTemplate(texts.score, { puntaje: resultado.puntaje, total: resultado.total })}
        </span>
        <span>{formatTemplate(texts.grade, { nota: notaTexto })}</span>
      </p>
      <p className="text-sm text-ink-secondary">
        {texts.desempenoLabel}:{' '}
        <span className={cn('rounded-md border px-2 py-0.5 text-xs font-medium', claseDesempeno[resultado.desempeno])}>
          {texts.desempenos[resultado.desempeno]}
        </span>
      </p>
      {resultado.pendientesRevision > 0 && <p className="text-xs text-ink-subtle">{pendientes}</p>}
    </div>
  );
}

interface ResultScreenProps {
  readonly headingRef: HeadingRef;
  readonly resultado: ResultadoIntento;
  readonly videoHref: string;
  readonly texts: EvaluacionTexts;
  readonly accion?: ReactNode;
  readonly accionFallo?: ReactNode;
  readonly onRetry: () => void;
}

export function ResultScreen({ headingRef, resultado, videoHref, texts, accion, accionFallo, onRetry }: ResultScreenProps) {
  const score = <Puntaje resultado={resultado} texts={texts} />;
  if (resultado.aprobado) {
    return (
      <StatusScreen headingRef={headingRef} icon="circle-check" tone="success" title={texts.passedTitle} message={texts.passedMessage}>
        <div className="flex w-full flex-col items-start gap-4">
          {score}
          {accion}
        </div>
      </StatusScreen>
    );
  }
  if (resultado.debeReverVideo) {
    return (
      <StatusScreen headingRef={headingRef} icon="refresh" tone="neutral" title={texts.exhaustedTitle} message={texts.exhaustedMessage}>
        <div className="flex w-full flex-col items-start gap-4">
          {score}
          <Button href={videoHref} icon="play">
            {texts.backToVideo}
          </Button>
        </div>
      </StatusScreen>
    );
  }
  const restantes =
    resultado.intentosRestantes === 1 ? texts.attemptsLeftOne : formatTemplate(texts.attemptsLeft, { n: resultado.intentosRestantes });
  return (
    <StatusScreen
      headingRef={headingRef}
      icon="alert"
      tone="danger"
      title={texts.failedTitle}
      message={`${formatTemplate(texts.failedMessage, { minima: resultado.minimoParaAprobar ?? resultado.notaMinima, total: resultado.total })} ${restantes}`}
    >
      <div className="flex w-full flex-col items-start gap-4">
        {score}
        <div className="flex flex-wrap items-center gap-2">
          <Button icon="refresh" onClick={onRetry}>
            {texts.retry}
          </Button>
          {accionFallo}
        </div>
      </div>
    </StatusScreen>
  );
}
