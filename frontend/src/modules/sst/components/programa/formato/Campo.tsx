import type { ChangeEvent } from 'react';
import {
  LIMITES_FORMATO,
  NO_RESPONDE,
  maxFechas,
  textoValor,
  type CampoFormato,
  type ErrorCampo,
  type ValorCampo,
} from '@volador/shared/formatos-reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { Icon } from '@core/ui/icons/Icon';
import { choiceChecked, choiceIdle, fieldControl } from '@core/ui/tokens';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';
import { TextoLegal } from './TextoLegal';

export interface CampoProps {
  readonly campo: CampoFormato;
  readonly valor: unknown;
  readonly bloqueado: boolean;
  /** Propuesto desde otro formato que ya envió (se puede corregir). */
  readonly sugerido?: boolean;
  readonly error: ErrorCampo | undefined;
  readonly texts: CapacitacionFormatoTexts;
  readonly onChange: (valor: unknown) => void;
}

// Control del sistema de diseño; 16px también en escritorio (legibilidad en formularios largos).
const inputClass = cn(fieldControl, 'min-h-11 py-2');

const opcionClass = (checked: boolean, disabled = false) =>
  cn(
    'flex min-h-11 items-start gap-3 rounded-lg border bg-surface px-3 py-2.5 text-sm text-ink',
    'transition-colors duration-150 motion-reduce:transition-none',
    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
    checked ? choiceChecked : choiceIdle,
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
  );

/** `aaaa-mm-dd` (fecha de calendario, sin zona horaria) → `dd/mm/aaaa`. */
export function fechaCalendario(valor: string): string {
  const [anio, mes, dia] = valor.split('-');
  return anio && mes && dia ? `${dia}/${mes}/${anio}` : valor;
}

function esConCual(v: unknown): v is { valor: string; cual?: string } {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && 'valor' in v && typeof v.valor === 'string';
}

function mensajeError(campo: CampoFormato, error: ErrorCampo, texts: CapacitacionFormatoTexts): string {
  if (error !== 'fuera_de_rango') return texts.errors[error];
  return formatTemplate(texts.errors.fuera_de_rango, { min: campo.min ?? 0, max: campo.max ?? 0 });
}

/** Datos comunes de cada tipo de campo. */
interface ParteProps extends CampoProps {
  readonly domId: string;
  readonly describedBy: string | undefined;
  readonly noResponde: boolean;
}

/** Un campo del formato según su tipo. */
export function Campo(props: CampoProps) {
  const { campo, valor, bloqueado, error } = props;
  if (campo.tipo === 'texto_legal') return <TextoLegal campo={campo} texts={props.texts} />;
  const domId = `campo-${campo.id}`;
  const parte: ParteProps = {
    ...props,
    domId,
    describedBy: error ? `${domId}-error` : undefined,
    noResponde: campo.sensible === true && valor === NO_RESPONDE,
  };
  if (campo.tipo === 'calculado') return <CampoCalculado {...parte} />;
  if (campo.tipo === 'fechas') return <CampoFechas {...parte} />;
  if (bloqueado) return <CampoBloqueado {...parte} />;
  if (campo.tipo === 'texto' || campo.tipo === 'textarea' || campo.tipo === 'numero' || campo.tipo === 'fecha')
    return <CampoTexto {...parte} />;
  if (campo.tipo === 'casillas') return <CampoCasillas {...parte} />;
  return <CampoOpciones {...parte} />;
}

/** "Sugerido" y el error del campo. */
function PieCampo({ campo, sugerido = false, error, texts, domId }: ParteProps) {
  return (
    <>
      {sugerido && <p className="text-xs text-ink-subtle">{texts.suggested}</p>}
      {error && (
        <p id={`${domId}-error`} role="alert" className="text-xs text-danger">
          {mensajeError(campo, error, texts)}
        </p>
      )}
    </>
  );
}

/** Calculado (edad, IMC, antigüedad…): solo lectura; lo vuelve a calcular el servidor al enviar. */
function CampoCalculado({ campo, valor, texts, domId }: ParteProps) {
  const textos = { si: texts.yes, no: texts.no, noResponde: texts.noAnswer, vacio: texts.calculatedPending };
  return (
    <div className="flex flex-col gap-1.5" data-campo={campo.id} data-calculado>
      <span id={`${domId}-label`} className="text-sm font-medium text-ink">
        {campo.etiqueta}
      </span>
      <output
        id={domId}
        aria-labelledby={`${domId}-label`}
        className={cn(inputClass, 'min-h-10 bg-surface-subtle text-zinc-700 tabular-nums')}
      >
        {textoValor(campo, valor as ValorCampo | undefined, textos)}
      </output>
      <p className="text-xs text-ink-subtle">{texts.calculated}</p>
    </div>
  );
}

