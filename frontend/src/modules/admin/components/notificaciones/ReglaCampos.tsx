import { useRef } from 'react';
import type { AdminDestino } from '@volador/shared';
import {
  DESTINATARIOS_NOTIFICACION,
  LIMITES_NOTIFICACION,
  VARIABLES_POR_EVENTO,
  type EventoNotificacion,
  type VariablePlantilla,
} from '@volador/shared/notificaciones-reglas';
import { choiceChecked, choiceIdle, fieldControl, fieldError, fieldHint, fieldLabel, focusRing } from '@core/ui/tokens';
import { cn } from '@core/lib/cn';
import type { NotificacionesTexts } from '@modules/admin/data/admin.notificaciones.data';
import { insertarVariable, type CampoPlantilla, type EditorRegla } from '@modules/admin/services/useReglaNotificacion';

type Textos = Pick<NotificacionesTexts, 'reglas' | 'variables' | 'destinatarios'>;

const opcionClass = (checked: boolean) =>
  cn(
    'flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border bg-surface px-3 py-2.5 text-label text-ink',
    'has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-focus has-[:focus-visible]:ring-offset-2',
    checked ? choiceChecked : choiceIdle,
  );

/** Interruptor accesible (`role="switch"`): el estado va escrito al lado, no solo en el color. */
export function Interruptor({
  id,
  activo,
  onCambiar,
  textos,
}: {
  readonly id: string;
  readonly activo: boolean;
  readonly onCambiar: (v: boolean) => void;
  readonly textos: Textos;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={activo}
        onClick={() => onCambiar(!activo)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors duration-150 motion-reduce:transition-none',
          activo ? 'border-brand bg-brand' : 'border-line-control bg-surface-muted',
          focusRing,
        )}
      >
        <span className="sr-only">{textos.reglas.activa}</span>
        <span
          aria-hidden="true"
          className={cn(
            'inline-block size-4 rounded-full bg-white shadow transition-transform duration-150 motion-reduce:transition-none',
            activo ? 'translate-x-6' : 'translate-x-1 ring-1 ring-line-control',
          )}
        />
      </button>
      <label htmlFor={id} className={cn('text-label font-medium', activo ? 'text-success' : 'text-ink-secondary')}>
        {activo ? textos.reglas.activa : textos.reglas.inactiva}
      </label>
    </div>
  );
}

/** Chips de las variables del evento: cada uno inserta `{variable}` en el campo. */
function ChipsVariables({
  evento,
  campo,
  onInsertar,
  textos,
}: {
  readonly evento: EventoNotificacion;
  readonly campo: string;
  readonly onInsertar: (v: VariablePlantilla) => void;
  readonly textos: Textos;
}) {
  return VARIABLES_POR_EVENTO[evento].map((v) => (
    <button
      key={v}
      type="button"
      onClick={() => onInsertar(v)}
      aria-label={`${textos.variables[v]}: insertar {${v}} en ${campo}`}
      className={cn(
        'rounded-md border border-line bg-surface-muted px-2 py-0.5 font-mono text-caption text-zinc-700 hover:border-ink',
        focusRing,
      )}
    >
      {`{${v}}`}
    </button>
  ));
}

