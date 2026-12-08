import type { ConfigEvaluacion, PreguntaEditable } from '@volador/shared';
import { MODOS_NOTA } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface, fieldControl, fieldHint, fieldLabel, focusRing } from '@core/ui/tokens';
import { formatTemplate } from '@modules/admin/lib/admin';
import { totalPuntos, type EditorEvaluacion, type TextsEvaluacionEditor } from '@modules/admin/services/useEvaluacionEditor';

interface PiezaProps {
  readonly id: string;
  readonly editor: EditorEvaluacion;
  readonly t: TextsEvaluacionEditor;
}

function textoEstado(enEdicion: boolean, editable: boolean, t: TextsEvaluacionEditor): string {
  if (enEdicion) return t.editandoBorrador;
  return editable ? t.crearBorradorHint : t.mostrandoPublicada;
}

/** Volver, título con las versiones, acciones del borrador, aviso y error (si no hay un diálogo abierto). */
export function EncabezadoEvaluacion({ editor, t, volverHref }: Omit<PiezaProps, 'id'> & { readonly volverHref: string }) {
  const { datos, version, enEdicion, ocupado, aviso, error, modal, acciones } = editor;
  const { borrador, publicada, editable, curso } = datos;
  const etiquetaVersion = (n: number) => formatTemplate(t.version, { n });
  return (
    <div className="flex flex-col gap-3">
      <a href={volverHref} className={cn('flex w-fit items-center gap-1 text-sm text-ink-secondary hover:text-ink', focusRing)}>
        <Icon name="arrow-left" className="size-4" />
        {t.volver}
      </a>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-ink">{curso.titulo}</h2>
        {publicada && (
          <Badge variant="success">
            {t.estados.publicado} · {etiquetaVersion(publicada.version)}
          </Badge>
        )}
        {borrador && (
          <Badge variant="warning">
            {t.estados.borrador} · {etiquetaVersion(borrador.version)}
          </Badge>
        )}
      </div>
      <p className="text-sm text-ink-secondary">{textoEstado(enEdicion, editable, t)}</p>
      <div className="flex flex-wrap gap-2">
        {editable && !borrador && (
          <Button icon="pencil" onClick={acciones.crearBorrador} disabled={ocupado}>
            {t.crearBorrador}
          </Button>
        )}
        {version && (
          <Button variant="outline" icon="eye" onClick={acciones.abrirVista} disabled={ocupado}>
            {t.vistaPrevia}
          </Button>
        )}
        {enEdicion && (
          <>
            <Button icon="send" onClick={acciones.abrirPublicar} disabled={ocupado}>
              {t.publicar}
            </Button>
            <Button variant="ghost" icon="undo" onClick={() => acciones.setModal({ tipo: 'descartar' })} disabled={ocupado}>
              {t.descartar}
            </Button>
          </>
        )}
      </div>
      <p aria-live="polite" className={cn('text-sm text-success', !aviso && 'sr-only')}>
        {aviso}
      </p>
      {!modal && <ErrorEditor error={error} />}
    </div>
  );
}

export function ErrorEditor({ error }: { readonly error: string | null }) {
  return (
    error && (
      <p role="alert" className="text-sm text-danger">
        {error}
      </p>
    )
  );
}

/** Reglas de la evaluación: preguntas por intento, modo de nota, nota mínima, intentos y orden. */
export function ConfigForm({ id, editor, t, config }: PiezaProps & { readonly config: ConfigEvaluacion }) {
  const { version, enEdicion, ocupado, acciones } = editor;
  const setConfig = acciones.setConfig;
  return (
    <form onSubmit={acciones.guardarConfig} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')} aria-labelledby={`${id}-config`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id={`${id}-config`} className="text-sm font-semibold text-ink">
          {t.config.title}
        </h3>
        <span className="font-mono text-xs text-ink-subtle">
          {formatTemplate(t.config.puntajeTotal, { n: totalPuntos(version?.preguntas ?? [], config) })}
        </span>
      </div>
      <fieldset disabled={!enEdicion || ocupado} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <NumeroCampo
          id={`${id}-ppi`}
          label={t.config.preguntasPorIntento}
          value={config.preguntasPorIntento}
          onChange={(n) => setConfig({ ...config, preguntasPorIntento: n })}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-modo`} className={fieldLabel}>
            {t.config.modoNota}
          </label>
          <select
            id={`${id}-modo`}
            value={config.modoNota}
            onChange={(ev) => setConfig({ ...config, modoNota: MODOS_NOTA.find((m) => m === ev.target.value) ?? 'puntaje' })}
            className={fieldControl}
          >
            {MODOS_NOTA.map((m) => (
              <option key={m} value={m}>
                {t.config.modos[m]}
              </option>
            ))}
          </select>
        </div>
        <NumeroCampo
          id={`${id}-nota`}
          label={t.config.notaMinima}
          hint={t.config.notaMinimaHint}
          value={config.notaMinima}
          onChange={(n) => setConfig({ ...config, notaMinima: n })}
        />
        <NumeroCampo
          id={`${id}-intentos`}
          label={t.config.maxIntentos}
          value={config.maxIntentos}
          onChange={(n) => setConfig({ ...config, maxIntentos: n })}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-orden`} className={fieldLabel}>
            {t.config.orden}
          </label>
          <select
            id={`${id}-orden`}
            value={config.ordenFijo ? 'fijo' : 'aleatorio'}
            onChange={(ev) => setConfig({ ...config, ordenFijo: ev.target.value === 'fijo' })}
            className={fieldControl}
          >
            <option value="aleatorio">{t.config.ordenAleatorio}</option>
            <option value="fijo">{t.config.ordenFijo}</option>
          </select>
        </div>
      </fieldset>
      {enEdicion && (
        <div>
          <Button type="submit" variant="outline" icon="check" disabled={ocupado}>
            {t.config.guardar}
          </Button>
        </div>
      )}
    </form>
  );
}

