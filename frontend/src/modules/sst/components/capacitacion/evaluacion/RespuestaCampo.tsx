import { useId } from 'react';
import type { PreguntaPublica } from '@volador/shared';
import { MAX_RESPUESTA_ABIERTA } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { choiceChecked, choiceIdle, fieldControl } from '@core/ui/tokens';
import { tituloDeGrupo } from '@volador/shared/evaluaciones/calificar';
import { opcionesDelGrupo, type RespuestaUi } from '@modules/sst/lib/evaluacion';
import { formatTemplate } from '@modules/sst/services/progress';
import type { EvaluacionTexts } from './Pantallas';

const opcionClass = (checked: boolean, disabled = false) =>
  cn(
    'flex min-h-12 items-start gap-3 rounded-lg border bg-surface px-3 py-3 text-sm text-ink',
    'transition-colors duration-150 motion-reduce:transition-none',
    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
    checked ? choiceChecked : choiceIdle,
    disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer',
  );

export interface RespuestaCampoProps {
  readonly pregunta: PreguntaPublica;
  readonly respuesta: RespuestaUi | undefined;
  readonly texts: EvaluacionTexts;
  readonly onChoose: (preguntaId: string, opcionId: string, grupoId?: string) => void;
  readonly onWrite: (preguntaId: string, texto: string) => void;
}

/** Campo de respuesta según el tipo: texto (abierta), grupos u opciones (única / varias / elegir N). */
export function RespuestaCampo(props: RespuestaCampoProps) {
  if (props.pregunta.tipo === 'abierta') return <CampoAbierto {...props} />;
  if (props.pregunta.tipo === 'grupos') return <CampoGrupos {...props} />;
  return <CampoOpciones {...props} />;
}

function CampoAbierto({ pregunta, respuesta, texts, onWrite }: RespuestaCampoProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-texto`} className="text-sm font-medium text-ink">
        {texts.openLabel}
      </label>
      <textarea
        id={`${id}-texto`}
        rows={4}
        maxLength={MAX_RESPUESTA_ABIERTA}
        value={respuesta?.texto ?? ''}
        placeholder={texts.openPlaceholder}
        onChange={(e) => onWrite(pregunta.id, e.target.value)}
        className={cn(fieldControl, 'py-2')}
      />
    </div>
  );
}

interface OpcionProps {
  readonly tipo: 'radio' | 'checkbox';
  readonly name: string;
  readonly opcion: PreguntaPublica['opciones'][number];
  readonly checked: boolean;
  readonly disabled?: boolean;
  readonly onChange: () => void;
}

/** Opción como tarjeta con su radio o casilla nativa. */
function Opcion({ tipo, name, opcion, checked, disabled = false, onChange }: OpcionProps) {
  return (
    <label className={opcionClass(checked, disabled)}>
      <input
        type={tipo}
        name={name}
        value={opcion.id}
        checked={checked}
        disabled={disabled || undefined}
        onChange={onChange}
        className="mt-0.5 size-4 shrink-0 accent-zinc-900 focus:outline-none"
      />
      <span className="text-pretty">{opcion.texto}</span>
    </label>
  );
}

function CampoGrupos({ pregunta, respuesta, texts, onChoose }: RespuestaCampoProps) {
  return (
    <div className="flex flex-col gap-4">
      {(pregunta.grupos ?? []).map((grupo, indice) => {
        const propias = respuesta?.grupos?.[grupo.id] ?? [];
        const unica = grupo.seleccionar === 1;
        return (
          <fieldset key={grupo.id} className="flex flex-col gap-2" data-grupo={grupo.id}>
            <legend className="mb-1 flex w-full items-baseline justify-between gap-2 text-sm font-medium text-ink">
              <span>{tituloDeGrupo(grupo.titulo, indice)}</span>
              <span className="font-mono text-xs text-ink-subtle tabular-nums">
                {unica
                  ? formatTemplate(texts.selectInGroup, { n: grupo.seleccionar })
                  : formatTemplate(texts.selectedCount, { n: propias.length, total: grupo.seleccionar })}
              </span>
            </legend>
            {opcionesDelGrupo(pregunta, grupo.id).map((opcion) => (
              <Opcion
                key={opcion.id}
                tipo={unica ? 'radio' : 'checkbox'}
                name={`pregunta-${pregunta.id}-${grupo.id}`}
                opcion={opcion}
                checked={propias.includes(opcion.id)}
                onChange={() => onChoose(pregunta.id, opcion.id, grupo.id)}
              />
            ))}
          </fieldset>
        );
      })}
    </div>
  );
}

function CampoOpciones({ pregunta, respuesta, texts, onChoose }: RespuestaCampoProps) {
  const ids = respuesta?.opcionIds ?? [];
  const multiple = pregunta.tipo !== 'unica';
  const limite = pregunta.tipo === 'multiple_n' ? (pregunta.seleccionar ?? 1) : null;
  const lleno = limite !== null && ids.length >= limite;
  return (
    <div className="flex flex-col gap-2">
      {limite !== null && (
        <p className="font-mono text-xs text-ink-subtle tabular-nums" aria-live="polite">
          {formatTemplate(texts.selectedCount, { n: ids.length, total: limite })}
        </p>
      )}
      {pregunta.opciones.map((opcion) => {
        const checked = ids.includes(opcion.id);
        return (
          <Opcion
            key={opcion.id}
            tipo={multiple ? 'checkbox' : 'radio'}
            name={`pregunta-${pregunta.id}`}
            opcion={opcion}
            checked={checked}
            // multiple_n lleno: las demás se atenúan hasta desmarcar una.
            disabled={lleno && !checked}
            onChange={() => onChoose(pregunta.id, opcion.id)}
          />
        );
      })}
    </div>
  );
}
