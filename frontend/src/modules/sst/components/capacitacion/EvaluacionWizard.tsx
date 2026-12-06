import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { EstadoCurso, IntentoActivo, ResultadoIntento } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { celebrate } from '@core/ui/celebrate';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { Progress } from '@core/ui/primitives/progress';
import { cardSurface, focusRing } from '@core/ui/tokens';
import type { CapacitacionContent } from '@modules/sst/domain/types';
import { CapacitacionStepper } from '@modules/sst/components/capacitacion/CapacitacionStepper';
import { certificadoHref, cursoHref, peligrosHref, stepHrefs, stepStates } from '@modules/sst/lib/capacitacion';
import { formatTemplate } from '@modules/sst/services/progress';
import { useEvaluacion } from '@modules/sst/services/useEvaluacion';

export interface EvaluacionWizardProps {
  readonly cursoId: string;
  readonly cursoTitulo: string;
  /** Estado de los 4 pasos calculado por el servidor al cargar la página. */
  readonly estadoInicial: EstadoCurso;
  readonly content: CapacitacionContent;
}

type EvaluacionTexts = CapacitacionContent['evaluacion'];

/**
 * Paso 2 (isla raíz de `/sst/capacitacion/[cursoId]/evaluacion`): una pregunta por pantalla con barra de avance,
 * opciones como tarjetas (radios nativos: flechas y espacio con teclado), resumen con "Intento n de m",
 * confirmación y resultado. La calificación la hace el servidor: aquí nunca hay respuestas correctas.
 */
export function EvaluacionWizard({ cursoId, cursoTitulo, estadoInicial, content }: EvaluacionWizardProps) {
  const texts = content.evaluacion;
  const { view, cargar, elegir, irA, enviar } = useEvaluacion({ cursoId, texts });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadedOnce = useRef(false);

  // Estado del stepper: el del servidor, actualizado con el resultado del intento.
  const estado: EstadoCurso =
    view.kind === 'result' && view.resultado.aprobado
      ? view.resultado.peligrosPendiente
        ? { ...estadoInicial, evaluacion: 'aprobada', peligros: 'disponible' }
        : { ...estadoInicial, evaluacion: 'aprobada', certificado: 'disponible', certificadoCodigo: view.resultado.certificadoCodigo }
      : (view.kind === 'result' && view.resultado.debeReverVideo) || view.kind === 'exhausted'
        ? { ...estadoInicial, video: 'pendiente', evaluacion: 'bloqueada' }
        : estadoInicial;

  // Foco al título de cada pantalla nueva (pregunta, resumen o resultado) para teclado y lector de pantalla.
  const screenKey =
    view.kind === 'answering' ? `q-${view.indice ?? 'resumen'}` : view.kind === 'result' ? 'result' : view.kind;
  // Salvo en la primera pantalla tras abrir la página (el foco queda donde lo deja el navegador).
  const previousKey = useRef('initial');
  useEffect(() => {
    const anterior = previousKey.current;
    previousKey.current = screenKey;
    if (screenKey === 'loading') return;
    const primeraPantalla = !loadedOnce.current && (anterior === 'initial' || anterior === 'loading');
    loadedOnce.current = true;
    if (!primeraPantalla) headingRef.current?.focus();
  }, [screenKey]);

  const aprobado = view.kind === 'result' && view.resultado.aprobado;
  useEffect(() => {
    if (aprobado) void celebrate();
  }, [aprobado]);

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <CapacitacionStepper
        steps={content.steps}
        states={stepStates(estado, 'evaluacion')}
        hrefs={stepHrefs(cursoId)}
        texts={content.player}
      />

      <header>
        <p className="text-xs font-medium text-zinc-500">{texts.title}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-balance text-zinc-900 sm:text-3xl">{cursoTitulo}</h1>
      </header>

      <section aria-live="polite" aria-busy={view.kind === 'loading'} className={cn(cardSurface, 'p-4 sm:p-6')}>
        {view.kind === 'loading' && <LoadingSkeleton label={texts.loading} />}

        {view.kind === 'load-error' && (
          <StatusScreen headingRef={headingRef} icon="alert" tone="danger" title={view.message}>
            <Button variant="outline" icon="refresh" onClick={() => void cargar()}>
              {texts.retryLoad}
            </Button>
          </StatusScreen>
        )}

        {view.kind === 'exhausted' && (
          <StatusScreen headingRef={headingRef} icon="refresh" tone="neutral" title={texts.exhaustedTitle} message={texts.exhaustedMessage}>
            <Button href={cursoHref(cursoId)} icon="play">
              {texts.backToVideo}
            </Button>
          </StatusScreen>
        )}

        {view.kind === 'result' && (
          <ResultScreen headingRef={headingRef} resultado={view.resultado} cursoId={cursoId} texts={texts} onRetry={() => void cargar()} />
        )}

        {view.kind === 'answering' &&
          (view.indice === null ? (
            <SummaryScreen
              headingRef={headingRef}
              intento={view.intento}
              respuestas={view.respuestas}
              texts={texts}
              submitting={view.submitting}
              submitError={view.submitError}
              onChange={(indice) => irA(indice)}
              onSubmit={() => setConfirmOpen(true)}
            />
          ) : (
            <QuestionScreen
              headingRef={headingRef}
              intento={view.intento}
              indice={view.indice}
              elegida={view.respuestas[view.intento.preguntas[view.indice]?.id ?? '']}
              restored={view.restored}
              texts={texts}
              onChoose={elegir}
              onPrevious={() => irA(Math.max(0, (view.indice ?? 0) - 1))}
              onNext={() => irA((view.indice ?? 0) + 1 < view.intento.preguntas.length ? (view.indice ?? 0) + 1 : null)}
            />
          ))}
      </section>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-white sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-zinc-900">{texts.confirmTitle}</DialogTitle>
            <DialogDescription className="text-zinc-600">{texts.confirmMessage}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmOpen(false)}>
              {texts.confirmCancel}
            </Button>
            <Button
              icon="check"
              onClick={() => {
                setConfirmOpen(false);
                void enviar();
              }}
            >
              {texts.confirmSubmit}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ── Pantallas ────────────────────────────────────────────────────────────────────────────────────────────────

