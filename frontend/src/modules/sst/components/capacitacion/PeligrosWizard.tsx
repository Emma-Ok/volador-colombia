import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { EstadoCurso, PeligroCatalogo } from '@volador/shared';
import { CATEGORIAS_PELIGRO, LIMITES_PELIGROS, NIVELES_PELIGRO, type NivelPeligro } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { celebrate } from '@core/ui/celebrate';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { Progress } from '@core/ui/primitives/progress';
import { cardSurface, focusRing } from '@core/ui/tokens';
import type { CapacitacionContent, CapacitacionPeligrosTexts } from '@modules/sst/domain/types';
import { CapacitacionStepper } from '@modules/sst/components/capacitacion/CapacitacionStepper';
import { certificadoHref, stepHrefs, stepStates } from '@modules/sst/lib/capacitacion';
import type { PeligroDraftItem, PeligrosDraft } from '@modules/sst/services/peligrosDraft';
import { formatTemplate } from '@modules/sst/services/progress';
import { PARTES, faltantes, usePeligros } from '@modules/sst/services/usePeligros';

export interface PeligrosWizardProps {
  readonly cursoId: string;
  readonly cursoTitulo: string;
  readonly estadoInicial: EstadoCurso;
  /** Catálogo GTC 45 activo, cargado por la página (SSR). */
  readonly catalogo: readonly PeligroCatalogo[];
  readonly content: CapacitacionContent;
}

/** Espera tras guardar antes de abrir el certificado (deja ver la confirmación). */
const REDIRECT_MS = 1400;

/**
 * Paso 3 (isla raíz de `/sst/capacitacion/[cursoId]/peligros`): una parte por pantalla —lugar, peligros (chips
 * por categoría GTC 45), detalle de cada peligro (nivel, descripción y control) y resumen con observaciones— y
 * envío único con confirmación. El servidor guarda, emite el certificado y la isla lleva a `/certificado`.
 */
