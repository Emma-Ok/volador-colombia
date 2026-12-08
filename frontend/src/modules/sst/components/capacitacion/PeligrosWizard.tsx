import { type ReactNode, type RefObject, useEffect, useId, useRef, useState } from 'react';
import type { PeligroCatalogo, RegistroPeligrosResultado } from '@volador/shared';
import { LIMITES_PELIGROS } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { Progress } from '@core/ui/primitives/progress';
import { cardSurface, focusRing, progressFill, progressTrack } from '@core/ui/tokens';
import type { CapacitacionPeligrosTexts } from '@modules/sst/domain/types';
import type { PeligrosDraft } from '@modules/sst/services/peligrosDraft';
import { formatTemplate } from '@modules/sst/services/progress';
import { faltantes, PARTES, usePeligros } from '@modules/sst/services/usePeligros';
import { sinConexionContent } from '@modules/sst/data/sinConexion.data';
import { CatalogoChips, DetallePeligro, Resumen, TextField } from '@modules/sst/components/capacitacion/peligros/PeligrosPiezas';

export interface PeligrosWizardProps {
  readonly cursoId: string;
  /** Catálogo GTC 45 activo, cargado por la página (SSR). */
  readonly catalogo: readonly PeligroCatalogo[];
  readonly texts: CapacitacionPeligrosTexts;
  /** Ingreso (con regreso aquí) si la sesión vence. */
  readonly loginHref: string;
  /** Identificación guardada (el recorrido refresca el panel lateral). */
  readonly onRegistrado?: ((resultado: RegistroPeligrosResultado) => void) | undefined;
  /** Siguiente paso del recorrido ("Continuar: …" o el certificado), visible al terminar. */
  readonly accion?: ReactNode;
}

/** Sin señal: la identificación espera la red en la cola. */
function AvisoEnCola({ visible }: { readonly visible: boolean }) {
  if (!visible) return null;
  return (
    <p role="status" className="rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-sm text-warning" data-en-cola>
      {sinConexionContent.enCola}
    </p>
  );
}

/**
 * Actividad de identificación de peligros del recorrido `/sst`: una parte por pantalla —lugar, peligros (chips por
 * categoría GTC 45), detalle de cada peligro (nivel, descripción y control) y resumen con observaciones— y envío
 * único con confirmación.
 */
export function PeligrosWizard({ cursoId, catalogo, texts, loginHref, onRegistrado, accion }: PeligrosWizardProps) {
  const peligros = usePeligros({ cursoId, catalogo, texts, loginHref, onRegistrado });
  const { draft, restored, submitting, submitError, done, enCola, bloqueado, cambiar, alternar, cambiarItem, irA, enviar } = peligros;
  const [confirmOpen, setConfirmOpen] = useState(false);
  const id = useId();

  const parte = PARTES[draft.parte] ?? 'lugar';
  const falta = faltantes(draft);
  const porId = new Map(catalogo.map((p) => [p.id, p]));

  // Foco al título de cada parte nueva (no en la primera pantalla al abrir la página).
  const headingRef = useFocoAlCambiar(done ? 'done' : parte);

  const { intentoAvanzar, avanzar, retroceder } = useAvance(draft.parte, falta[parte], irA);

  const avisoId = `${id}-aviso`;
  const aviso = avisoDe(parte, texts);
  const mostrarAviso = intentoAvanzar && falta[parte];

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      {!done && draft.parte === 0 && <p className="text-sm text-pretty text-ink-secondary">{texts.intro}</p>}

      <section aria-live="polite" className={cn(cardSurface, 'p-4 sm:p-6')}>
        {done ? (
          <Terminado texts={texts} headingRef={headingRef} accion={accion} />
        ) : (
          <div className="flex flex-col gap-5">
            <EncabezadoParte
              id={id}
              numero={draft.parte}
              titulo={texts.parts[parte]}
              restored={restored}
              texts={texts}
              headingRef={headingRef}
            />

            <ParteActual
              parte={parte}
              draft={draft}
              catalogo={catalogo}
              porId={porId}
              texts={texts}
              intentoAvanzar={intentoAvanzar}
              submitting={submitting}
              acciones={{ cambiar, alternar, cambiarItem, irA }}
            />

            <AvisoEnCola visible={enCola} />

            <p id={avisoId} role="alert" className={cn('text-sm text-danger', !mostrarAviso && !submitError && 'sr-only')}>
              {submitError ?? (mostrarAviso ? aviso : '')}
            </p>

            <Navegacion
              texts={texts}
              parte={parte}
              primera={draft.parte === 0}
              submitting={bloqueado}
              avisoId={falta[parte] ? avisoId : undefined}
              onAnterior={retroceder}
              onSiguiente={avanzar}
              onEnviar={() => setConfirmOpen(true)}
            />
          </div>
        )}
      </section>

      <ConfirmarEnvio
        open={confirmOpen}
        texts={texts}
        onOpenChange={setConfirmOpen}
        onConfirmar={() => {
          setConfirmOpen(false);
          void enviar();
        }}
      />
    </div>
  );
}

