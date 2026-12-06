import { useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react';
import type { IntentoActivo, PreguntaPublica, ResultadoIntento } from '@volador/shared';
import { MAX_RESPUESTA_ABIERTA } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { Progress } from '@core/ui/primitives/progress';
import { cardSurface, choiceChecked, choiceIdle, fieldControl, focusRing, progressFill, progressTrack } from '@core/ui/tokens';
import type { CapacitacionEvaluacionTexts } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';
import { useEvaluacion } from '@modules/sst/services/useEvaluacion';
import { respuestaCompleta, resumenRespuesta, type RespuestaUi } from '@modules/sst/lib/evaluacion';

export interface EvaluacionWizardProps {
  readonly cursoId: string;
  readonly texts: CapacitacionEvaluacionTexts;
  /** Ingreso (con regreso aquí) y video del curso (al agotar los intentos). */
  readonly hrefs: { readonly login: string; readonly video: string };
  /** Resultado calificado (el recorrido refresca el panel lateral). */
  readonly onResultado?: ((resultado: ResultadoIntento) => void) | undefined;
  /** Siguiente paso del recorrido ("Continuar: …"), visible al aprobar. */
  readonly accion?: ReactNode;
  /** Junto a "Reintentar" al reprobar (en un módulo: "Volver a ver el video"). */
  readonly accionFallo?: ReactNode;
}

type EvaluacionTexts = CapacitacionEvaluacionTexts;

/**
 * Actividad de evaluación del recorrido `/sst`: una pregunta por pantalla con barra de avance, opciones como
 * tarjetas (radios o casillas nativos según el tipo; grupos por obligación; texto en las abiertas), resumen con
 * "Intento n de m", confirmación y resultado con la nota sobre 10 y la escala de desempeño.
 * La calificación la hace el servidor: aquí nunca hay respuestas correctas.
 */
export function EvaluacionWizard({ cursoId, texts, hrefs, onResultado, accion, accionFallo }: EvaluacionWizardProps) {
  const { view, cargar, elegir, escribir, irA, enviar } = useEvaluacion({ cursoId, texts, hrefs, onResultado });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadedOnce = useRef(false);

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


  return (
    <div className="flex flex-col gap-5 sm:gap-6">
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
            <Button href={hrefs.video} icon="play">
              {texts.backToVideo}
            </Button>
          </StatusScreen>
        )}

        {view.kind === 'result' && (
          <ResultScreen
            headingRef={headingRef}
            resultado={view.resultado}
            videoHref={hrefs.video}
            texts={texts}
            accion={accion}
            accionFallo={accionFallo}
            onRetry={() => void cargar()}
          />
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
              respuesta={view.respuestas[view.intento.preguntas[view.indice]?.id ?? '']}
              restored={view.restored}
              texts={texts}
              onChoose={elegir}
              onWrite={escribir}
              onPrevious={() => irA(Math.max(0, (view.indice ?? 0) - 1))}
              onNext={() => irA((view.indice ?? 0) + 1 < view.intento.preguntas.length ? (view.indice ?? 0) + 1 : null)}
            />
          ))}
      </section>

      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{texts.confirmTitle}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{texts.confirmMessage}</DialogDescription>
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

const headingClass = cn('text-lg font-semibold text-balance text-ink outline-none', focusRing, 'rounded-md');

