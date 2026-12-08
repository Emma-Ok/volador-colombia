import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ResultadoIntento } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { cardSurface } from '@core/ui/tokens';
import type { CapacitacionEvaluacionTexts } from '@modules/sst/domain/types';
import { useEvaluacion, type EvaluacionView } from '@modules/sst/services/useEvaluacion';
import { LoadingSkeleton, ResultScreen, StatusScreen, type HeadingRef } from './evaluacion/Pantallas';
import { QuestionScreen } from './evaluacion/PreguntaPantalla';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import { SummaryScreen } from './evaluacion/ResumenPantalla';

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

/** Clave de la pantalla actual (pregunta n, resumen, resultado…) para mover el foco al cambiar. */
function clavePantalla(view: EvaluacionView): string {
  if (view.kind === 'answering') return `q-${view.indice ?? 'resumen'}`;
  return view.kind;
}

/**
 * Foco al título de cada pantalla nueva (pregunta, resumen o resultado) para teclado y lector de pantalla, salvo en
 * la primera pantalla tras abrir la página (el foco queda donde lo deja el navegador).
 */
function useFocoPantalla(screenKey: string): HeadingRef {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadedOnce = useRef(false);
  const previousKey = useRef('initial');
  useEffect(() => {
    const anterior = previousKey.current;
    previousKey.current = screenKey;
    if (screenKey === 'loading') return;
    const primeraPantalla = !loadedOnce.current && (anterior === 'initial' || anterior === 'loading');
    loadedOnce.current = true;
    if (!primeraPantalla) headingRef.current?.focus();
  }, [screenKey]);
  return headingRef;
}

/**
 * Actividad de evaluación del recorrido `/sst`: una pregunta por pantalla con barra de avance, opciones como
 * tarjetas (radios o casillas nativos según el tipo; grupos por obligación; texto en las abiertas), resumen con
 * "Intento n de m", confirmación y resultado con la nota sobre 10 y la escala de desempeño.
 * La calificación la hace el servidor: aquí nunca hay respuestas correctas.
 */
export function EvaluacionWizard({ cursoId, texts, hrefs, onResultado, accion, accionFallo }: EvaluacionWizardProps) {
  const evaluacion = useEvaluacion({ cursoId, texts, hrefs, onResultado });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const headingRef = useFocoPantalla(clavePantalla(evaluacion.view));

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <section aria-live="polite" aria-busy={evaluacion.view.kind === 'loading'} className={cn(cardSurface, 'p-4 sm:p-6')}>
        <PantallaActual
          evaluacion={evaluacion}
          headingRef={headingRef}
          texts={texts}
          hrefs={hrefs}
          accion={accion}
          accionFallo={accionFallo}
          onConfirmar={() => setConfirmOpen(true)}
        />
      </section>
      <ConfirmarEnvio
        open={confirmOpen}
        texts={texts}
        onOpenChange={setConfirmOpen}
        onEnviar={() => {
          setConfirmOpen(false);
          void evaluacion.enviar();
        }}
      />
    </div>
  );
}

interface PantallaActualProps extends Pick<EvaluacionWizardProps, 'texts' | 'hrefs' | 'accion' | 'accionFallo'> {
  readonly evaluacion: ReturnType<typeof useEvaluacion>;
  readonly headingRef: HeadingRef;
  readonly onConfirmar: () => void;
}

function PantallaActual({ evaluacion, headingRef, texts, hrefs, accion, accionFallo, onConfirmar }: PantallaActualProps) {
  const { view, cargar, elegir, escribir, irA } = evaluacion;
  if (view.kind === 'loading') return <LoadingSkeleton label={texts.loading} />;
  if (view.kind === 'load-error') {
    return (
      <StatusScreen headingRef={headingRef} icon="alert" tone="danger" title={view.message}>
        <Button variant="outline" icon="refresh" onClick={() => void cargar()}>
          {texts.retryLoad}
        </Button>
      </StatusScreen>
    );
  }
  if (view.kind === 'queued') {
    return <StatusScreen headingRef={headingRef} icon="upload" tone="neutral" title={sinConexionContent.enColaEvaluacion} />;
  }
  if (view.kind === 'exhausted') {
    return (
      <StatusScreen headingRef={headingRef} icon="refresh" tone="neutral" title={texts.exhaustedTitle} message={texts.exhaustedMessage}>
        <Button href={hrefs.video} icon="play">
          {texts.backToVideo}
        </Button>
      </StatusScreen>
    );
  }
  if (view.kind === 'result') {
    return (
      <ResultScreen
        headingRef={headingRef}
        resultado={view.resultado}
        videoHref={hrefs.video}
        texts={texts}
        accion={accion}
        accionFallo={accionFallo}
        onRetry={() => void cargar()}
      />
    );
  }
  if (view.indice === null) {
    return (
      <SummaryScreen
        headingRef={headingRef}
        intento={view.intento}
        respuestas={view.respuestas}
        texts={texts}
        submitting={view.submitting}
        submitError={view.submitError}
        onChange={(indice) => irA(indice)}
        onSubmit={onConfirmar}
      />
    );
  }
  const indice = view.indice;
  const siguiente = indice + 1 < view.intento.preguntas.length ? indice + 1 : null;
  return (
    <QuestionScreen
      headingRef={headingRef}
      intento={view.intento}
      indice={indice}
      respuesta={view.respuestas[view.intento.preguntas[indice]?.id ?? '']}
      restored={view.restored}
      texts={texts}
      onChoose={elegir}
      onWrite={escribir}
      onPrevious={() => irA(Math.max(0, indice - 1))}
      onNext={() => irA(siguiente)}
    />
  );
}

interface ConfirmarEnvioProps {
  readonly open: boolean;
  readonly texts: CapacitacionEvaluacionTexts;
  readonly onOpenChange: (open: boolean) => void;
  readonly onEnviar: () => void;
}

function ConfirmarEnvio({ open, texts, onOpenChange, onEnviar }: ConfirmarEnvioProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{texts.confirmTitle}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{texts.confirmMessage}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {texts.confirmCancel}
          </Button>
          <Button icon="check" onClick={onEnviar}>
            {texts.confirmSubmit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
