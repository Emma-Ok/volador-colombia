import { useId, useState } from 'react';
import { cn } from '@core/lib/cn';
import { focusRing } from '@core/ui/tokens';

export interface DateSelectsLabels {
  readonly day: string;
  readonly month: string;
  readonly year: string;
  /** Opción vacía de cada lista ("Día", "Mes", "Año"). */
  readonly placeholderDay: string;
  readonly placeholderMonth: string;
  readonly placeholderYear: string;
  /** Doce nombres, de enero a diciembre. */
  readonly months: readonly string[];
}

export interface DateSelectsProps {
  /** Título del grupo (`<legend>`). */
  readonly legend: string;
  /** `aaaa-mm-dd`, o `''` mientras falte algún campo. */
  readonly value: string;
  readonly onChange: (value: string) => void;
  /** Años disponibles, del más reciente al más antiguo. */
  readonly maxYear: number;
  readonly minYear?: number;
  readonly hint?: string;
  readonly invalid?: boolean;
  /** Id de un mensaje de error externo (se añade a `aria-describedby`). */
  readonly errorId?: string;
  readonly labels?: DateSelectsLabels;
  /** `name` base de los tres selects (`<name>-dia`, `<name>-mes`, `<name>-anio`). */
  readonly name?: string;
}

const DEFAULT_LABELS: DateSelectsLabels = {
  day: 'Día',
  month: 'Mes',
  year: 'Año',
  placeholderDay: 'Día',
  placeholderMonth: 'Mes',
  placeholderYear: 'Año',
  months: ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'],
};

const selectClass = cn(
  // text-base (16px): el iPhone no hace zoom al enfocar. Select nativo: en el celular abre la rueda del sistema.
  'h-11 w-full appearance-none rounded-lg border border-zinc-300 bg-white px-3 text-base text-zinc-900 shadow-none',
  'aria-invalid:border-red-600',
  focusRing,
);

function partes(value: string): { day: string; month: string; year: string } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return m ? { year: m[1] ?? '', month: String(Number(m[2])), day: String(Number(m[3])) } : { day: '', month: '', year: '' };
}

/**
 * Fecha con tres listas (día / mes / año): más fácil con el pulgar que un calendario, y sin depender del
 * `<input type="date">` de cada navegador. Emite `aaaa-mm-dd` solo cuando los tres están elegidos; la validez del
 * día en ese mes (31 de febrero) la decide quien lo usa.
 */
export function DateSelects({
  legend,
  value,
  onChange,
  maxYear,
  minYear = 1940,
  hint,
  invalid = false,
  errorId,
  labels = DEFAULT_LABELS,
  name,
}: DateSelectsProps) {
  const id = useId();
  const [campos, setCampos] = useState(() => partes(value));
  const hintId = hint ? `${id}-hint` : undefined;
  const describedBy = [hintId, invalid ? errorId : undefined].filter(Boolean).join(' ') || undefined;

  const cambiar = (campo: 'day' | 'month' | 'year', valor: string) => {
    const siguiente = { ...campos, [campo]: valor };
    setCampos(siguiente);
    const completo = siguiente.day && siguiente.month && siguiente.year;
    onChange(completo ? `${siguiente.year}-${siguiente.month.padStart(2, '0')}-${siguiente.day.padStart(2, '0')}` : '');
  };

  const anios = Array.from({ length: Math.max(0, maxYear - minYear + 1) }, (_, i) => maxYear - i);
  const comun = { 'aria-invalid': invalid || undefined, 'aria-describedby': describedBy, className: selectClass };

  return (
    <fieldset className="flex flex-col gap-1.5">
      <legend className="mb-1.5 text-sm font-medium text-zinc-900">{legend}</legend>
      <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-dia`} className="text-xs text-zinc-500">
            {labels.day}
          </label>
          <select id={`${id}-dia`} name={name && `${name}-dia`} value={campos.day} onChange={(e) => cambiar('day', e.target.value)} {...comun}>
            <option value="">{labels.placeholderDay}</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={String(d)}>
                {d}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-mes`} className="text-xs text-zinc-500">
            {labels.month}
          </label>
          <select id={`${id}-mes`} name={name && `${name}-mes`} value={campos.month} onChange={(e) => cambiar('month', e.target.value)} {...comun}>
            <option value="">{labels.placeholderMonth}</option>
            {labels.months.map((mes, i) => (
              <option key={mes} value={String(i + 1)}>
                {mes}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-anio`} className="text-xs text-zinc-500">
            {labels.year}
          </label>
          <select id={`${id}-anio`} name={name && `${name}-anio`} value={campos.year} onChange={(e) => cambiar('year', e.target.value)} {...comun}>
            <option value="">{labels.placeholderYear}</option>
            {anios.map((a) => (
              <option key={a} value={String(a)}>
                {a}
              </option>
            ))}
          </select>
        </div>
      </div>
      {hint && (
        <p id={hintId} className="text-xs text-zinc-500">
          {hint}
        </p>
      )}
    </fieldset>
  );
}

/** `aaaa-mm-dd` de un día que existe (misma regla que el backend; el navegador no carga zod). */
export function isRealDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}