/** Lista de fechas (los hijos): hasta `max`, se agregan y se quitan. */
function CampoFechas(props: ParteProps) {
  const { campo, valor, error, texts, onChange, domId, describedBy } = props;
  const fechas = Array.isArray(valor) ? valor.map((v) => (typeof v === 'string' ? v : '')) : [];
  const maximo = maxFechas(campo);
  return (
    <fieldset
      id={domId}
      tabIndex={-1}
      className="flex flex-col gap-2 focus:outline-none"
      aria-describedby={describedBy}
      data-campo={campo.id}
    >
      <legend className="mb-1.5">
        <Etiqueta campo={campo} />
      </legend>
      {fechas.map((fecha, i) => (
        <div key={i} className="flex items-center gap-2">
          <input
            type="date"
            value={fecha}
            aria-label={formatTemplate(texts.dateItem, { n: i + 1 })}
            aria-invalid={error ? true : undefined}
            className={cn(inputClass, 'max-w-48', error && 'border-danger')}
            onChange={(e) => onChange(fechas.map((f, j) => (j === i ? e.target.value : f)))}
          />
          <IconButton
            icon="x"
            label={formatTemplate(texts.removeDate, { n: i + 1 })}
            onClick={() => onChange(fechas.filter((_, j) => j !== i))}
          />
        </div>
      ))}
      <Button variant="outline" icon="plus" className="w-fit" disabled={fechas.length >= maximo} onClick={() => onChange([...fechas, ''])}>
        {fechas.length >= maximo ? formatTemplate(texts.maxDates, { max: maximo }) : texts.addDate}
      </Button>
      <PieCampo {...props} />
    </fieldset>
  );
}

/** Dato del registro: se muestra bloqueado (el servidor lo reescribe igual). */
function CampoBloqueado({ campo, valor, texts, domId }: ParteProps) {
  const mostrado =
    campo.tipo === 'fecha' && typeof valor === 'string'
      ? fechaCalendario(valor)
      : textoValor(campo, valor as ValorCampo | undefined, { si: texts.yes, no: texts.no, noResponde: texts.noAnswer, vacio: texts.empty });
  return (
    <div className="flex flex-col gap-1.5" data-campo={campo.id} data-bloqueado>
      <label htmlFor={domId} className="text-sm font-medium text-ink">
        {campo.etiqueta}
      </label>
      <div className="relative">
        <input id={domId} value={mostrado} readOnly data-locked="" className={cn(inputClass, 'pr-9')} />
        <Icon name="lock" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-locked" />
      </div>
      <p className="text-xs text-ink-subtle">{texts.locked}</p>
    </div>
  );
}