export function PeligrosWizard({ cursoId, cursoTitulo, estadoInicial, catalogo, content }: PeligrosWizardProps) {
  const texts = content.peligros;
  const { draft, restored, submitting, submitError, done, cambiar, alternar, cambiarItem, irA, enviar } = usePeligros({
    cursoId,
    catalogo,
    texts,
  });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [intentoAvanzar, setIntentoAvanzar] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const primera = useRef(true);
  const id = useId();

  const parte = PARTES[draft.parte] ?? 'lugar';
  const falta = faltantes(draft);
  const porId = new Map(catalogo.map((p) => [p.id, p]));

  // Foco al título de cada parte nueva (no en la primera pantalla al abrir la página).
  const screenKey = done ? 'done' : parte;
  useEffect(() => {
    if (primera.current) {
      primera.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [screenKey]);

  useEffect(() => {
    if (!done) return;
    void celebrate();
    const timer = window.setTimeout(() => window.location.assign(certificadoHref(cursoId)), REDIRECT_MS);
    return () => window.clearTimeout(timer);
  }, [done, cursoId]);

  const estado: EstadoCurso = done
    ? { ...estadoInicial, peligros: 'completada', certificado: 'disponible' }
    : estadoInicial;

  const avanzar = () => {
    if (falta[parte]) {
      setIntentoAvanzar(true);
      return;
    }
    setIntentoAvanzar(false);
    irA(draft.parte + 1);
  };
  const retroceder = () => {
    setIntentoAvanzar(false);
    irA(draft.parte - 1);
  };

  const counterId = `${id}-counter`;
  const avisoId = `${id}-aviso`;
  const aviso =
    parte === 'peligros' ? texts.selectAtLeastOne : parte === 'detalle' ? texts.nivelPendiente : parte === 'lugar' ? texts.required : '';

  return (
    <div className="flex flex-col gap-5 sm:gap-6">
      <CapacitacionStepper steps={content.steps} states={stepStates(estado, 'peligros')} hrefs={stepHrefs(cursoId)} texts={content.player} />

      <header>
        <p className="text-xs font-medium text-zinc-500">{texts.title}</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-balance text-zinc-900 sm:text-3xl">{cursoTitulo}</h1>
        {!done && draft.parte === 0 && <p className="mt-2 text-sm text-pretty text-zinc-600">{texts.intro}</p>}
      </header>

      <section aria-live="polite" className={cn(cardSurface, 'p-4 sm:p-6')}>
        {done ? (
          <div className="flex flex-col items-start gap-4">
            <span className="flex size-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700">
              <Icon name="circle-check" className="size-5" />
            </span>
            <div className="flex flex-col gap-1.5">
              <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
                {texts.doneTitle}
              </h2>
              <p className="text-sm text-pretty text-zinc-600">{texts.doneMessage}</p>
            </div>
            <Button href={certificadoHref(cursoId)} icon="badge-check">
              {texts.viewCertificate}
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-5">
            <div className="flex flex-col gap-2">
              <p id={counterId} className="font-mono text-xs text-zinc-600 tabular-nums">
                {formatTemplate(texts.partCounter, { n: draft.parte + 1, total: PARTES.length })}
              </p>
              <Progress
                value={((draft.parte + 1) / PARTES.length) * 100}
                aria-labelledby={counterId}
                className="h-1.5 bg-zinc-100 [&>*]:bg-zinc-900 [&>*]:duration-250 motion-reduce:[&>*]:transition-none"
              />
            </div>

            <h2 ref={headingRef} tabIndex={-1} className={headingClass}>
              {texts.parts[parte]}
            </h2>

            {restored && (
              <p role="status" className="-mt-2 flex items-center gap-1.5 text-xs text-zinc-500">
                <Icon name="undo" className="size-3.5" />
                {texts.draftRestored}
              </p>
            )}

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

            {parte === 'peligros' && (
              <CatalogoChips catalogo={catalogo} seleccion={draft.seleccion} texts={texts} onToggle={alternar} />
            )}

            {parte === 'detalle' && (
              <div className="flex flex-col gap-3">
                <p className="text-sm text-pretty text-zinc-600">{texts.detalleIntro}</p>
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
              <Resumen draft={draft} porId={porId} texts={texts} disabled={submitting} onEdit={(n) => irA(n)} onObservaciones={(observaciones) => cambiar({ observaciones })} />
            )}

            <p id={avisoId} role="alert" className={cn('text-sm text-red-700', !(intentoAvanzar && falta[parte]) && !submitError && 'sr-only')}>
              {submitError ?? (intentoAvanzar && falta[parte] ? aviso : '')}
            </p>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
              <Button variant="outline" icon="arrow-left" onClick={retroceder} disabled={draft.parte === 0 || submitting}>
                {texts.previous}
              </Button>
              {parte === 'resumen' ? (
                <Button icon="check" onClick={() => setConfirmOpen(true)} disabled={submitting} aria-disabled={submitting}>
                  {submitting ? texts.submitting : texts.submit}
                </Button>
              ) : (
                <Button icon="arrow-right" iconPosition="end" onClick={avanzar} aria-describedby={falta[parte] ? avisoId : undefined}>
                  {texts.next}
                </Button>
              )}
            </div>
          </div>
        )}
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

// ── Piezas ───────────────────────────────────────────────────────────────────────────────────────────────────

const headingClass = cn('rounded-md text-lg font-semibold text-balance text-zinc-900 outline-none', focusRing);

const inputClass = cn(
  // text-base (16px): el iPhone no hace zoom al enfocar.
  'w-full rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 shadow-none',
  'placeholder:text-zinc-400 aria-invalid:border-red-600',
  focusRing,
);

interface TextFieldProps {
  readonly label: string;
  readonly hint?: string;
  readonly value: string;
  readonly maxLength: number;
  readonly onChange: (value: string) => void;
  readonly invalid?: boolean;
  readonly error?: string;
  readonly multiline?: boolean;
  readonly optionalLabel?: string;
  readonly autoComplete?: string;
}

function TextField({ label, hint, value, maxLength, onChange, invalid = false, error, multiline = false, optionalLabel, autoComplete }: TextFieldProps) {
  const id = useId();
  const describedBy = [hint ? `${id}-hint` : '', invalid ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const common = {
    id,
    value,
    maxLength,
    'aria-invalid': invalid || undefined,
    'aria-describedby': describedBy,
    'aria-required': optionalLabel ? undefined : true,
  } as const;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm font-medium text-zinc-900">
        {label}
        {optionalLabel && <span className="text-xs font-normal text-zinc-500">{optionalLabel}</span>}
      </label>
      {multiline ? (
        <textarea {...common} rows={3} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, 'min-h-20 py-2 leading-snug')} />
      ) : (
        <input {...common} type="text" autoComplete={autoComplete} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, 'h-11')} />
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-zinc-500">
          {hint}
        </p>
      )}
      {invalid && error && (
        <p id={`${id}-error`} className="text-xs font-medium text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}

interface CatalogoChipsProps {
  readonly catalogo: readonly PeligroCatalogo[];
  readonly seleccion: readonly string[];
  readonly texts: CapacitacionPeligrosTexts;
  readonly onToggle: (peligroId: string) => void;
}

/** Chips = checkboxes nativos (teclado: Tab + espacio; lector: "casilla, marcada"). Una `fieldset` por categoría. */
function CatalogoChips({ catalogo, seleccion, texts, onToggle }: CatalogoChipsProps) {
  const marcados = new Set(seleccion);
  const n = seleccion.length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-pretty text-zinc-600">{texts.catalogIntro}</p>
        <span role="status" className="font-mono text-xs text-zinc-600 tabular-nums">
          {n === 1 ? texts.selectedCountOne : formatTemplate(texts.selectedCount, { n })}
        </span>
      </div>
      {CATEGORIAS_PELIGRO.map((categoria) => {
        const peligros = catalogo.filter((p) => p.categoria === categoria);
        if (peligros.length === 0) return null;
        return (
          <fieldset key={categoria} className="flex flex-col gap-2">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">{categoria}</legend>
            <div className="flex flex-wrap gap-2">
              {peligros.map((peligro) => {
                const checked = marcados.has(peligro.id);
                return (
                  <label
                    key={peligro.id}
                    className={cn(
                      'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                      'transition-colors duration-150 motion-reduce:transition-none',
                      'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900/20 has-[:focus-visible]:ring-offset-2',
                      checked ? 'border-zinc-900 bg-zinc-900 text-white' : 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-400',
                    )}
                  >
                    <input type="checkbox" checked={checked} onChange={() => onToggle(peligro.id)} className="sr-only" />
                    <Icon name={checked ? 'check' : 'plus'} className="size-3.5 shrink-0" />
                    <span className="text-pretty">{peligro.nombre}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

const nivelClass: Record<NivelPeligro, string> = {
  bajo: 'has-[:checked]:border-emerald-600 has-[:checked]:bg-emerald-50 has-[:checked]:text-emerald-800',
  medio: 'has-[:checked]:border-amber-600 has-[:checked]:bg-amber-50 has-[:checked]:text-amber-900',
  alto: 'has-[:checked]:border-red-600 has-[:checked]:bg-red-50 has-[:checked]:text-red-800',
};

interface DetallePeligroProps {
  readonly peligro: PeligroCatalogo;
  readonly item: PeligroDraftItem;
  readonly texts: CapacitacionPeligrosTexts;
  readonly marcarFaltante: boolean;
  readonly onChange: (cambio: Partial<PeligroDraftItem>) => void;
}

function DetallePeligro({ peligro, item, texts, marcarFaltante, onChange }: DetallePeligroProps) {
  const id = useId();
  return (
    <li className={cn('flex flex-col gap-4 rounded-lg border p-3 sm:p-4', marcarFaltante ? 'border-red-300' : 'border-zinc-200')}>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-zinc-500">{peligro.categoria}</span>
        <p id={`${id}-nombre`} className="text-sm font-semibold text-pretty text-zinc-900">
          {peligro.nombre}
        </p>
      </div>
      <fieldset aria-describedby={`${id}-nombre`} className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-zinc-900">{texts.nivelLabel}</legend>
        <div className="grid grid-cols-3 gap-2">
          {NIVELES_PELIGRO.map((nivel) => (
            <label
              key={nivel}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-zinc-200 bg-white px-2 text-sm font-medium text-zinc-800',
                'transition-colors duration-150 hover:border-zinc-400 motion-reduce:transition-none',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-zinc-900/20 has-[:focus-visible]:ring-offset-2',
                nivelClass[nivel],
              )}
            >
              <input
                type="radio"
                name={`${id}-nivel`}
                value={nivel}
                checked={item.nivel === nivel}
                onChange={() => onChange({ nivel })}
                className="sr-only"
              />
              {texts.niveles[nivel]}
            </label>
          ))}
        </div>
        {marcarFaltante && <p className="text-xs font-medium text-red-700">{texts.nivelPendiente}</p>}
      </fieldset>
      <TextField
        label={texts.descripcionLabel}
        hint={texts.descripcionHint}
        optionalLabel={texts.optional}
        value={item.descripcion}
        maxLength={LIMITES_PELIGROS.descripcion}
        onChange={(descripcion) => onChange({ descripcion })}
        multiline
      />
      <TextField
        label={texts.controlLabel}
        hint={texts.controlHint}
        optionalLabel={texts.optional}
        value={item.control}
        maxLength={LIMITES_PELIGROS.control}
        onChange={(control) => onChange({ control })}
      />
    </li>
  );
}

const nivelBadge: Record<NivelPeligro, 'success' | 'warning' | 'danger'> = { bajo: 'success', medio: 'warning', alto: 'danger' };

interface ResumenProps {
  readonly draft: PeligrosDraft;
  readonly porId: ReadonlyMap<string, PeligroCatalogo>;
  readonly texts: CapacitacionPeligrosTexts;
  readonly disabled: boolean;
  readonly onEdit: (parte: number) => void;
  readonly onObservaciones: (value: string) => void;
}

function Resumen({ draft, porId, texts, disabled, onEdit, onObservaciones }: ResumenProps) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-pretty text-zinc-600">{texts.summaryIntro}</p>
      <dl className="flex flex-col divide-y divide-zinc-100 rounded-lg border border-zinc-200">
        <ResumenFila label={texts.areaLabel} onEdit={() => onEdit(0)} editLabel={texts.edit} disabled={disabled}>
          {draft.area.trim()}
        </ResumenFila>
        <ResumenFila label={texts.actividadLabel} onEdit={() => onEdit(0)} editLabel={texts.edit} disabled={disabled}>
          {draft.actividad.trim()}
        </ResumenFila>
      </dl>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-zinc-900">
            {texts.parts.peligros}{' '}
            <span className="font-mono text-xs font-normal text-zinc-500 tabular-nums">({draft.seleccion.length})</span>
          </h3>
          <Button variant="ghost" size="sm" onClick={() => onEdit(1)} disabled={disabled}>
            {texts.edit}
          </Button>
        </div>
        <ul className="flex flex-col divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {draft.seleccion.map((peligroId) => {
            const peligro = porId.get(peligroId);
            const item = draft.items[peligroId];
            if (!peligro || !item) return null;
            return (
              <li key={peligroId} className="flex items-start justify-between gap-3 px-3 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-zinc-500">{peligro.categoria}</p>
                  <p className="text-sm font-medium text-pretty text-zinc-900">{peligro.nombre}</p>
                  {item.descripcion.trim() && <p className="mt-1 text-xs text-pretty text-zinc-600">{item.descripcion.trim()}</p>}
                  {item.control.trim() && (
                    <p className="mt-1 text-xs text-pretty text-zinc-600">
                      <span className="font-medium text-zinc-700">{texts.controlLabel} </span>
                      {item.control.trim()}
                    </p>
                  )}
                </div>
                {item.nivel && (
                  <Badge variant={nivelBadge[item.nivel]} className="shrink-0">
                    {texts.niveles[item.nivel]}
                  </Badge>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <TextField
        label={texts.observacionesLabel}
        hint={texts.observacionesHint}
        optionalLabel={texts.optional}
        value={draft.observaciones}
        maxLength={LIMITES_PELIGROS.observaciones}
        onChange={onObservaciones}
        multiline
      />
    </div>
  );
}

interface ResumenFilaProps {
  readonly label: string;
  readonly editLabel: string;
  readonly disabled: boolean;
  readonly onEdit: () => void;
  readonly children: ReactNode;
}

function ResumenFila({ label, editLabel, disabled, onEdit, children }: ResumenFilaProps) {
  return (
    <div className="flex items-start justify-between gap-3 px-3 py-3">
      <div className="min-w-0">
        <dt className="text-xs text-zinc-500">{label}</dt>
        <dd className="mt-0.5 text-sm font-medium text-pretty break-words text-zinc-900">{children}</dd>
      </div>
      <Button variant="ghost" size="sm" onClick={onEdit} disabled={disabled} aria-label={`${editLabel}: ${label}`}>
        {editLabel}
      </Button>
    </div>
  );
}
