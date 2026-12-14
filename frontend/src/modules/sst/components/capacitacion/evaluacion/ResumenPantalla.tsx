import type { IntentoActivo } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { respuestaCompleta, resumenRespuesta, type RespuestaUi } from '@modules/sst/lib/evaluacion';
import { formatTemplate } from '@modules/sst/services/progress';
import { headingClass, type EvaluacionTexts, type HeadingRef } from './Pantallas';

export interface SummaryScreenProps {
  readonly headingRef: HeadingRef;
  readonly intento: IntentoActivo;
  readonly respuestas: Readonly<Record<string, RespuestaUi>>;
  readonly texts: EvaluacionTexts;
  readonly submitting: boolean;
  readonly submitError: string | null;
  readonly onChange: (indice: number) => void;
  readonly onSubmit: () => void;
}

/** Resumen antes de enviar: cada respuesta con "Cambiar" y el envío (solo con todas respondidas). */
export function SummaryScreen({ headingRef, intento, respuestas, texts, submitting, submitError, onChange, onSubmit }: SummaryScreenProps) {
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
                <p className={cn('mt-1 text-xs text-pretty break-words', resumen ? 'text-ink-secondary' : 'font-medium text-danger')}>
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
        <Button
          icon="check"
          onClick={onSubmit}
          cargando={submitting}
          disabled={pendientes > 0}
          aria-disabled={pendientes > 0 || submitting}
        >
          {submitting ? texts.submitting : texts.submit}
        </Button>
      </div>
    </div>
  );
}
