import { useId, useState, type SubmitEvent } from 'react';
import type { PreguntaEditable, PreguntaPayload } from '@volador/shared';
import { erroresPregunta } from '@volador/shared/contenido-reglas';
import { REGLAS_CONTENIDO, TIPOS_PREGUNTA, type TipoPregunta } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { AdminEvaluacionesTexts } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';

interface OpcionForm {
  readonly texto: string;
  readonly esCorrecta: boolean;
  readonly grupo: string | null;
  readonly fija: boolean;
}

interface GrupoForm {
  readonly id: string;
  readonly titulo: string;
  readonly seleccionar: number;
}

interface Estado {
  readonly tipo: TipoPregunta;
  readonly enunciado: string;
  readonly ayuda: string;
  readonly califica: boolean;
  readonly puntos: number;
  readonly seleccionar: number;
  readonly grupos: readonly GrupoForm[];
  readonly opciones: readonly OpcionForm[];
}

const OPCION_VACIA: OpcionForm = { texto: '', esCorrecta: false, grupo: null, fija: false };

function inicialDe(p: PreguntaEditable | null): Estado {
  if (!p) {
    return { tipo: 'unica', enunciado: '', ayuda: '', califica: true, puntos: 1, seleccionar: 2, grupos: [], opciones: [OPCION_VACIA, OPCION_VACIA] };
  }
  return {
    tipo: p.tipo,
    enunciado: p.enunciado,
    ayuda: p.ayuda ?? '',
    califica: p.califica,
    puntos: p.puntos,
    seleccionar: p.seleccionar ?? 2,
    grupos: p.grupos ?? [],
    opciones: p.opciones.map(({ texto, esCorrecta, grupo, fija }) => ({ texto, esCorrecta, grupo, fija })),
  };
}

/** Estado del formulario → payload de la API (lo que no aplica al tipo se limpia). */
function aPayload(e: Estado): PreguntaPayload {
  const abierta = e.tipo === 'abierta';
  const grupos = e.tipo === 'grupos';
  return {
    tipo: e.tipo,
    enunciado: e.enunciado.trim(),
    ayuda: e.ayuda.trim() || null,
    califica: abierta ? false : e.califica,
    puntos: e.puntos,
    seleccionar: e.tipo === 'multiple_n' ? e.seleccionar : null,
    grupos: grupos ? e.grupos.map((g) => ({ ...g, titulo: g.titulo.trim() })) : null,
    opciones: abierta ? [] : e.opciones.map((o) => ({ texto: o.texto.trim(), esCorrecta: o.esCorrecta, grupo: grupos ? o.grupo : null, fija: o.fija })),
  };
}

export interface PreguntaFormProps {
  readonly inicial: PreguntaEditable | null;
  readonly texts: Pick<AdminEvaluacionesTexts, 'form' | 'tipos'>;
  readonly enviando: boolean;
  readonly error: string | null;
  readonly onCancel: () => void;
  readonly onSubmit: (pregunta: PreguntaPayload) => void;
}

/**
 * Formulario de una pregunta del borrador: tipo, enunciado, puntos, opciones con su clave y grupos. Valida con las
 * mismas reglas que el servidor (`@volador/shared/contenido-reglas`) antes de enviar.
 */