const headingClass = cn('rounded-md text-lg font-semibold text-balance text-ink outline-none', focusRing);

type Parte = (typeof PARTES)[number];

interface EncabezadoParteProps {
  readonly id: string;
  readonly numero: number;
  readonly titulo: string;
  readonly restored: boolean;
  readonly texts: CapacitacionPeligrosTexts;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
}

/** Parte N de 4 con su barra, el título (recibe el foco al cambiar de parte) y el aviso de borrador recuperado. */
function EncabezadoParte({ id, numero, titulo, restored, texts, headingRef }: EncabezadoParteProps) {
  const counterId = `${id}-counter`;
  return (
    <>
      <div className="flex flex-col gap-2">
        <p id={counterId} className="font-mono text-xs text-ink-secondary tabular-nums">
          {formatTemplate(texts.partCounter, { n: numero + 1, total: PARTES.length })}
        </p>
        <Progress value={((numero + 1) / PARTES.length) * 100} aria-labelledby={counterId} className={cn(progressTrack, progressFill)} />
      </div>

      <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
        {titulo}
      </h2>

      {restored && (
        <p role="status" className="-mt-2 flex items-center gap-1.5 text-xs text-ink-subtle">
          <Icon name="undo" className="size-3.5" />
          {texts.draftRestored}
        </p>
      )}
    </>
  );
}

/** Siguiente (si a la parte no le falta nada; si no, marca el intento para mostrar el aviso) y Anterior. */
function useAvance(actual: number, falta: boolean, irA: (parte: number) => void) {
  const [intentoAvanzar, setIntentoAvanzar] = useState(false);
  const avanzar = () => {
    if (falta) {
      setIntentoAvanzar(true);
      return;
    }
    setIntentoAvanzar(false);
    irA(actual + 1);
  };
  const retroceder = () => {
    setIntentoAvanzar(false);
    irA(actual - 1);
  };
  return { intentoAvanzar, avanzar, retroceder };
}

/** Ref del título: recibe el foco cada vez que cambia `clave` (no al montar). */
function useFocoAlCambiar(clave: string) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const primera = useRef(true);
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [clave]);
  return headingRef;
}

function avisoDe(parte: Parte, texts: CapacitacionPeligrosTexts): string {
  if (parte === 'peligros') return texts.selectAtLeastOne;
  if (parte === 'detalle') return texts.nivelPendiente;
  return parte === 'lugar' ? texts.required : '';
}

/** Pantalla final: identificación registrada y el siguiente paso del recorrido. */
function Terminado({
  texts,
  headingRef,
  accion,
}: {
  readonly texts: CapacitacionPeligrosTexts;
  readonly headingRef: RefObject<HTMLHeadingElement | null>;
  readonly accion: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-4">
      <span className="flex size-9 items-center justify-center rounded-lg border border-success-line bg-success-soft text-success">
        <Icon name="circle-check" className="size-5" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
          {texts.doneTitle}
        </h2>
        <p className="text-sm text-pretty text-ink-secondary">{texts.doneMessage}</p>
      </div>
      {accion}
    </div>
  );
}

