import { useEffect, useId, useState, type SubmitEvent } from 'react';
import type {
  ConfigEvaluacion,
  EvaluacionContenido,
  PreguntaEditable,
  PreguntaPayload,
  ResumenCambios,
  VistaPreviaEvaluacion,
} from '@volador/shared';
import { MODOS_NOTA, type EstadoVersion } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { TooltipProvider } from '@core/ui/primitives/tooltip';
import { cardSurface, fieldControl, fieldHint, fieldLabel, focusRing } from '@core/ui/tokens';
import type { AdminEvaluacionesTexts } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import { contenidoApi, type AdminResult } from '@modules/admin/services/adminApi';
import { PreguntaForm } from '@modules/admin/components/PreguntaForm';

export interface EvaluacionEditorProps {
  readonly inicial: EvaluacionContenido;
  readonly volverHref: string;
  readonly texts: AdminEvaluacionesTexts & { readonly estados: Readonly<Record<EstadoVersion, string>>; readonly version: string };
  readonly networkError: string;
}

type Modal =
  | { readonly tipo: 'pregunta'; readonly pregunta: PreguntaEditable | null }
  | { readonly tipo: 'quitar'; readonly pregunta: PreguntaEditable }
  | { readonly tipo: 'vista'; readonly datos: VistaPreviaEvaluacion | null }
  | { readonly tipo: 'publicar'; readonly resumen: ResumenCambios | null }
  | { readonly tipo: 'descartar' }
  | null;

/**
 * Editor de la evaluación de un curso (isla). El rol `sst` edita el borrador (reglas, preguntas, orden, claves),
 * revisa la vista previa sin claves y publica tras ver el resumen de cambios; el rol `consulta` solo ve.
 * Cada acción devuelve el detalle actualizado del servidor (fuente de verdad).
 */