function LoadingSkeleton({ label }: { readonly label: string }) {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      <div className="h-2 w-full rounded-full bg-surface-muted" />
      <div className="h-6 w-3/4 rounded-md bg-surface-muted motion-safe:animate-pulse" />
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="h-12 w-full rounded-lg border border-line bg-surface-subtle" />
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
  success: 'border-success-line bg-success-soft text-success',
  danger: 'border-danger-line bg-danger-soft text-danger',
  neutral: 'border-line bg-surface-subtle text-ink-secondary',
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
        {message && <p className="text-sm text-pretty text-ink-secondary">{message}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

interface ResultScreenProps {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly resultado: ResultadoIntento;
  readonly videoHref: string;
  readonly texts: EvaluacionTexts;
  readonly accion?: ReactNode;
  readonly accionFallo?: ReactNode;
  readonly onRetry: () => void;
}

function ResultScreen({ headingRef, resultado, videoHref, texts, accion, accionFallo, onRetry }: ResultScreenProps) {
  const notaTexto = resultado.nota.toLocaleString('es-CO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const score = (
    <div className="flex flex-col gap-1.5" data-resultado-desempeno={resultado.desempeno}>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-sm text-ink tabular-nums">
        <span>{formatTemplate(texts.score, { puntaje: resultado.puntaje, total: resultado.total })}</span>
        <span>{formatTemplate(texts.grade, { nota: notaTexto })}</span>
      </p>
      <p className="text-sm text-ink-secondary">
        {texts.desempenoLabel}:{' '}
        <span
          className={cn(
            'rounded-md border px-2 py-0.5 text-xs font-medium',
            resultado.desempeno === 'alto'
              ? 'border-success-line bg-success-soft text-emerald-800'
              : resultado.desempeno === 'bueno'
                ? 'border-line bg-surface-subtle text-zinc-700'
                : 'border-danger-line bg-danger-soft text-danger',
          )}
        >
          {texts.desempenos[resultado.desempeno]}
        </span>
      </p>
      {resultado.pendientesRevision > 0 && (
        <p className="text-xs text-ink-subtle">
          {resultado.pendientesRevision === 1
            ? texts.pendingReviewOne
            : formatTemplate(texts.pendingReview, { n: resultado.pendientesRevision })}
        </p>
      )}
    </div>
  );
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
      message={`${formatTemplate(texts.failedMessage, { minima: resultado.notaMinima, total: resultado.total })} ${restantes}`}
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

interface QuestionScreenProps {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly intento: IntentoActivo;
  readonly indice: number;
  readonly respuesta: RespuestaUi | undefined;
  readonly restored: boolean;
  readonly texts: EvaluacionTexts;
  readonly onChoose: (preguntaId: string, opcionId: string, grupoId?: string) => void;
  readonly onWrite: (preguntaId: string, texto: string) => void;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
}

function QuestionScreen({
  headingRef,
  intento,
  indice,
  respuesta,
  restored,
  texts,
  onChoose,
  onWrite,
  onPrevious,
  onNext,
}: QuestionScreenProps) {
  const id = useId();
  const pregunta = intento.preguntas[indice];
  if (!pregunta) return null;
  const total = intento.preguntas.length;
  const counter = formatTemplate(texts.questionCounter, { n: indice + 1, total });
  const ultima = indice === total - 1;
  const completa = respuestaCompleta(pregunta, respuesta);
  const falta =
    pregunta.tipo === 'abierta' ? texts.answerToContinueOpen : pregunta.tipo === 'unica' ? texts.answerToContinue : texts.answerToContinueMany;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <p id={`${id}-counter`} className="font-mono text-xs text-ink-secondary tabular-nums">
            {counter}
          </p>
          <p className="font-mono text-xs text-ink-subtle tabular-nums">
            {formatTemplate(texts.attemptNotice, { n: intento.intentoNumero, max: intento.maxIntentos })}
          </p>
        </div>
        <Progress
          value={((indice + 1) / total) * 100}
          aria-labelledby={`${id}-counter`}
          className={cn(progressTrack, progressFill)}
        />
      </div>

      {restored && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-ink-subtle">
          <Icon name="undo" className="size-3.5" />
          {texts.draftRestored}
        </p>
      )}

      <fieldset className="flex flex-col gap-3" aria-describedby={`${id}-counter ${id}-ayuda`}>
        <legend className="contents">
          <h2 ref={headingRef} tabIndex={-1} className={cn(headingClass, 'mb-1 text-base sm:text-lg')}>
            {pregunta.enunciado}
          </h2>
        </legend>
        <div id={`${id}-ayuda`} className="-mt-2 flex flex-col gap-1 text-sm text-pretty text-ink-secondary">
          {pregunta.ayuda && <p>{pregunta.ayuda}</p>}
          {pregunta.tipo === 'multiple_n' && pregunta.seleccionar !== null && (
            <p className="font-medium text-zinc-700">{formatTemplate(texts.selectN, { n: pregunta.seleccionar })}</p>
          )}
          {pregunta.tipo === 'multiple_exacta' && <p className="font-medium text-zinc-700">{texts.selectMany}</p>}
          {!pregunta.califica && (
            <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
              <Icon name="eye" className="size-3.5" />
              {texts.notGraded}
            </p>
          )}
        </div>
        <RespuestaCampo pregunta={pregunta} respuesta={respuesta} texts={texts} onChoose={onChoose} onWrite={onWrite} />
      </fieldset>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
        <Button variant="outline" icon="arrow-left" onClick={onPrevious} disabled={indice === 0}>
          {texts.previous}
        </Button>
        <div className="flex items-center gap-3">
          {!completa && <p className="hidden text-xs text-ink-subtle sm:block">{falta}</p>}
          <Button
            icon={ultima ? 'clipboard' : 'arrow-right'}
            iconPosition={ultima ? 'start' : 'end'}
            onClick={onNext}
            disabled={!completa}
            aria-describedby={!completa ? `${id}-hint` : undefined}
          >
            {ultima ? texts.review : texts.next}
          </Button>
          <span id={`${id}-hint`} className="sr-only">
            {falta}
          </span>
        </div>
      </div>
    </div>
  );
}

interface SummaryScreenProps {
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly intento: IntentoActivo;
  readonly respuestas: Readonly<Record<string, RespuestaUi>>;
  readonly texts: EvaluacionTexts;
  readonly submitting: boolean;
  readonly submitError: string | null;
  readonly onChange: (indice: number) => void;
  readonly onSubmit: () => void;
}

function SummaryScreen({ headingRef, intento, respuestas, texts, submitting, submitError, onChange, onSubmit }: SummaryScreenProps) {
  const pendientes = intento.preguntas.filter((p) => !respuestaCompleta(p, respuestas[p.id])).length;
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
            {texts.summaryTitle}
          </h2>
          <span className="rounded-md border border-warning-line bg-warning-soft px-2 py-0.5 font-mono text-xs text-warning tabular-nums">
            {formatTemplate(texts.attemptNotice, { n: intento.intentoNumero, max: intento.maxIntentos })}
          </span>
        </div>
        <p className="text-sm text-pretty text-ink-secondary">{texts.summaryIntro}</p>
      </div>

      <ol className="flex flex-col divide-y divide-line-soft rounded-lg border border-line">
        {intento.preguntas.map((pregunta, i) => {
          const resumen = resumenRespuesta(pregunta, respuestas[pregunta.id]);
          return (
            <li key={pregunta.id} className="flex items-start justify-between gap-3 px-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium text-pretty text-ink">
                  <span className="font-mono text-ink-subtle tabular-nums">{i + 1}. </span>
                  {pregunta.enunciado}
                </p>
                <p className={cn('mt-1 line-clamp-3 text-xs text-pretty', resumen ? 'text-ink-secondary' : 'font-medium text-danger')}>
                  {resumen ?? texts.unanswered}
                </p>
              </div>
              <Button variant="ghost" size="sm" onClick={() => onChange(i)} disabled={submitting} aria-label={`${texts.change}: ${i + 1}`}>
                {texts.change}
              </Button>
            </li>
          );
        })}
      </ol>

      <p role="alert" className={cn('text-sm text-danger', !submitError && 'sr-only')}>
        {submitError}
      </p>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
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

// ── Campos de respuesta según el tipo ───────────────────────────────────────────────────────────────────────

const opcionClass = (checked: boolean, disabled = false) =>
  cn(
    'flex min-h-12 items-start gap-3 rounded-lg border bg-surface px-3 py-3 text-sm text-ink',
    'transition-colors duration-150 motion-reduce:transition-none',
    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
    checked ? choiceChecked : choiceIdle,
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
  );

interface RespuestaCampoProps {
  readonly pregunta: PreguntaPublica;
  readonly respuesta: RespuestaUi | undefined;
  readonly texts: EvaluacionTexts;
  readonly onChoose: (preguntaId: string, opcionId: string, grupoId?: string) => void;
  readonly onWrite: (preguntaId: string, texto: string) => void;
}

function RespuestaCampo({ pregunta, respuesta, texts, onChoose, onWrite }: RespuestaCampoProps) {
  const id = useId();
  if (pregunta.tipo === 'abierta') {
    return (
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-texto`} className="text-sm font-medium text-ink">
          {texts.openLabel}
        </label>
        <textarea
          id={`${id}-texto`}
          rows={4}
          maxLength={MAX_RESPUESTA_ABIERTA}
          value={respuesta?.texto ?? ''}
          placeholder={texts.openPlaceholder}
          onChange={(e) => onWrite(pregunta.id, e.target.value)}
          className={cn(fieldControl, 'py-2')}
        />
      </div>
    );
  }

  if (pregunta.tipo === 'grupos') {
    return (
      <div className="flex flex-col gap-4">
        {(pregunta.grupos ?? []).map((grupo) => {
          const propias = respuesta?.grupos?.[grupo.id] ?? [];
          const unica = grupo.seleccionar === 1;
          return (
            <fieldset key={grupo.id} className="flex flex-col gap-2" data-grupo={grupo.id}>
              <legend className="mb-1 flex w-full items-baseline justify-between gap-2 text-sm font-medium text-ink">
                <span>{grupo.titulo}</span>
                {!unica && (
                  <span className="font-mono text-xs text-ink-subtle tabular-nums">
                    {formatTemplate(texts.selectedCount, { n: propias.length, total: grupo.seleccionar })}
                  </span>
                )}
              </legend>
              {pregunta.opciones.map((opcion) => {
                const checked = propias.includes(opcion.id);
                return (
                  <label key={opcion.id} className={opcionClass(checked)}>
                    <input
                      type={unica ? 'radio' : 'checkbox'}
                      name={`pregunta-${pregunta.id}-${grupo.id}`}
                      value={opcion.id}
                      checked={checked}
                      onChange={() => onChoose(pregunta.id, opcion.id, grupo.id)}
                      className="mt-0.5 size-4 shrink-0 accent-zinc-900 focus:outline-none"
                    />
                    <span className="text-pretty">{opcion.texto}</span>
                  </label>
                );
              })}
            </fieldset>
          );
        })}
      </div>
    );
  }

  const ids = respuesta?.opcionIds ?? [];
  const multiple = pregunta.tipo !== 'unica';
  const limite = pregunta.tipo === 'multiple_n' ? (pregunta.seleccionar ?? 1) : null;
  const lleno = limite !== null && ids.length >= limite;
  return (
    <div className="flex flex-col gap-2">
      {limite !== null && (
        <p className="font-mono text-xs text-ink-subtle tabular-nums" aria-live="polite">
          {formatTemplate(texts.selectedCount, { n: ids.length, total: limite })}
        </p>
      )}
      {pregunta.opciones.map((opcion) => {
        const checked = ids.includes(opcion.id);
        // multiple_n lleno: las demás se atenúan hasta desmarcar una.
        const disabled = lleno && !checked;
        return (
          <label key={opcion.id} className={opcionClass(checked, disabled)}>
            <input
              type={multiple ? 'checkbox' : 'radio'}
              name={`pregunta-${pregunta.id}`}
              value={opcion.id}
              checked={checked}
              disabled={disabled}
              onChange={() => onChoose(pregunta.id, opcion.id)}
              className="mt-0.5 size-4 shrink-0 accent-zinc-900 focus:outline-none"
            />
            <span className="text-pretty">{opcion.texto}</span>
          </label>
        );
      })}
    </div>
  );
}