const headingClass = cn('text-lg font-semibold text-balance text-zinc-900 outline-none', focusRing, 'rounded-md');

function LoadingSkeleton({ label }: { readonly label: string }) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div className="h-2 w-full rounded-full bg-zinc-100" />
      <div className="h-6 w-3/4 rounded-md bg-zinc-100 motion-safe:animate-pulse" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-12 w-full rounded-lg border border-zinc-200 bg-zinc-50" />
      ))}
    </div>
  );
}

interface StatusScreenProps {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly icon: IconName;
  readonly tone: 'success' | 'danger' | 'neutral';
  readonly title: string;
  readonly message?: string | undefined;
  readonly children?: ReactNode;
}

const toneClass: Record<StatusScreenProps['tone'], string> = {
  success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  danger: 'border-red-200 bg-red-50 text-red-700',
  neutral: 'border-zinc-200 bg-zinc-50 text-zinc-600',
};

function StatusScreen({ headingRef, icon, tone, title, message, children }: StatusScreenProps) {
  return (
    <div className="flex flex-col items-start gap-4">
      <span className={cn('flex size-9 items-center justify-center rounded-lg border', toneClass[tone])}>
        <Icon name={icon} className="size-5" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
          {title}
        </h2>
        {message && <p className="text-sm text-pretty text-zinc-600">{message}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

interface ResultScreenProps {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly resultado: ResultadoIntento;
  readonly cursoId: string;
  readonly texts: EvaluacionTexts;
  readonly onRetry: () => void;
}

function ResultScreen({ headingRef, resultado, cursoId, texts, onRetry }: ResultScreenProps) {
  const score = (
    <p className="font-mono text-sm text-zinc-900 tabular-nums">
      {formatTemplate(texts.score, { puntaje: resultado.puntaje, total: resultado.total })}
    </p>
  );
  if (resultado.aprobado && resultado.peligrosPendiente) {
    return (
      <StatusScreen headingRef={headingRef} icon="circle-check" tone="success" title={texts.passedTitle} message={texts.passedPeligrosMessage}>
        <div className="flex w-full flex-col items-start gap-4">
          {score}
          <Button href={peligrosHref(cursoId)} icon="arrow-right" iconPosition="end">
            {texts.goToPeligros}
          </Button>
        </div>
      </StatusScreen>
    );
  }
  if (resultado.aprobado) {
    return (
      <StatusScreen headingRef={headingRef} icon="circle-check" tone="success" title={texts.passedTitle} message={texts.passedMessage}>
        <div className="flex w-full flex-col items-start gap-4">
          {score}
          <Button href={certificadoHref(cursoId)} icon="badge-check">
            {texts.viewCertificate}
          </Button>
        </div>
      </StatusScreen>
    );
  }
  if (resultado.debeReverVideo) {
    return (
      <StatusScreen headingRef={headingRef} icon="refresh" tone="neutral" title={texts.exhaustedTitle} message={texts.exhaustedMessage}>
        <div className="flex w-full flex-col items-start gap-4">
          {score}
          <Button href={cursoHref(cursoId)} icon="play">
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
      message={`${formatTemplate(texts.failedMessage, { minima: resultado.notaMinima, total: resultado.total })} ${restantes}`}
    >
      <div className="flex w-full flex-col items-start gap-4">
        {score}
        <Button icon="refresh" onClick={onRetry}>
          {texts.retry}
        </Button>
      </div>
    </StatusScreen>
  );
}

interface QuestionScreenProps {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly intento: IntentoActivo;
  readonly indice: number;
  readonly elegida: string | undefined;
  readonly restored: boolean;
  readonly texts: EvaluacionTexts;
  readonly onChoose: (preguntaId: string, opcionId: string) => void;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
}

function QuestionScreen({ headingRef, intento, indice, elegida, restored, texts, onChoose, onPrevious, onNext }: QuestionScreenProps) {
  const id = useId();
  const pregunta = intento.preguntas[indice];
  if (!pregunta) return null;
  const total = intento.preguntas.length;
  const counter = formatTemplate(texts.questionCounter, { n: indice + 1, total });
  const ultima = indice === total - 1;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <p id={`${id}-counter`} className="font-mono text-xs text-zinc-600 tabular-nums">
            {counter}
          </p>
          <p className="font-mono text-xs text-zinc-500 tabular-nums">
            {formatTemplate(texts.attemptNotice, { n: intento.intentoNumero, max: intento.maxIntentos })}
          </p>
        </div>
        <Progress
          value={((indice + 1) / total) * 100}
          aria-labelledby={`${id}-counter`}
          className="h-1.5 bg-zinc-100 [&>*]:bg-zinc-900 [&>*]:duration-250 motion-reduce:[&>*]:transition-none"
        />
      </div>

      {restored && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-zinc-500">
          <Icon name="undo" className="size-3.5" />
          {texts.draftRestored}
        </p>
      )}

      <fieldset className="flex flex-col gap-3" aria-describedby={`${id}-counter`}>
        <legend className="contents">
          <h2 ref={headingRef} tabIndex={-1} className={cn(headingClass, 'mb-1 text-base sm:text-lg')}>
            {pregunta.enunciado}
          </h2>
        </legend>
        <div className="flex flex-col gap-2">
          {pregunta.opciones.map((opcion) => {
            const checked = elegida === opcion.id;
            return (
              <label
                key={opcion.id}
                className={cn(
                  'flex min-h-12 cursor-pointer items-start gap-3 rounded-lg border bg-white px-3 py-3 text-sm text-zinc-900',
                  'transition-colors duration-150 hover:border-zinc-400 motion-reduce:transition-none',
                  'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900/20 has-[:focus-visible]:ring-offset-2',
                  checked ? 'border-zinc-900 bg-zinc-50' : 'border-zinc-200',
                )}
              >
                <input
                  type="radio"
                  name={`pregunta-${pregunta.id}`}
                  value={opcion.id}
                  checked={checked}
                  onChange={() => onChoose(pregunta.id, opcion.id)}
                  className="mt-0.5 size-4 shrink-0 accent-zinc-900 focus:outline-none"
                />
                <span className="text-pretty">{opcion.texto}</span>
              </label>
            );
          })}
        </div>
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
        <Button variant="outline" icon="arrow-left" onClick={onPrevious} disabled={indice === 0}>
          {texts.previous}
        </Button>
        <div className="flex items-center gap-3">
          {!elegida && <p className="hidden text-xs text-zinc-500 sm:block">{texts.answerToContinue}</p>}
          <Button
            icon={ultima ? 'clipboard' : 'arrow-right'}
            iconPosition={ultima ? 'start' : 'end'}
            onClick={onNext}
            disabled={!elegida}
            aria-describedby={!elegida ? `${id}-hint` : undefined}
          >
            {ultima ? texts.review : texts.next}
          </Button>
          <span id={`${id}-hint`} className="sr-only">
            {texts.answerToContinue}
          </span>
        </div>
      </div>
    </div>
  );
}

interface SummaryScreenProps {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly intento: IntentoActivo;
  readonly respuestas: Readonly<Record<string, string>>;
  readonly texts: EvaluacionTexts;
  readonly submitting: boolean;
  readonly submitError: string | null;
  readonly onChange: (indice: number) => void;
  readonly onSubmit: () => void;
}

function SummaryScreen({ headingRef, intento, respuestas, texts, submitting, submitError, onChange, onSubmit }: SummaryScreenProps) {
  const pendientes = intento.preguntas.filter((p) => !respuestas[p.id]).length;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
            {texts.summaryTitle}
          </h2>
          <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 font-mono text-xs text-amber-800 tabular-nums">
            {formatTemplate(texts.attemptNotice, { n: intento.intentoNumero, max: intento.maxIntentos })}
          </span>
        </div>
        <p className="text-sm text-pretty text-zinc-600">{texts.summaryIntro}</p>
      </div>

      <ol className="flex flex-col divide-y divide-zinc-100 rounded-lg border border-zinc-200">
        {intento.preguntas.map((pregunta, i) => {
          const opcion = pregunta.opciones.find((o) => o.id === respuestas[pregunta.id]);
          return (
            <li key={pregunta.id} className="flex items-start justify-between gap-3 px-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-pretty text-zinc-900">
                  <span className="font-mono text-zinc-500 tabular-nums">{i + 1}. </span>
                  {pregunta.enunciado}
                </p>
                <p className={cn('mt-1 text-xs text-pretty', opcion ? 'text-zinc-600' : 'font-medium text-red-700')}>
                  {opcion?.texto ?? texts.unanswered}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onChange(i)} disabled={submitting} aria-label={`${texts.change}: ${i + 1}`}>
                {texts.change}
              </Button>
            </li>
          );
        })}
      </ol>

      <p role="alert" className={cn('text-sm text-red-700', !submitError && 'sr-only')}>
        {submitError}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
        <Button variant="outline" icon="arrow-left" onClick={() => onChange(intento.preguntas.length - 1)} disabled={submitting}>
          {texts.previous}
        </Button>
        <Button icon="check" onClick={onSubmit} disabled={pendientes > 0 || submitting} aria-disabled={pendientes > 0 || submitting}>
          {submitting ? texts.submitting : texts.submit}
        </Button>
      </div>
    </div>
  );
}