export function PreguntaForm({ inicial, texts, enviando, error, onCancel, onSubmit }: PreguntaFormProps) {
  const t = texts.form;
  const id = useId();
  const [e, setE] = useState<Estado>(() => inicialDe(inicial));
  const [intentado, setIntentado] = useState(false);
  const payload = aPayload(e);
  const errores = [...(payload.enunciado ? [] : [t.enunciado]), ...erroresPregunta(payload)];
  const vacias = payload.opciones.some((o) => o.texto === '');

  const cambiar = (parcial: Partial<Estado>) => setE((prev) => ({ ...prev, ...parcial }));
  const cambiarOpcion = (i: number, parcial: Partial<OpcionForm>) =>
    setE((prev) => ({
      ...prev,
      opciones: prev.opciones.map((o, j) => {
        if (j === i) return { ...o, ...parcial };
        // Selección única: marcar una desmarca las demás.
        return prev.tipo === 'unica' && parcial.esCorrecta ? { ...o, esCorrecta: false } : o;
      }),
    }));
  const cambiarGrupo = (i: number, parcial: Partial<GrupoForm>) =>
    setE((prev) => ({ ...prev, grupos: prev.grupos.map((g, j) => (j === i ? { ...g, ...parcial } : g)) }));
  const agregarGrupo = () =>
    setE((prev) => {
      const n = Math.max(0, ...prev.grupos.map((g) => Number(g.id.replace(/\D/g, '')) || 0)) + 1;
      return { ...prev, grupos: [...prev.grupos, { id: `g${n}`, titulo: '', seleccionar: 1 }] };
    });

  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    setIntentado(true);
    if (errores.length === 0 && !vacias) onSubmit(payload);
  };

  const abierta = e.tipo === 'abierta';
  return (
    <form onSubmit={enviar} className="flex flex-col gap-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${id}-tipo`} className={fieldLabel}>
            {t.tipo}
          </label>
          <select
            id={`${id}-tipo`}
            value={e.tipo}
            onChange={(ev) => {
              const tipo = TIPOS_PREGUNTA.find((x) => x === ev.target.value) ?? 'unica';
              cambiar({ tipo, califica: tipo === 'abierta' ? false : e.tipo === 'abierta' ? true : e.califica });
            }}
            className={fieldControl}
          >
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
            onChange={(ev) => cambiar({ puntos: Math.max(1, Math.trunc(Number(ev.target.value)) || 1) })}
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
          onChange={(ev) => cambiar({ enunciado: ev.target.value })}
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
          onChange={(ev) => cambiar({ ayuda: ev.target.value })}
          aria-describedby={`${id}-ayuda-hint`}
          className={fieldControl}
        />
        <p id={`${id}-ayuda-hint`} className={fieldHint}>
          {t.ayudaHint}
        </p>
      </div>

      {abierta ? (
        <p className={fieldHint}>{t.abiertaHint}</p>
      ) : (
        <>
          <label className="flex items-start gap-2 text-sm text-ink">
            <input
              type="checkbox"
              checked={e.califica}
              onChange={(ev) => cambiar({ califica: ev.target.checked })}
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
                onChange={(ev) => cambiar({ seleccionar: Math.max(1, Math.trunc(Number(ev.target.value)) || 1) })}
                className={cn(fieldControl, 'font-mono')}
              />
            </div>
          )}

          {e.tipo === 'grupos' && (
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
                      onChange={(ev) => cambiarGrupo(i, { titulo: ev.target.value })}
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
                      onChange={(ev) => cambiarGrupo(i, { seleccionar: Math.max(1, Math.trunc(Number(ev.target.value)) || 1) })}
                      className={cn(fieldControl, 'font-mono')}
                    />
                  </div>
                  <IconButton
                    icon="x"
                    label={t.quitarGrupo}
                    tone="danger"
                    onClick={() =>
                      setE((prev) => ({
                        ...prev,
                        grupos: prev.grupos.filter((_, j) => j !== i),
                        opciones: prev.opciones.map((o) => (o.grupo === g.id ? { ...o, grupo: null } : o)),
                      }))
                    }
                  />
                </div>
              ))}
              <div>
                <Button variant="outline" size="sm" icon="plus" onClick={agregarGrupo}>
                  {t.agregarGrupo}
                </Button>
              </div>
            </fieldset>
          )}

          <fieldset className="flex flex-col gap-2">
            <legend className={cn(fieldLabel, 'mb-1.5')}>{t.opciones}</legend>
            {e.opciones.map((o, i) => (
              // Las opciones no tienen id propio hasta guardarse: su posición es su identidad en el formulario.
              <div key={i} className="flex flex-col gap-2 rounded-lg border border-line p-3">
                <div className="flex items-start gap-2">
                  <label htmlFor={`${id}-o-${i}`} className="sr-only">
                    {formatTemplate(t.opcionTexto, { n: i + 1 })}
                  </label>
                  <input
                    id={`${id}-o-${i}`}
                    value={o.texto}
                    maxLength={REGLAS_CONTENIDO.maxTextoOpcion}
                    placeholder={formatTemplate(t.opcionTexto, { n: i + 1 })}
                    onChange={(ev) => cambiarOpcion(i, { texto: ev.target.value })}
                    className={cn(fieldControl, 'min-w-0 flex-1')}
                  />
                  <IconButton
                    icon="x"
                    label={formatTemplate(t.quitarOpcion, { n: i + 1 })}
                    tone="danger"
                    onClick={() => setE((prev) => ({ ...prev, opciones: prev.opciones.filter((_, j) => j !== i) }))}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink">
                  {e.califica && (
                    <label className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={o.esCorrecta}
                        onChange={(ev) => cambiarOpcion(i, { esCorrecta: ev.target.checked })}
                        className="size-4 accent-brand"
                      />
                      {t.opcionCorrecta}
                    </label>
                  )}
                  <label className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      checked={o.fija}
                      onChange={(ev) => cambiarOpcion(i, { fija: ev.target.checked })}
                      className="size-4 accent-brand"
                    />
                    {t.opcionFija}
                  </label>
                  {e.tipo === 'grupos' && (
                    <label className="flex items-center gap-2">
                      <span>{t.opcionGrupo}</span>
                      <select
                        value={o.grupo ?? ''}
                        onChange={(ev) => cambiarOpcion(i, { grupo: ev.target.value || null })}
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
            ))}
            {e.opciones.length < REGLAS_CONTENIDO.maxOpciones && (
              <div>
                <Button
                  variant="outline"
                  size="sm"
                  icon="plus"
                  onClick={() => setE((prev) => ({ ...prev, opciones: [...prev.opciones, OPCION_VACIA] }))}
                >
                  {t.agregarOpcion}
                </Button>
              </div>
            )}
          </fieldset>
        </>
      )}

      {intentado && (errores.length > 0 || vacias) && (
        <ul role="alert" className="flex list-disc flex-col gap-1 rounded-lg border border-danger-line bg-danger-soft py-2 pr-3 pl-7 text-sm text-danger">
          {vacias && <li>{formatTemplate(t.opcionTexto, { n: '' }).trim()}</li>}
          {errores.map((m) => (
            <li key={m}>{m}</li>
          ))}
        </ul>
      )}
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