interface ParteActualProps {
  readonly parte: Parte;
  readonly draft: PeligrosDraft;
  readonly catalogo: readonly PeligroCatalogo[];
  readonly porId: ReadonlyMap<string, PeligroCatalogo>;
  readonly texts: CapacitacionPeligrosTexts;
  readonly intentoAvanzar: boolean;
  readonly submitting: boolean;
  readonly acciones: Pick<ReturnType<typeof usePeligros>, 'cambiar' | 'alternar' | 'cambiarItem' | 'irA'>;
}

/** Lugar, peligros (chips por categoría), detalle de cada peligro o resumen con observaciones. */
function ParteActual({ parte, draft, catalogo, porId, texts, intentoAvanzar, submitting, acciones }: ParteActualProps) {
  const { cambiar, alternar, cambiarItem, irA } = acciones;
  return (
    <>
      {parte === 'lugar' && (
        <div className="flex flex-col gap-4">
          <TextField
            label={texts.areaLabel}
            hint={texts.areaHint}
            value={draft.area}
            maxLength={LIMITES_PELIGROS.area}
            invalid={intentoAvanzar && draft.area.trim() === ''}
            error={texts.required}
            onChange={(area) => cambiar({ area })}
            autoComplete="off"
          />
          <TextField
            label={texts.actividadLabel}
            hint={texts.actividadHint}
            value={draft.actividad}
            maxLength={LIMITES_PELIGROS.actividad}
            invalid={intentoAvanzar && draft.actividad.trim() === ''}
            error={texts.required}
            onChange={(actividad) => cambiar({ actividad })}
            autoComplete="off"
          />
        </div>
      )}

      {parte === 'peligros' && <CatalogoChips catalogo={catalogo} seleccion={draft.seleccion} texts={texts} onToggle={alternar} />}

      {parte === 'detalle' && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-pretty text-ink-secondary">{texts.detalleIntro}</p>
          <ol className="flex flex-col gap-3">
            {draft.seleccion.map((peligroId) => {
              const peligro = porId.get(peligroId);
              const item = draft.items[peligroId];
              if (!peligro || !item) return null;
              return (
                <DetallePeligro
                  key={peligroId}
                  peligro={peligro}
                  item={item}
                  texts={texts}
                  marcarFaltante={intentoAvanzar && !item.nivel}
                  onChange={(cambio) => cambiarItem(peligroId, cambio)}
                />
              );
            })}
          </ol>
        </div>
      )}

      {parte === 'resumen' && (
        <Resumen
          draft={draft}
          porId={porId}
          texts={texts}
          disabled={submitting}
          onEdit={(n) => irA(n)}
          onObservaciones={(observaciones) => cambiar({ observaciones })}
        />
      )}
    </>
  );
}

interface NavegacionProps {
  readonly texts: CapacitacionPeligrosTexts;
  readonly parte: Parte;
  readonly primera: boolean;
  readonly submitting: boolean;
  readonly avisoId: string | undefined;
  readonly onAnterior: () => void;
  readonly onSiguiente: () => void;
  readonly onEnviar: () => void;
}

/** Anterior y Siguiente (o Enviar en el resumen). */
function Navegacion({ texts, parte, primera, submitting, avisoId, onAnterior, onSiguiente, onEnviar }: NavegacionProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line-soft pt-4">
      <Button variant="outline" icon="arrow-left" onClick={onAnterior} disabled={primera || submitting}>
        {texts.previous}
      </Button>
      {parte === 'resumen' ? (
        <Button icon="check" onClick={onEnviar} disabled={submitting} aria-disabled={submitting}>
          {submitting ? texts.submitting : texts.submit}
        </Button>
      ) : (
        <Button icon="arrow-right" iconPosition="end" onClick={onSiguiente} aria-describedby={avisoId}>
          {texts.next}
        </Button>
      )}
    </div>
  );
}

interface ConfirmarEnvioProps {
  readonly open: boolean;
  readonly texts: CapacitacionPeligrosTexts;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirmar: () => void;
}

/** Confirmación del envío (es único: no se puede cambiar después). */
function ConfirmarEnvio({ open, texts, onOpenChange, onConfirmar }: ConfirmarEnvioProps) {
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
          <Button icon="check" onClick={onConfirmar}>
            {texts.confirmSubmit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