/** Título o mensaje con chips de las variables del evento (insertan en la posición del cursor) y contador. */
export function CampoPlantilla({
  idBase,
  campo,
  evento,
  editor,
  textos,
}: {
  readonly idBase: string;
  readonly campo: CampoPlantilla;
  readonly evento: EventoNotificacion;
  readonly editor: EditorRegla;
  readonly textos: Textos;
}) {
  const ref = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const id = `${idBase}-${campo}`;
  const valor = editor.borrador[campo];
  const error = editor.errores[campo];
  const maximo = campo === 'tituloPlantilla' ? LIMITES_NOTIFICACION.titulo : LIMITES_NOTIFICACION.mensaje;
  const etiqueta = campo === 'tituloPlantilla' ? textos.reglas.titulo : textos.reglas.mensaje;

  const insertar = (variable: VariablePlantilla) => {
    const { texto, cursor } = insertarVariable(valor, variable, ref.current?.selectionStart ?? null);
    editor.cambiar({ [campo]: texto });
    requestAnimationFrame(() => {
      ref.current?.focus();
      ref.current?.setSelectionRange(cursor, cursor);
    });
  };
  const comunes = {
    id,
    ref,
    value: valor,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': `${id}-ayuda${error ? ` ${id}-error` : ''}`,
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {etiqueta}
      </label>
      {campo === 'tituloPlantilla' ? (
        <input
          {...comunes}
          type="text"
          onChange={(e) => editor.cambiar({ [campo]: e.target.value })}
          className={cn(fieldControl, 'h-11')}
        />
      ) : (
        <textarea
          {...comunes}
          rows={3}
          onChange={(e) => editor.cambiar({ [campo]: e.target.value })}
          className={cn(fieldControl, 'py-2')}
        />
      )}
      <div id={`${id}-ayuda`} className="flex flex-wrap items-center gap-1.5">
        <span className={fieldHint}>{textos.reglas.variables}</span>
        <ChipsVariables evento={evento} campo={etiqueta.toLowerCase()} onInsertar={insertar} textos={textos} />
        <span className={cn(fieldHint, 'ml-auto tabular-nums')}>
          {textos.reglas.caracteres.replace('{n}', String(valor.length)).replace('{max}', String(maximo))}
        </span>
      </div>
      {error && (
        <p id={`${id}-error`} className={fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Todos los SST o administradores específicos (cualquier rol activo de la empresa). */
export function CampoDestinatarios({
  idBase,
  editor,
  admins,
  textos,
}: {
  readonly idBase: string;
  readonly editor: EditorRegla;
  readonly admins: readonly AdminDestino[];
  readonly textos: Textos;
}) {
  const { destinatarios, adminsDestino } = editor.borrador;
  const error = editor.errores.adminsDestino;
  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={error ? `${idBase}-dest-error` : undefined}>
      <legend className={cn(fieldLabel, 'mb-1.5')}>{textos.reglas.destinatarios}</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {DESTINATARIOS_NOTIFICACION.map((d) => (
          <label key={d} className={opcionClass(destinatarios === d)}>
            <input
              type="radio"
              name={`${idBase}-destinatarios`}
              checked={destinatarios === d}
              onChange={() => editor.destinatarios(d)}
              className="mt-0.5 size-4 shrink-0 accent-zinc-900"
            />
            <span>{textos.destinatarios[d]}</span>
          </label>
        ))}
      </div>
      {destinatarios === 'especificos' && (
        <ul className="flex flex-col gap-1.5 pl-1">
          {admins.length === 0 && <li className={fieldHint}>{textos.reglas.sinAdmins}</li>}
          {admins.map((a) => (
            <li key={a.id}>
              <label className="flex min-h-9 cursor-pointer items-center gap-3 text-label text-ink">
                <input
                  type="checkbox"
                  checked={adminsDestino.includes(a.id)}
                  onChange={() => editor.alternarAdmin(a.id)}
                  className="size-4 shrink-0 accent-zinc-900"
                />
                <span className="min-w-0 truncate">
                  {a.nombre ?? a.email}
                  {a.nombre && <span className="text-ink-subtle"> · {a.email}</span>}
                  {a.rol === 'consulta' && <span className="text-ink-subtle"> ({textos.reglas.rolConsulta})</span>}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p id={`${idBase}-dest-error`} className={fieldError}>
          {error}
        </p>
      )}
    </fieldset>
  );
}

/** Días sin avance de la inscripción estancada. */
export function CampoDias({ idBase, editor, textos }: { readonly idBase: string; readonly editor: EditorRegla; readonly textos: Textos }) {
  const id = `${idBase}-dias`;
  const error = editor.errores.dias;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {textos.reglas.dias}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={LIMITES_NOTIFICACION.diasMin}
        max={LIMITES_NOTIFICACION.diasMax}
        value={editor.borrador.parametros.dias ?? ''}
        onChange={(e) => editor.dias(Number.parseInt(e.target.value, 10))}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-ayuda${error ? ` ${id}-error` : ''}`}
        className={cn(fieldControl, 'h-11 w-32')}
      />
      <p id={`${id}-ayuda`} className={fieldHint}>
        {textos.reglas.diasAyuda}
      </p>
      {error && (
        <p id={`${id}-error`} className={fieldError}>
          {error}
        </p>
      )}
    </div>
  );
}