type Comunes = {
  readonly id: string;
  readonly value: string;
  readonly disabled: boolean;
  readonly 'aria-invalid': true | undefined;
  readonly 'aria-describedby': string | undefined;
  readonly className: string;
  readonly onChange: (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
};

/** El control según el tipo: área de texto, número (entero o con decimales), fecha o texto. */
function ControlTexto({ campo, comun }: { readonly campo: CampoFormato; readonly comun: Comunes }) {
  if (campo.tipo === 'textarea') return <textarea {...comun} rows={3} maxLength={LIMITES_FORMATO.textarea} />;
  if (campo.tipo === 'fecha') return <input {...comun} type="date" className={cn(comun.className, 'max-w-48')} />;
  if (campo.tipo !== 'numero') return <input {...comun} type="text" maxLength={LIMITES_FORMATO.texto} />;
  if (campo.decimales)
    return <input {...comun} type="text" inputMode="decimal" maxLength={8} className={cn(comun.className, 'max-w-32')} />;
  return <input {...comun} type="text" inputMode="numeric" pattern="[0-9]*" maxLength={4} className={cn(comun.className, 'max-w-32')} />;
}

/** Texto, número, fecha y área de texto (con "Prefiero no responder" si es sensible). */
function CampoTexto(props: ParteProps) {
  const { campo, valor, error, texts, onChange, domId, describedBy, noResponde } = props;
  const texto = typeof valor === 'string' || typeof valor === 'number' ? String(valor) : '';
  const comun: Comunes = {
    id: domId,
    value: noResponde ? '' : texto,
    disabled: noResponde,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy,
    className: cn(inputClass, error && 'border-danger'),
    onChange: (e) => onChange(e.target.value),
  };
  return (
    <div className="flex flex-col gap-1.5" data-campo={campo.id}>
      <Etiqueta campo={campo} htmlFor={domId} />
      <ControlTexto campo={campo} comun={comun} />
      {campo.sensible && (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm text-ink-secondary">
          <input
            type="checkbox"
            checked={noResponde}
            onChange={(e) => onChange(e.target.checked ? NO_RESPONDE : '')}
            className="size-4 accent-zinc-900"
          />
          {texts.noAnswer}
        </label>
      )}
      <PieCampo {...props} />
    </div>
  );
}

/** Casillas (p. ej. la declaración de aceptación). */
function CampoCasillas(props: ParteProps) {
  const { campo, valor, onChange, domId, describedBy } = props;
  const marcadas = Array.isArray(valor) ? valor.filter((v): v is string => typeof v === 'string') : [];
  return (
    <fieldset
      id={domId}
      tabIndex={-1}
      className="flex flex-col gap-2 focus:outline-none"
      aria-describedby={describedBy}
      data-campo={campo.id}
    >
      <legend className="mb-1.5">
        <Etiqueta campo={campo} />
      </legend>
      {(campo.opciones ?? []).map((opcion) => {
        const checked = marcadas.includes(opcion.valor);
        return (
          <label key={opcion.valor} className={opcionClass(checked)}>
            <input
              type="checkbox"
              checked={checked}
              onChange={() => onChange(checked ? marcadas.filter((v) => v !== opcion.valor) : [...marcadas, opcion.valor])}
              className="mt-0.5 size-4 shrink-0 accent-zinc-900"
            />
            <span className="text-pretty">{opcion.etiqueta}</span>
          </label>
        );
      })}
      <PieCampo {...props} />
    </fieldset>
  );
}

/** Opción elegida de un campo de selección (sin responder, con "¿cuál?" o el valor simple). */
function valorElegido(valor: unknown, noResponde: boolean): string {
  if (noResponde) return NO_RESPONDE;
  if (esConCual(valor)) return valor.valor;
  return typeof valor === 'string' ? valor : '';
}

function opcionesDe(campo: CampoFormato, texts: CapacitacionFormatoTexts) {
  const base =
    campo.tipo === 'seleccion'
      ? (campo.opciones ?? [])
      : [
          { valor: 'si', etiqueta: texts.yes },
          { valor: 'no', etiqueta: texts.no },
        ];
  return { base, lista: campo.sensible ? [...base, { valor: NO_RESPONDE, etiqueta: texts.noAnswer }] : base };
}

/** Selección, Sí/No y Sí/No + ¿cuál? (condicional). */
function CampoOpciones(props: ParteProps) {
  const { campo, valor, texts, onChange, domId, describedBy, noResponde } = props;
  const { base, lista } = opcionesDe(campo, texts);
  const elegido = valorElegido(valor, noResponde);
  const cual = esConCual(valor) ? (valor.cual ?? '') : '';
  const pideCual =
    campo.tipo === 'si_no_cual' ? elegido === 'si' : (campo.opciones ?? []).some((o) => o.valor === elegido && o.pideCual === true);
  const elegir = (nuevo: string) => {
    if (nuevo === NO_RESPONDE) return onChange(NO_RESPONDE);
    if (campo.tipo === 'si_no') return onChange(nuevo);
    onChange({ valor: nuevo, ...(cual ? { cual } : {}) });
  };
  const enFila = campo.tipo !== 'seleccion' || base.length <= 3;

  return (
    <fieldset
      id={domId}
      tabIndex={-1}
      className="flex flex-col gap-2 focus:outline-none"
      aria-describedby={describedBy}
      data-campo={campo.id}
    >
      <legend className="mb-1.5">
        <Etiqueta campo={campo} />
      </legend>
      <div className={cn('grid gap-2', enFila ? 'grid-cols-1 sm:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2')}>
        {lista.map((opcion) => (
          <label key={opcion.valor} className={opcionClass(elegido === opcion.valor)}>
            <input
              type="radio"
              name={domId}
              value={opcion.valor}
              checked={elegido === opcion.valor}
              onChange={() => elegir(opcion.valor)}
              className="mt-0.5 size-4 shrink-0 accent-zinc-900"
            />
            <span className="text-pretty">{opcion.etiqueta}</span>
          </label>
        ))}
      </div>
      {pideCual && <CampoCual {...props} elegido={elegido} cual={cual} />}
      <PieCampo {...props} />
    </fieldset>
  );
}

function CampoCual({
  campo,
  error,
  texts,
  onChange,
  domId,
  elegido,
  cual,
}: ParteProps & { readonly elegido: string; readonly cual: string }) {
  return (
    <div className="flex flex-col gap-1.5 border-l-2 border-line pl-3" data-campo-cual={campo.id}>
      <label htmlFor={`${domId}-cual`} className="text-sm font-medium text-ink">
        {campo.etiquetaCual ?? texts.cualFallback}
      </label>
      <textarea
        id={`${domId}-cual`}
        rows={2}
        maxLength={LIMITES_FORMATO.cual}
        value={cual}
        aria-invalid={error === 'cual_obligatorio' ? true : undefined}
        className={cn(inputClass, error === 'cual_obligatorio' && 'border-danger')}
        onChange={(e) => onChange({ valor: elegido, cual: e.target.value })}
      />
    </div>
  );
}

function Etiqueta({ campo, htmlFor }: { readonly campo: CampoFormato; readonly htmlFor?: string }) {
  const contenido = (
    <>
      {campo.etiqueta}
      {campo.obligatorio && (
        <span aria-hidden="true" className="ml-0.5 text-ink-subtle">
          *
        </span>
      )}
    </>
  );
  if (!htmlFor) return <span className="text-sm font-medium text-pretty text-ink">{contenido}</span>;
  return (
    <label htmlFor={htmlFor} className="text-sm font-medium text-pretty text-ink">
      {contenido}
    </label>
  );
}
