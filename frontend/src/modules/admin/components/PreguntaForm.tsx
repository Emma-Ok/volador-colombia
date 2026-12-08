import { useId } from 'react';
import type { PreguntaEditable, PreguntaPayload } from '@volador/shared';
import { REGLAS_CONTENIDO, TIPOS_PREGUNTA } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { AdminEvaluacionesTexts } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import {
  enteroPositivo,
  usePreguntaForm,
  type AccionesPregunta,
  type Estado,
  type OpcionForm,
} from '@modules/admin/services/usePreguntaForm';

export interface PreguntaFormProps {
  readonly inicial: PreguntaEditable | null;
  readonly texts: Pick<AdminEvaluacionesTexts, 'form' | 'tipos'>;
  readonly enviando: boolean;
  readonly error: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (pregunta: PreguntaPayload) => void;
}

type Texts = PreguntaFormProps['texts'];

/**
 * Formulario de una pregunta del borrador: tipo, enunciado, puntos, opciones con su clave y grupos. Valida con las
 * mismas reglas que el servidor (`@volador/shared/contenido-reglas`) antes de enviar.
 */
export function PreguntaForm({ inicial, texts, enviando, error, onCancel, onSubmit }: PreguntaFormProps) {
  const t = texts.form;
  const id = useId();
  const { e, errores, vacias, intentado, enviar, acciones, puedeAgregarOpcion } = usePreguntaForm(inicial, t.enunciado, onSubmit);

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
      <CamposBase id={id} e={e} texts={texts} acciones={acciones} />

      {e.tipo === 'abierta' ? (
        <p className={fieldHint}>{t.abiertaHint}</p>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={e.califica}
              onChange={(ev) => acciones.cambiar({ califica: ev.target.checked })}
              className="mt-0.5 size-4 accent-brand"
            />
            <span className="flex flex-col">
              <span className="font-medium">{t.califica}</span>
              <span className={fieldHint}>{t.calificaHint}</span>
            </span>
          </label>

          {e.tipo === 'multiple_n' && (
            <div className="flex flex-col gap-1.5 sm:max-w-48">
              <label htmlFor={`${id}-seleccionar`} className={fieldLabel}>
                {t.seleccionar}
              </label>
              <input
                id={`${id}-seleccionar`}
                type="number"
                inputMode="numeric"
                min={1}
                max={REGLAS_CONTENIDO.maxOpciones}
                value={e.seleccionar}
                onChange={(ev) => acciones.cambiar({ seleccionar: enteroPositivo(ev.target.value) })}
                className={cn(fieldControl, 'font-mono')}
              />
            </div>
          )}

          {e.tipo === 'grupos' && <GruposFieldset id={id} e={e} texts={texts} acciones={acciones} />}

          <OpcionesFieldset id={id} e={e} texts={texts} acciones={acciones} puedeAgregar={puedeAgregarOpcion} />
        </>
      )}

      {intentado && (errores.length > 0 || vacias) && <ErroresPregunta errores={errores} vacias={vacias} texts={texts} />}
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="outline" onClick={onCancel} disabled={enviando}>
          {t.cancelar}
        </Button>
        <Button type="submit" icon="check" disabled={enviando} aria-disabled={enviando}>
          {t.guardar}
        </Button>
      </div>
    </form>
  );
}

interface PiezaProps {
  readonly id: string;
  readonly e: Estado;
  readonly texts: Texts;
  readonly acciones: AccionesPregunta;
}

/** Tipo, puntos, enunciado y ayuda. */
function CamposBase({ id, e, texts, acciones }: PiezaProps) {
  const t = texts.form;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-tipo`} className={fieldLabel}>
            {t.tipo}
          </label>
          <select id={`${id}-tipo`} value={e.tipo} onChange={(ev) => acciones.cambiarTipo(ev.target.value)} className={fieldControl}>
            {TIPOS_PREGUNTA.map((tipo) => (
              <option key={tipo} value={tipo}>
                {texts.tipos[tipo]}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-puntos`} className={fieldLabel}>
            {t.puntos}
          </label>
          <input
            id={`${id}-puntos`}
            type="number"
            inputMode="numeric"
            min={1}
            max={REGLAS_CONTENIDO.maxPuntos}
            value={e.puntos}
            onChange={(ev) => acciones.cambiar({ puntos: enteroPositivo(ev.target.value) })}
            className={cn(fieldControl, 'font-mono')}
          />
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-enunciado`} className={fieldLabel}>
          {t.enunciado}
        </label>
        <textarea
          id={`${id}-enunciado`}
          rows={2}
          maxLength={REGLAS_CONTENIDO.maxEnunciado}
          value={e.enunciado}
          onChange={(ev) => acciones.cambiar({ enunciado: ev.target.value })}
          aria-required
          className={cn(fieldControl, 'py-2')}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-ayuda`} className={fieldLabel}>
          {t.ayuda}
        </label>
        <input
          id={`${id}-ayuda`}
          value={e.ayuda}
          maxLength={REGLAS_CONTENIDO.maxEnunciado}
          onChange={(ev) => acciones.cambiar({ ayuda: ev.target.value })}
          aria-describedby={`${id}-ayuda-hint`}
          className={fieldControl}
        />
        <p id={`${id}-ayuda-hint`} className={fieldHint}>
          {t.ayudaHint}
        </p>
      </div>
    </>
  );
}

