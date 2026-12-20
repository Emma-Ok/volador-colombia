import { useId } from 'react';
import type { IntentoActivo, PreguntaPublica } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { Progress } from '@core/ui/primitives/progress';
import { progressFill, progressTrack } from '@core/ui/tokens';
import { respuestaCompleta, type RespuestaUi } from '@modules/sst/lib/evaluacion';
import { formatTemplate } from '@modules/sst/services/progress';
import { RespuestaCampo } from './RespuestaCampo';
import { headingClass, type EvaluacionTexts, type HeadingRef } from './Pantallas';

export interface QuestionScreenProps {
  readonly headingRef: HeadingRef;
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

/** Qué falta para continuar, según el tipo de pregunta. */
function textoFalta(pregunta: PreguntaPublica, texts: EvaluacionTexts): string {
  if (pregunta.tipo === 'abierta') return texts.answerToContinueOpen;
  if (pregunta.tipo === 'unica') return texts.answerToContinue;
  return texts.answerToContinueMany;
}

/** «Elige N de cada grupo» (o, si los grupos piden cantidades distintas, que mire cada uno). */
function instruccionGrupos(pregunta: PreguntaPublica, texts: EvaluacionTexts): string {
  const cantidades = new Set((pregunta.grupos ?? []).map((g) => g.seleccionar));
  const [n] = [...cantidades];
  return cantidades.size === 1 && n !== undefined ? formatTemplate(texts.selectPerGroup, { n }) : texts.selectPerGroupMixed;
}

/** Una pregunta por pantalla: contador, barra de avance, enunciado, campo y Anterior / Siguiente. */
export function QuestionScreen({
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

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-3">
          <p id={`${id}-counter`} className="font-mono text-xs text-ink-secondary tabular-nums">
            {formatTemplate(texts.questionCounter, { n: indice + 1, total })}
          </p>
          <p className="font-mono text-xs text-ink-subtle tabular-nums">
            {formatTemplate(texts.attemptNotice, { n: intento.intentoNumero, max: intento.maxIntentos })}
          </p>
        </div>
        <Progress value={((indice + 1) / total) * 100} aria-labelledby={`${id}-counter`} className={cn(progressTrack, progressFill)} />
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
        <AyudaPregunta id={`${id}-ayuda`} pregunta={pregunta} texts={texts} />
        <RespuestaCampo pregunta={pregunta} respuesta={respuesta} texts={texts} onChoose={onChoose} onWrite={onWrite} />
      </fieldset>

      <NavegacionPregunta
        hintId={`${id}-hint`}
        primera={indice === 0}
        ultima={indice === total - 1}
        completa={respuestaCompleta(pregunta, respuesta)}
        falta={textoFalta(pregunta, texts)}
        texts={texts}
        onPrevious={onPrevious}
        onNext={onNext}
      />
    </div>
  );
}

function AyudaPregunta({
  id,
  pregunta,
  texts,
}: {
  readonly id: string;
  readonly pregunta: PreguntaPublica;
  readonly texts: EvaluacionTexts;
}) {
  return (
    <div id={id} className="-mt-2 flex flex-col gap-1 text-sm text-pretty text-ink-secondary">
      {pregunta.ayuda && <p>{pregunta.ayuda}</p>}
      {pregunta.tipo === 'multiple_n' && pregunta.seleccionar !== null && (
        <p className="font-medium text-zinc-700">{formatTemplate(texts.selectN, { n: pregunta.seleccionar })}</p>
      )}
      {pregunta.tipo === 'multiple_exacta' && <p className="font-medium text-zinc-700">{texts.selectMany}</p>}
      {pregunta.tipo === 'grupos' && <p className="font-medium text-zinc-700">{instruccionGrupos(pregunta, texts)}</p>}
      {!pregunta.califica && (
        <p className="flex items-center gap-1.5 text-xs text-ink-subtle">
          <Icon name="eye" className="size-3.5" />
          {texts.notGraded}
        </p>
      )}
    </div>
  );
}

interface NavegacionProps {
  readonly hintId: string;
  readonly primera: boolean;
  readonly ultima: boolean;
  readonly completa: boolean;
  readonly falta: string;
  readonly texts: EvaluacionTexts;
  readonly onPrevious: () => void;
  readonly onNext: () => void;
}

function NavegacionPregunta({ hintId, primera, ultima, completa, falta, texts, onPrevious, onNext }: NavegacionProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
      <Button variant="outline" icon="arrow-left" onClick={onPrevious} disabled={primera}>
        {texts.previous}
      </Button>
      <div className="flex items-center gap-3">
        {!completa && <p className="hidden text-xs text-ink-subtle sm:block">{falta}</p>}
        <Button
          icon={ultima ? 'clipboard' : 'arrow-right'}
          iconPosition={ultima ? 'start' : 'end'}
          onClick={onNext}
          disabled={!completa}
          aria-describedby={!completa ? hintId : undefined}
        >
          {ultima ? texts.review : texts.next}
        </Button>
        <span id={hintId} className="sr-only">
          {falta}
        </span>
      </div>
    </div>
  );
}
