/** Piezas del asistente de identificación de peligros: campos, chips del catálogo, detalle y resumen. */
import { type ReactNode, useId } from 'react';
import type { PeligroCatalogo } from '@volador/shared';
import { CATEGORIAS_PELIGRO, LIMITES_PELIGROS, NIVELES_PELIGRO, type NivelPeligro } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { choiceIdle, fieldControl } from '@core/ui/tokens';
import type { CapacitacionPeligrosTexts } from '@modules/sst/domain/types';
import type { PeligroDraftItem, PeligrosDraft } from '@modules/sst/services/peligrosDraft';
import { formatTemplate } from '@modules/sst/services/progress';

// Control del sistema de diseño (16px: el iPhone no hace zoom al enfocar); la altura la pone cada campo.
const inputClass = fieldControl;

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
  readonly placeholder?: string;
}

/** `aria-describedby` con la pista y el error que se muestran (o nada). */
function describedByDe(id: string, conPista: boolean, invalido: boolean): string | undefined {
  const ids = [conPista ? `${id}-hint` : '', invalido ? `${id}-error` : ''].filter(Boolean);
  return ids.length > 0 ? ids.join(' ') : undefined;
}

export function TextField({
  label,
  hint,
  value,
  maxLength,
  onChange,
  invalid = false,
  error,
  multiline = false,
  optionalLabel,
  autoComplete,
  placeholder,
}: TextFieldProps) {
  const id = useId();
  const describedBy = describedByDe(id, hint !== undefined && hint !== '', invalid);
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
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm font-medium text-ink">
        {label}
        {optionalLabel && <span className="text-xs font-normal text-ink-subtle">{optionalLabel}</span>}
      </label>
      {multiline ? (
        <textarea
          {...common}
          rows={placeholder ? 5 : 3}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className={cn(inputClass, 'min-h-20 py-2 leading-snug')}
        />
      ) : (
        <input
          {...common}
          type="text"
          autoComplete={autoComplete}
          onChange={(e) => onChange(e.target.value)}
          className={cn(inputClass, 'h-11')}
        />
      )}
      <PistaYError id={id} hint={hint} error={invalid ? error : undefined} />
    </div>
  );
}

function PistaYError({
  id,
  hint,
  error,
}: {
  readonly id: string;
  readonly hint?: string | undefined;
  readonly error?: string | undefined;
}) {
  return (
    <>
      {hint && (
        <p id={`${id}-hint`} className="text-xs text-ink-subtle">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-xs font-medium text-danger">
          {error}
        </p>
      )}
    </>
  );
}

interface CatalogoChipsProps {
  readonly catalogo: readonly PeligroCatalogo[];
  readonly seleccion: readonly string[];
  readonly texts: CapacitacionPeligrosTexts;
  readonly onToggle: (peligroId: string) => void;
}