/** Grupos de opciones (título y cuántas elegir de cada uno). */
function GruposFieldset({ id, e, texts, acciones }: PiezaProps) {
  const t = texts.form;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={cn(fieldLabel, 'mb-1.5')}>{t.grupos}</legend>
      {e.grupos.map((g, i) => (
        <div key={g.id} className="flex items-end gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <label htmlFor={`${id}-g-${g.id}`} className="sr-only">
              {t.grupoTitulo}
            </label>
            <input
              id={`${id}-g-${g.id}`}
              value={g.titulo}
              placeholder={t.grupoTitulo}
              onChange={(ev) => acciones.cambiarGrupo(i, { titulo: ev.target.value })}
              className={fieldControl}
            />
          </div>
          <div className="flex w-20 flex-col gap-1">
            <label htmlFor={`${id}-gs-${g.id}`} className="text-xs text-ink-subtle">
              {t.grupoSeleccionar}
            </label>
            <input
              id={`${id}-gs-${g.id}`}
              type="number"
              min={1}
              value={g.seleccionar}
              onChange={(ev) => acciones.cambiarGrupo(i, { seleccionar: enteroPositivo(ev.target.value) })}
              className={cn(fieldControl, 'font-mono')}
            />
          </div>
          <IconButton icon="x" label={t.quitarGrupo} tone="danger" onClick={() => acciones.quitarGrupo(i, g.id)} />
        </div>
      ))}
      <div>
        <Button variant="outline" size="sm" icon="plus" onClick={acciones.agregarGrupo}>
          {t.agregarGrupo}
        </Button>
      </div>
    </fieldset>
  );
}

/** Opciones con su texto, clave, posición fija y grupo. */
function OpcionesFieldset({ id, e, texts, acciones, puedeAgregar }: PiezaProps & { readonly puedeAgregar: boolean }) {
  const t = texts.form;
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={cn(fieldLabel, 'mb-1.5')}>{t.opciones}</legend>
      {e.opciones.map((o, i) => (
        // Las opciones no tienen id propio hasta guardarse: su posición es su identidad en el formulario.
        <OpcionFila key={i} id={id} i={i} o={o} e={e} texts={texts} acciones={acciones} />
      ))}
      {puedeAgregar && (
        <div>
          <Button variant="outline" size="sm" icon="plus" onClick={acciones.agregarOpcion}>
            {t.agregarOpcion}
          </Button>
        </div>
      )}
    </fieldset>
  );
}

function OpcionFila({ id, i, o, e, texts, acciones }: PiezaProps & { readonly i: number; readonly o: OpcionForm }) {
  const t = texts.form;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line p-3">
      <div className="flex items-start gap-2">
        <label htmlFor={`${id}-o-${i}`} className="sr-only">
          {formatTemplate(t.opcionTexto, { n: i + 1 })}
        </label>
        <input
          id={`${id}-o-${i}`}
          value={o.texto}
          maxLength={REGLAS_CONTENIDO.maxTextoOpcion}
          placeholder={formatTemplate(t.opcionTexto, { n: i + 1 })}
          onChange={(ev) => acciones.cambiarOpcion(i, { texto: ev.target.value })}
          className={cn(fieldControl, 'min-w-0 flex-1')}
        />
        <IconButton icon="x" label={formatTemplate(t.quitarOpcion, { n: i + 1 })} tone="danger" onClick={() => acciones.quitarOpcion(i)} />
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink">
        {e.califica && (
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={o.esCorrecta}
              onChange={(ev) => acciones.cambiarOpcion(i, { esCorrecta: ev.target.checked })}
              className="size-4 accent-brand"
            />
            {t.opcionCorrecta}
          </label>
        )}
        <label className="flex min-h-11 items-center gap-2">
          <input
            type="checkbox"
            checked={o.fija}
            onChange={(ev) => acciones.cambiarOpcion(i, { fija: ev.target.checked })}
            className="size-4 accent-brand"
          />
          {t.opcionFija}
        </label>
        {e.tipo === 'grupos' && (
          <label className="flex items-center gap-2">
            <span>{t.opcionGrupo}</span>
            <select
              value={o.grupo ?? ''}
              onChange={(ev) => acciones.cambiarOpcion(i, { grupo: ev.target.value || null })}
              className={cn(fieldControl, 'h-9 w-auto')}
            >
              <option value="">—</option>
              {e.grupos.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.titulo || g.id}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}

function ErroresPregunta({
  errores,
  vacias,
  texts,
}: {
  readonly errores: readonly string[];
  readonly vacias: boolean;
  readonly texts: Texts;
}) {
  return (
    <ul
      role="alert"
      className="flex list-disc flex-col gap-1 rounded-lg border border-danger-line bg-danger-soft py-2 pr-3 pl-7 text-sm text-danger"
    >
      {vacias && <li>{formatTemplate(texts.form.opcionTexto, { n: '' }).trim()}</li>}
      {errores.map((m) => (
        <li key={m}>{m}</li>
      ))}
    </ul>
  );
}