function NumeroCampo({
  id,
  label,
  hint,
  value,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly value: number;
  readonly onChange: (n: number) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label}
      </label>
      <input
        id={id}
        type="number"
        inputMode="numeric"
        min={1}
        value={value}
        onChange={(ev) => onChange(Math.max(1, Math.trunc(Number(ev.target.value)) || 1))}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className={cn(fieldControl, 'font-mono')}
      />
      {hint && (
        <p id={`${id}-hint`} className={fieldHint}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** Preguntas de la versión con sus opciones (y la clave, en el borrador o la publicada); en edición, ordenar y editar. */
export function ListaPreguntas({ id, editor, t, preguntas }: PiezaProps & { readonly preguntas: readonly PreguntaEditable[] }) {
  const { enEdicion, ocupado, acciones } = editor;
  return (
    <section className={cn(cardSurface, 'flex flex-col')} aria-labelledby={`${id}-preguntas`}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4 sm:p-5">
        <h3 id={`${id}-preguntas`} className="text-sm font-semibold text-ink">
          {t.preguntas.title} <span className="font-mono text-ink-subtle">({preguntas.length})</span>
        </h3>
        {enEdicion && (
          <Button size="sm" icon="plus" onClick={() => acciones.setModal({ tipo: 'pregunta', pregunta: null })} disabled={ocupado}>
            {t.preguntas.agregar}
          </Button>
        )}
      </div>
      {preguntas.length === 0 ? (
        <p className="p-5 text-sm text-ink-secondary">{t.preguntas.vacio}</p>
      ) : (
        <ol className="divide-y divide-line-soft">
          {preguntas.map((p, i) => (
            <li key={p.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:p-5">
              <DetallePregunta p={p} i={i} t={t} />
              {enEdicion && <AccionesPregunta p={p} i={i} total={preguntas.length} editor={editor} t={t} />}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function DetallePregunta({ p, i, t }: { readonly p: PreguntaEditable; readonly i: number; readonly t: TextsEvaluacionEditor }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <p className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
        <span className="font-mono">{i + 1}.</span>
        <span>{t.tipos[p.tipo]}</span>
        <span aria-hidden="true">·</span>
        <span className="font-mono">{p.califica ? formatTemplate(t.preguntas.puntos, { n: p.puntos }) : t.preguntas.noCalifica}</span>
        {p.tipo === 'multiple_n' && p.seleccionar !== null && <span className="font-mono">({p.seleccionar})</span>}
      </p>
      <p className="text-sm font-medium text-pretty text-ink">{p.enunciado}</p>
      {p.ayuda && <p className="text-xs text-pretty text-ink-secondary">{p.ayuda}</p>}
      {p.opciones.length > 0 && (
        <ul className="mt-1 flex flex-col gap-1">
          {p.opciones.map((o) => {
            const clave = o.esCorrecta && p.califica;
            return (
              <li key={o.id} className="flex flex-wrap items-center gap-2 text-sm text-ink-secondary">
                <Icon
                  name={clave ? 'circle-check' : 'chevron-right'}
                  className={cn('size-4 shrink-0', clave ? 'text-success' : 'text-ink-subtle')}
                />
                <span className={cn(clave && 'text-ink')}>{o.texto}</span>
                {clave && <span className="sr-only">({t.preguntas.correcta})</span>}
                {o.grupo && <Badge variant="mono">{p.grupos?.find((g) => g.id === o.grupo)?.titulo ?? o.grupo}</Badge>}
                {o.fija && <Badge>{t.preguntas.fija}</Badge>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

interface AccionesPreguntaProps {
  readonly p: PreguntaEditable;
  readonly i: number;
  readonly total: number;
  readonly editor: EditorEvaluacion;
  readonly t: TextsEvaluacionEditor;
}

function AccionesPregunta({ p, i, total, editor, t }: AccionesPreguntaProps) {
  const { ocupado, acciones } = editor;
  return (
    <div className="flex shrink-0 gap-1">
      <IconButton icon="arrow-up" label={t.preguntas.subir} disabled={ocupado || i === 0} onClick={() => acciones.mover(p.id, 'subir')} />
      <IconButton
        icon="arrow-down"
        label={t.preguntas.bajar}
        disabled={ocupado || i === total - 1}
        onClick={() => acciones.mover(p.id, 'bajar')}
      />
      <IconButton
        icon="pencil"
        label={t.preguntas.editar}
        disabled={ocupado}
        onClick={() => acciones.setModal({ tipo: 'pregunta', pregunta: p })}
      />
      <IconButton
        icon="x"
        tone="danger"
        label={t.preguntas.quitar}
        disabled={ocupado}
        onClick={() => acciones.setModal({ tipo: 'quitar', pregunta: p })}
      />
    </div>
  );
}