export function EvaluacionEditor({ inicial, volverHref, texts: t, networkError }: EvaluacionEditorProps) {
  const id = useId();
  const [datos, setDatos] = useState(inicial);
  const [modal, setModal] = useState<Modal>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const { borrador, publicada, editable, curso } = datos;
  const version = borrador ?? publicada;
  const enEdicion = editable && borrador !== null;
  const [config, setConfig] = useState<ConfigEvaluacion | null>(version?.config ?? null);
  useEffect(() => setConfig(version?.config ?? null), [version?.id, version?.config]);

  /** Ejecuta una acción; con éxito reemplaza el detalle. 401 → la sesión venció: recarga (lleva al ingreso). */
  async function ejecutar<T>(accion: () => Promise<AdminResult<T>>, alTerminar: (data: T) => void): Promise<boolean> {
    setOcupado(true);
    setError(null);
    setAviso(null);
    const r = await accion();
    setOcupado(false);
    if (r.ok) {
      alTerminar(r.data);
      return true;
    }
    if (r.status === 401) window.location.reload();
    setError(r.status === 0 || !r.message ? networkError : r.message);
    return false;
  }

  const actualizar = (mensaje: string | null) => (d: EvaluacionContenido) => {
    setDatos(d);
    setModal(null);
    setAviso(mensaje);
  };

  const guardarConfig = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (config) void ejecutar(() => contenidoApi.configurar(curso.id, config), actualizar(t.guardado));
  };

  const guardarPregunta = (pregunta: PreguntaPayload) => {
    if (modal?.tipo !== 'pregunta') return;
    const editada = modal.pregunta;
    void ejecutar(
      () => (editada ? contenidoApi.editarPregunta(curso.id, editada.id, pregunta) : contenidoApi.agregarPregunta(curso.id, pregunta)),
      actualizar(t.guardado),
    );
  };

  const abrirVista = () => {
    setModal({ tipo: 'vista', datos: null });
    void ejecutar(() => contenidoApi.vistaPrevia(curso.id), (d) => setModal({ tipo: 'vista', datos: d }));
  };

  const abrirPublicar = () => {
    setModal({ tipo: 'publicar', resumen: null });
    void ejecutar(() => contenidoApi.resumen(curso.id), (r) => setModal({ tipo: 'publicar', resumen: r }));
  };

  const cerrar = () => {
    if (ocupado) return;
    setModal(null);
    setError(null);
  };

  const totalPuntos = (version?.preguntas ?? []).reduce(
    (s, p) => s + (p.califica ? (config?.modoNota === 'aciertos' ? 1 : p.puntos) : 0),
    0,
  );
  const etiquetaVersion = (n: number) => formatTemplate(t.version, { n });

  const errorEl = error && (
    <p role="alert" className="text-sm text-danger">
      {error}
    </p>
  );

  return (
    <TooltipProvider>
      <div className="flex flex-col gap-6">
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
          <p className="text-sm text-ink-secondary">{enEdicion ? t.editandoBorrador : editable ? t.crearBorradorHint : t.mostrandoPublicada}</p>
          <div className="flex flex-wrap gap-2">
            {editable && !borrador && (
              <Button icon="pencil" onClick={() => void ejecutar(() => contenidoApi.crearBorrador(curso.id), actualizar(null))} disabled={ocupado}>
                {t.crearBorrador}
              </Button>
            )}
            {version && (
              <Button variant="outline" icon="eye" onClick={abrirVista} disabled={ocupado}>
                {t.vistaPrevia}
              </Button>
            )}
            {enEdicion && (
              <>
                <Button icon="send" onClick={abrirPublicar} disabled={ocupado}>
                  {t.publicar}
                </Button>
                <Button variant="ghost" icon="undo" onClick={() => setModal({ tipo: 'descartar' })} disabled={ocupado}>
                  {t.descartar}
                </Button>
              </>
            )}
          </div>
          <p aria-live="polite" className={cn('text-sm text-success', !aviso && 'sr-only')}>
            {aviso}
          </p>
          {!modal && errorEl}
        </div>

        {config && (
          <form onSubmit={guardarConfig} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')} aria-labelledby={`${id}-config`}>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id={`${id}-config`} className="text-sm font-semibold text-ink">
                {t.config.title}
              </h3>
              <span className="font-mono text-xs text-ink-subtle">{formatTemplate(t.config.puntajeTotal, { n: totalPuntos })}</span>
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
        )}

        {version && (
          <section className={cn(cardSurface, 'flex flex-col')} aria-labelledby={`${id}-preguntas`}>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4 sm:p-5">
              <h3 id={`${id}-preguntas`} className="text-sm font-semibold text-ink">
                {t.preguntas.title} <span className="font-mono text-ink-subtle">({version.preguntas.length})</span>
              </h3>
              {enEdicion && (
                <Button size="sm" icon="plus" onClick={() => setModal({ tipo: 'pregunta', pregunta: null })} disabled={ocupado}>
                  {t.preguntas.agregar}
                </Button>
              )}
            </div>
            {version.preguntas.length === 0 ? (
              <p className="p-5 text-sm text-ink-secondary">{t.preguntas.vacio}</p>
            ) : (
              <ol className="divide-y divide-line-soft">
                {version.preguntas.map((p, i) => (
                  <li key={p.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 sm:p-5">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <p className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
                        <span className="font-mono">{i + 1}.</span>
                        <span>{t.tipos[p.tipo]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          {p.califica ? formatTemplate(t.preguntas.puntos, { n: p.puntos }) : t.preguntas.noCalifica}
                        </span>
                        {p.tipo === 'multiple_n' && p.seleccionar !== null && <span className="font-mono">({p.seleccionar})</span>}
                      </p>
                      <p className="text-sm font-medium text-pretty text-ink">{p.enunciado}</p>
                      {p.ayuda && <p className="text-xs text-pretty text-ink-secondary">{p.ayuda}</p>}
                      {p.opciones.length > 0 && (
                        <ul className="mt-1 flex flex-col gap-1">
                          {p.opciones.map((o) => (
                            <li key={o.id} className="flex flex-wrap items-center gap-2 text-sm text-ink-secondary">
                              <Icon
                                name={o.esCorrecta && p.califica ? 'circle-check' : 'chevron-right'}
                                className={cn('size-4 shrink-0', o.esCorrecta && p.califica ? 'text-success' : 'text-ink-subtle')}
                              />
                              <span className={cn(o.esCorrecta && p.califica && 'text-ink')}>{o.texto}</span>
                              {o.esCorrecta && p.califica && <span className="sr-only">({t.preguntas.correcta})</span>}
                              {o.grupo && (
                                <Badge variant="mono">{p.grupos?.find((g) => g.id === o.grupo)?.titulo ?? o.grupo}</Badge>
                              )}
                              {o.fija && <Badge>{t.preguntas.fija}</Badge>}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {enEdicion && (
                      <div className="flex shrink-0 gap-1">
                        <IconButton
                          icon="arrow-up"
                          label={t.preguntas.subir}
                          disabled={ocupado || i === 0}
                          onClick={() => void ejecutar(() => contenidoApi.moverPregunta(curso.id, p.id, 'subir'), actualizar(null))}
                        />
                        <IconButton
                          icon="arrow-down"
                          label={t.preguntas.bajar}
                          disabled={ocupado || i === version.preguntas.length - 1}
                          onClick={() => void ejecutar(() => contenidoApi.moverPregunta(curso.id, p.id, 'bajar'), actualizar(null))}
                        />
                        <IconButton icon="pencil" label={t.preguntas.editar} disabled={ocupado} onClick={() => setModal({ tipo: 'pregunta', pregunta: p })} />
                        <IconButton
                          icon="x"
                          tone="danger"
                          label={t.preguntas.quitar}
                          disabled={ocupado}
                          onClick={() => setModal({ tipo: 'quitar', pregunta: p })}
                        />
                      </div>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </section>
        )}
      </div>

      <Dialog open={modal?.tipo === 'pregunta'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">
              {modal?.tipo === 'pregunta' && modal.pregunta ? t.form.tituloEditar : t.form.tituloNueva}
            </DialogTitle>
            <DialogDescription className="sr-only">{curso.titulo}</DialogDescription>
          </DialogHeader>
          {modal?.tipo === 'pregunta' && (
            <PreguntaForm
              key={modal.pregunta?.id ?? 'nueva'}
              inicial={modal.pregunta}
              texts={t}
              enviando={ocupado}
              error={error}
              onCancel={cerrar}
              onSubmit={guardarPregunta}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.tipo === 'quitar'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.preguntas.quitarConfirm}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{modal?.tipo === 'quitar' ? modal.pregunta.enunciado : ''}</DialogDescription>
          </DialogHeader>
          {errorEl}
          <DialogFooter>
            <Button variant="outline" onClick={cerrar} disabled={ocupado}>
              {t.form.cancelar}
            </Button>
            <Button
              variant="danger"
              icon="x"
              disabled={ocupado}
              onClick={() => {
                if (modal?.tipo === 'quitar') void ejecutar(() => contenidoApi.quitarPregunta(curso.id, modal.pregunta.id), actualizar(t.guardado));
              }}
            >
              {t.preguntas.quitar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.tipo === 'vista'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.vistaPreviaDialog.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">
              {modal?.tipo === 'vista' && modal.datos
                ? formatTemplate(t.vistaPreviaDialog.intro, {
                    n: modal.datos.preguntasPorIntento,
                    orden: modal.datos.ordenFijo ? t.vistaPreviaDialog.enOrden : t.vistaPreviaDialog.alAzar,
                  })
                : t.publicarDialog.cargando}
            </DialogDescription>
          </DialogHeader>
          {errorEl}
          {modal?.tipo === 'vista' && modal.datos && (
            <ol className="flex flex-col gap-4">
              {modal.datos.preguntas.map((p, i) => (
                <li key={p.id} className="flex flex-col gap-2 rounded-lg border border-line p-4">
                  <p className="text-sm font-medium text-pretty text-ink">
                    <span className="mr-1 font-mono text-ink-subtle">{i + 1}.</span>
                    {p.enunciado}
                  </p>
                  {p.ayuda && <p className="text-xs text-ink-secondary">{p.ayuda}</p>}
                  {p.tipo === 'abierta' ? (
                    <p className="rounded-lg border border-dashed border-line-control px-3 py-2 text-sm text-ink-subtle">{t.vistaPreviaDialog.abierta}</p>
                  ) : (
                    <>
                      {p.grupos && (
                        <p className="text-xs text-ink-subtle">{p.grupos.map((g) => `${g.titulo} (${g.seleccionar})`).join(' · ')}</p>
                      )}
                      <ul className="flex flex-col gap-1.5">
                        {p.opciones.map((o) => (
                          <li key={o.id} className="flex items-center gap-2 rounded-lg border border-line-control px-3 py-2 text-sm text-ink">
                            <span
                              aria-hidden="true"
                              className={cn('size-4 shrink-0 border border-line-strong', p.tipo === 'unica' ? 'rounded-full' : 'rounded')}
                            />
                            {o.texto}
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={cerrar}>
              {t.vistaPreviaDialog.cerrar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.tipo === 'publicar'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-lg">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.publicarDialog.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">
              {modal?.tipo === 'publicar' && modal.resumen
                ? modal.resumen.reemplaza === null
                  ? formatTemplate(t.publicarDialog.introPrimera, { v: modal.resumen.version })
                  : formatTemplate(t.publicarDialog.intro, { v: modal.resumen.version, anterior: modal.resumen.reemplaza })
                : t.publicarDialog.cargando}
            </DialogDescription>
          </DialogHeader>
          {modal?.tipo === 'publicar' && modal.resumen && <ResumenPublicacion resumen={modal.resumen} texts={t.publicarDialog} />}
          {errorEl}
          <DialogFooter>
            <Button variant="outline" onClick={cerrar} disabled={ocupado}>
              {t.publicarDialog.cancelar}
            </Button>
            <Button
              icon="send"
              disabled={ocupado || modal?.tipo !== 'publicar' || !modal.resumen || modal.resumen.errores.length > 0}
              onClick={() => void ejecutar(() => contenidoApi.publicar(curso.id), actualizar(t.publicado))}
            >
              {t.publicarDialog.confirmar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.tipo === 'descartar'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.descartarDialog.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">{t.descartarDialog.message}</DialogDescription>
          </DialogHeader>
          {errorEl}
          <DialogFooter>
            <Button variant="outline" onClick={cerrar} disabled={ocupado}>
              {t.descartarDialog.cancelar}
            </Button>
            <Button
              variant="danger"
              icon="undo"
              disabled={ocupado}
              onClick={() => void ejecutar(() => contenidoApi.descartar(curso.id), actualizar(null))}
            >
              {t.descartarDialog.confirmar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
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

export function ResumenPublicacion({
  resumen,
  texts,
}: {
  readonly resumen: ResumenCambios;
  readonly texts: AdminEvaluacionesTexts['publicarDialog'];
}) {
  const grupos = [
    { titulo: texts.agregadas, items: resumen.agregadas },
    { titulo: texts.quitadas, items: resumen.quitadas },
    { titulo: texts.modificadas, items: resumen.modificadas },
    { titulo: texts.configuracion, items: resumen.configuracion },
  ].filter((g) => g.items.length > 0);
  return (
    <div className="flex flex-col gap-3 text-sm">
      {resumen.errores.length > 0 && (
        <div role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-danger">
          <p className="font-medium">{texts.errores}</p>
          <ul className="mt-1 list-disc pl-5">
            {resumen.errores.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {grupos.length === 0 ? (
        <p className="text-ink-secondary">{texts.sinCambios}</p>
      ) : (
        grupos.map((g) => (
          <div key={g.titulo}>
            <p className="font-medium text-ink">
              {g.titulo} <span className="font-mono text-ink-subtle">({g.items.length})</span>
            </p>
            <ul className="mt-1 list-disc pl-5 text-ink-secondary">
              {g.items.map((item) => (
                <li key={item} className="text-pretty">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      <p className="text-xs text-pretty text-ink-subtle">{texts.aviso}</p>
    </div>
  );
}
