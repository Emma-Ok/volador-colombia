import { useId, useState } from 'react';
import { cn } from '@core/lib/cn';
import { fieldControl } from '@core/ui/tokens';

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

// Control del sistema de diseño (16px: sin zoom en iPhone). Select nativo: en el celular abre la rueda del sistema.
const selectClass = cn(fieldControl, 'h-11 appearance-none');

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
      <legend className="mb-1.5 text-sm font-medium text-ink">{legend}</legend>
      <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
        <SelectParte
          id={`${id}-dia`}
          name={name && `${name}-dia`}
          label={labels.day}
          placeholder={labels.placeholderDay}
          value={campos.day}
          opciones={Array.from({ length: 31 }, (_, i) => ({ valor: String(i + 1), texto: String(i + 1) }))}
          onChange={(v) => cambiar('day', v)}
          comun={comun}
        />
        <SelectParte
          id={`${id}-mes`}
          name={name && `${name}-mes`}
          label={labels.month}
          placeholder={labels.placeholderMonth}
          value={campos.month}
          opciones={labels.months.map((mes, i) => ({ valor: String(i + 1), texto: mes }))}
          onChange={(v) => cambiar('month', v)}
          comun={comun}
        />
        <SelectParte
          id={`${id}-anio`}
          name={name && `${name}-anio`}
          label={labels.year}
          placeholder={labels.placeholderYear}
          value={campos.year}
          opciones={anios.map((a) => ({ valor: String(a), texto: String(a) }))}
          onChange={(v) => cambiar('year', v)}
          comun={comun}
        />
      </div>
      {hint && (
        <p id={hintId} className="text-xs text-ink-subtle">
          {hint}
        </p>
      )}
    </fieldset>
  );
}

interface SelectParteProps {
  readonly id: string;
  readonly name: string | undefined;
  readonly label: string;
  readonly placeholder: string;
  readonly value: string;
  readonly opciones: readonly { readonly valor: string; readonly texto: string }[];
  readonly onChange: (valor: string) => void;
  /** aria-invalid, aria-describedby y la clase, iguales en los tres. */
  readonly comun: {
    readonly 'aria-invalid': true | undefined;
    readonly 'aria-describedby': string | undefined;
    readonly className: string;
  };
}

/** Día, mes o año: etiqueta pequeña y su select (la clave de cada opción es su texto, como antes). */
function SelectParte({ id, name, label, placeholder, value, opciones, onChange, comun }: SelectParteProps) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-ink-subtle">
        {label}
      </label>
      <select id={id} name={name} value={value} onChange={(e) => onChange(e.target.value)} {...comun}>
        <option value="">{placeholder}</option>
        {opciones.map((o) => (
          <option key={o.texto} value={o.valor}>
            {o.texto}
          </option>
        ))}
      </select>
    </div>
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