/** Chips = checkboxes nativos (teclado: Tab + espacio; lector: "casilla, marcada"). Una `fieldset` por categoría. */
export function CatalogoChips({ catalogo, seleccion, texts, onToggle }: CatalogoChipsProps) {
  const marcados = new Set(seleccion);
  const n = seleccion.length;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-pretty text-ink-secondary">{texts.catalogIntro}</p>
        <span role="status" className="font-mono text-xs text-ink-secondary tabular-nums">
          {n === 1 ? texts.selectedCountOne : formatTemplate(texts.selectedCount, { n })}
        </span>
      </div>
      {CATEGORIAS_PELIGRO.map((categoria) => {
        const peligros = catalogo.filter((p) => p.categoria === categoria);
        if (peligros.length === 0) return null;
        return (
          <fieldset key={categoria} className="flex flex-col gap-2">
            <legend className="mb-2 text-xs font-semibold tracking-wide text-ink-subtle uppercase">{categoria}</legend>
            <div className="flex flex-wrap gap-2">
              {peligros.map((peligro) => {
                const checked = marcados.has(peligro.id);
                return (
                  <label
                    key={peligro.id}
                    className={cn(
                      'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm',
                      'transition-colors duration-150 motion-reduce:transition-none',
                      'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
                      checked ? 'border-ink bg-ink text-white' : cn(choiceIdle, 'bg-surface text-zinc-800'),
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
  bajo: 'has-[:checked]:border-success-graphic has-[:checked]:bg-success-soft has-[:checked]:text-emerald-800',
  medio: 'has-[:checked]:border-amber-600 has-[:checked]:bg-warning-soft has-[:checked]:text-amber-900',
  alto: 'has-[:checked]:border-danger has-[:checked]:bg-danger-soft has-[:checked]:text-red-800',
};

interface DetallePeligroProps {
  readonly peligro: PeligroCatalogo;
  readonly item: PeligroDraftItem;
  readonly texts: CapacitacionPeligrosTexts;
  readonly marcarFaltante: boolean;
  readonly onChange: (cambio: Partial<PeligroDraftItem>) => void;
}

export function DetallePeligro({ peligro, item, texts, marcarFaltante, onChange }: DetallePeligroProps) {
  const id = useId();
  return (
    <li className={cn('flex flex-col gap-4 rounded-lg border p-3 sm:p-4', marcarFaltante ? 'border-red-300' : 'border-line')}>
      <div className="flex flex-col gap-1">
        <span className="text-xs font-medium text-ink-subtle">{peligro.categoria}</span>
        <p id={`${id}-nombre`} className="text-sm font-semibold text-pretty text-ink">
          {peligro.nombre}
        </p>
      </div>
      <fieldset aria-describedby={cn(`${id}-nombre`, marcarFaltante && `${id}-falta`)} className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-ink">{texts.nivelLabel}</legend>
        <div className="grid grid-cols-3 gap-2">
          {NIVELES_PELIGRO.map((nivel) => (
            <label
              key={nivel}
              className={cn(
                'flex min-h-11 cursor-pointer items-center justify-center rounded-lg border bg-surface px-2 text-sm font-medium text-zinc-800',
                choiceIdle,
                'transition-colors duration-150 motion-reduce:transition-none',
                'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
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
        {marcarFaltante && (
          <p id={`${id}-falta`} className="text-xs font-medium text-danger">
            {texts.nivelPendiente}
          </p>
        )}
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

export function Resumen({ draft, porId, texts, disabled, onEdit, onObservaciones }: ResumenProps) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-pretty text-ink-secondary">{texts.summaryIntro}</p>
      <dl className="flex flex-col divide-y divide-line-soft rounded-lg border border-line">
        <ResumenFila label={texts.areaLabel} onEdit={() => onEdit(0)} editLabel={texts.edit} disabled={disabled}>
          {draft.area.trim()}
        </ResumenFila>
        <ResumenFila label={texts.actividadLabel} onEdit={() => onEdit(0)} editLabel={texts.edit} disabled={disabled}>
          {draft.actividad.trim()}
        </ResumenFila>
      </dl>
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink">
            {texts.parts.peligros}{' '}
            <span className="font-mono text-xs font-normal text-ink-subtle tabular-nums">({draft.seleccion.length})</span>
          </h3>
          <Button variant="ghost" size="sm" onClick={() => onEdit(1)} disabled={disabled}>
            {texts.edit}
          </Button>
        </div>
        <ul className="flex flex-col divide-y divide-line-soft rounded-lg border border-line">
          {draft.seleccion.map((peligroId) => {
            const peligro = porId.get(peligroId);
            const item = draft.items[peligroId];
            if (!peligro || !item) return null;
            return (
              <li key={peligroId} className="flex items-start justify-between gap-3 px-3 py-3">
                <div className="min-w-0">
                  <p className="text-xs text-ink-subtle">{peligro.categoria}</p>
                  <p className="text-sm font-medium text-pretty text-ink">{peligro.nombre}</p>
                  {item.descripcion.trim() && <p className="mt-1 text-xs text-pretty text-ink-secondary">{item.descripcion.trim()}</p>}
                  {item.control.trim() && (
                    <p className="mt-1 text-xs text-pretty text-ink-secondary">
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
        <dt className="text-xs text-ink-subtle">{label}</dt>
        <dd className="mt-0.5 text-sm font-medium text-pretty break-words text-ink">{children}</dd>
      </div>
      <Button variant="ghost" size="sm" onClick={onEdit} disabled={disabled} aria-label={`${editLabel}: ${label}`}>
        {editLabel}
      </Button>
    </div>
  );
}
