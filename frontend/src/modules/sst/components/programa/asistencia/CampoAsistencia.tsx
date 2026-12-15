import type { ReactNode } from 'react';
import type { CampoPublico, RespuestaAsistencia } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { choiceChecked, choiceIdle, fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import { asistenciaContent as texts } from '@modules/sst/data/asistencia.data';

type Valor = RespuestaAsistencia[string];
type CampoDe<T extends CampoPublico['tipo']> = Extract<CampoPublico, { tipo: T }>;

/** Campo que responde la persona (los precargados van en la tarjeta "Tus datos"). */
export type CampoPorLlenar = Exclude<CampoPublico, { tipo: 'precargado' }>;

interface CampoProps<C extends CampoPorLlenar = CampoPorLlenar> {
  readonly campo: C;
  readonly valor: Valor | undefined;
  readonly error: string | undefined;
  readonly onChange: (valor: Valor) => void;
}

/** Id del control en la página: al enviar con errores, el foco va al primero. */
export const idDeCampo = (campoId: string) => `asistencia-${campoId}`;

export const opcionClass = (checked: boolean) =>
  cn(
    'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border bg-surface px-3 py-2.5 text-body text-ink',
    'transition-colors duration-150 motion-reduce:transition-none',
    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
    checked ? choiceChecked : choiceIdle,
  );
const marcaClass = 'mt-1 size-4 shrink-0 accent-brand';

/** Ids de la ayuda y el error para `aria-describedby`. */
export function descritoPor(id: string, ayuda: string | undefined, error: string | undefined): string | undefined {
  return [ayuda ? `${id}-ayuda` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
}

export function MensajeError({ id, error }: { readonly id: string; readonly error: string | undefined }) {
  if (!error) return null;
  return (
    <p id={`${id}-error`} className={fieldError}>
      {error}
    </p>
  );
}

function Etiqueta({ campo }: { readonly campo: CampoPorLlenar }) {
  return (
    <>
      {campo.etiqueta}
      {!campo.obligatorio && <span className="font-normal text-ink-subtle"> {texts.opcional}</span>}
    </>
  );
}

/** Un campo del formulario según su tipo. */
export function CampoAsistencia(props: CampoProps) {
  const { campo } = props;
  switch (campo.tipo) {
    case 'fecha':
      return <CampoFecha {...props} campo={campo} />;
    case 'casillas':
      return <CampoCasillas {...props} campo={campo} />;
    case 'aceptacion':
      return <CampoAceptacion {...props} campo={campo} />;
    case 'opcion_unica':
    case 'si_no':
      return <CampoOpciones {...props} campo={campo} />;
  }
}

function CampoFecha({ campo, valor, error, onChange }: CampoProps<CampoDe<'fecha'>>) {
  const id = idDeCampo(campo.id);
  return (
    <div className="flex flex-col gap-1.5" data-campo={campo.id}>
      <label htmlFor={id} className={fieldLabel}>
        <Etiqueta campo={campo} />
      </label>
      {campo.ayuda && (
        <p id={`${id}-ayuda`} className={fieldHint}>
          {campo.ayuda}
        </p>
      )}
      <input
        id={id}
        type="date"
        value={typeof valor === 'string' ? valor : ''}
        required={campo.obligatorio}
        aria-invalid={error ? true : undefined}
        aria-describedby={descritoPor(id, campo.ayuda, error)}
        onChange={(e) => onChange(e.target.value)}
        className={cn(fieldControl, 'h-11 max-w-48')}
      />
      <MensajeError id={id} error={error} />
    </div>
  );
}

interface GrupoProps {
  readonly campo: CampoPorLlenar;
  readonly error: string | undefined;
  /** Los radios admiten `aria-invalid` en el grupo; las casillas, en cada una. */
  readonly rol?: 'radiogroup';
  readonly children: ReactNode;
}

/** Pregunta con varias opciones: la etiqueta es la leyenda del grupo. */
function Grupo({ campo, error, rol, children }: GrupoProps) {
  const id = idDeCampo(campo.id);
  return (
    <fieldset
      id={id}
      tabIndex={-1}
      role={rol}
      aria-invalid={rol && error ? true : undefined}
      aria-required={rol && campo.obligatorio ? true : undefined}
      aria-describedby={descritoPor(id, campo.ayuda, error)}
      className="flex min-w-0 flex-col gap-2 focus:outline-none"
      data-campo={campo.id}
    >
      <legend className={cn(fieldLabel, 'mb-1.5 text-pretty')}>
        <Etiqueta campo={campo} />
      </legend>
      {campo.ayuda && (
        <p id={`${id}-ayuda`} className={fieldHint}>
          {campo.ayuda}
        </p>
      )}
      {children}
      <MensajeError id={id} error={error} />
    </fieldset>
  );
}

function CampoOpciones({ campo, valor, error, onChange }: CampoProps<CampoDe<'opcion_unica'> | CampoDe<'si_no'>>) {
  return (
    <Grupo campo={campo} error={error} rol="radiogroup">
      <div className={cn('grid gap-2', campo.tipo === 'si_no' && 'sm:grid-cols-3')}>
        {campo.opciones.map((opcion) => (
          <label key={opcion} className={opcionClass(valor === opcion)}>
            <input
              type="radio"
              name={idDeCampo(campo.id)}
              value={opcion}
              checked={valor === opcion}
              onChange={() => onChange(opcion)}
              className={marcaClass}
            />
            <span className="min-w-0 text-pretty">{opcion}</span>
          </label>
        ))}
      </div>
    </Grupo>
  );
}

function CampoCasillas({ campo, valor, error, onChange }: CampoProps<CampoDe<'casillas'>>) {
  const marcadas = Array.isArray(valor) ? valor : [];
  const alternar = (opcion: string) => onChange(marcadas.includes(opcion) ? marcadas.filter((m) => m !== opcion) : [...marcadas, opcion]);
  return (
    <Grupo campo={campo} error={error}>
      {campo.opciones.map((opcion) => (
        <label key={opcion} className={opcionClass(marcadas.includes(opcion))}>
          <input
            type="checkbox"
            checked={marcadas.includes(opcion)}
            aria-invalid={error ? true : undefined}
            onChange={() => alternar(opcion)}
            className={marcaClass}
          />
          <span className="min-w-0 text-pretty">{opcion}</span>
        </label>
      ))}
    </Grupo>
  );
}

/** Declaración: la etiqueta es el título y la casilla lleva el texto que se acepta. */
function CampoAceptacion({ campo, valor, error, onChange }: CampoProps<CampoDe<'aceptacion'>>) {
  const aceptado = valor === true;
  return (
    <Grupo campo={campo} error={error}>
      <label className={opcionClass(aceptado)}>
        <input
          type="checkbox"
          checked={aceptado}
          required={campo.obligatorio}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onChange(e.target.checked)}
          className={marcaClass}
        />
        <span className="min-w-0 text-pretty whitespace-pre-line">{campo.texto}</span>
      </label>
    </Grupo>
  );
}
