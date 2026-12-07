import { useId, useState, type ReactNode, type SubmitEvent } from 'react';
import type { Actividad, ActividadCambios, AgregarActividadPayload, FormatoAyudas, ProgramaContenido, ResumenCambios } from '@volador/shared';
import { REGLAS_REQUISITO, VACUNAS, VACUNAS_CONTRATISTA, type EstadoVersion, type VacunaContratista } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { TooltipProvider } from '@core/ui/primitives/tooltip';
import { cardSurface, fieldControl, fieldHint, fieldLabel, focusRing } from '@core/ui/tokens';
import type { AdminProgramasTexts } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import { programasApi, type AdminResult } from '@modules/admin/services/adminApi';
import { ResumenPublicacion } from '@modules/admin/components/EvaluacionEditor';

export interface ProgramaEditorProps {
  readonly inicial: ProgramaContenido;
  readonly volverHref: string;
  readonly videosHref: string;
  /** Editor de la evaluación de cada curso. */
  readonly evaluacionHrefs: Readonly<Record<string, string>>;
  readonly texts: AdminProgramasTexts & { readonly estados: Readonly<Record<EstadoVersion, string>>; readonly version: string };
  readonly networkError: string;
}

type Modal =
  | { readonly tipo: 'editar'; readonly actividad: Actividad }
  | { readonly tipo: 'quitar'; readonly actividad: Actividad }
  | { readonly tipo: 'agregar' }
  | { readonly tipo: 'ayudas'; readonly formato: FormatoAyudas }
  | { readonly tipo: 'publicar'; readonly resumen: ResumenCambios | null }
  | { readonly tipo: 'descartar' }
  | null;

/**
 * Editor del programa de una audiencia (isla). Sin borrador muestra la versión publicada; el rol `sst` crea el
 * borrador y ahí ordena (subir/bajar), edita, agrega o quita actividades y publica tras ver el resumen. Cada acción
 * devuelve el detalle actualizado del servidor (fuente de verdad). Rol `consulta`: solo ve.
 */
export function ProgramaEditor({ inicial, volverHref, videosHref, evaluacionHrefs, texts: t, networkError }: ProgramaEditorProps) {
  const [datos, setDatos] = useState(inicial);
  const [modal, setModal] = useState<Modal>(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const { audiencia, borrador, publicada, editable } = datos;
  const version = borrador ?? publicada;
  const enEdicion = editable && borrador !== null;
  const etiquetaVersion = (n: number) => formatTemplate(t.version, { n });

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

  const actualizar = (mensaje: string | null) => (d: ProgramaContenido) => {
    setDatos(d);
    setModal(null);
    setAviso(mensaje);
  };

  const cerrar = () => {
    if (ocupado) return;
    setModal(null);
    setError(null);
  };

  const abrirPublicar = () => {
    setModal({ tipo: 'publicar', resumen: null });
    void ejecutar(() => programasApi.resumen(audiencia), (r) => setModal({ tipo: 'publicar', resumen: r }));
  };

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
            <h2 className="text-lg font-semibold text-ink">{version?.nombre ?? t.audiencias[audiencia]}</h2>
            <Badge>{t.audiencias[audiencia]}</Badge>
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
          {editable && (
            <p className="text-sm text-ink-secondary">{enEdicion ? t.enBorradorAviso : t.sinBorradorAviso}</p>
          )}
          {editable && (
            <div className="flex flex-wrap gap-2">
              {enEdicion ? (
                <>
                  <Button icon="send" disabled={ocupado} onClick={abrirPublicar}>
                    {t.acciones.publicar}
                  </Button>
                  <Button variant="outline" icon="plus" disabled={ocupado} onClick={() => setModal({ tipo: 'agregar' })}>
                    {t.acciones.agregar}
                  </Button>
                  <Button variant="outline" icon="undo" disabled={ocupado} onClick={() => setModal({ tipo: 'descartar' })}>
                    {t.acciones.descartar}
                  </Button>
                </>
              ) : (
                <Button icon="pencil" disabled={ocupado} onClick={() => void ejecutar(() => programasApi.crearBorrador(audiencia), actualizar(null))}>
                  {t.acciones.crearBorrador}
                </Button>
              )}
            </div>
          )}
          <p aria-live="polite" className={cn('text-sm text-success', !aviso && 'sr-only')}>
            {aviso}
          </p>
          {modal === null && errorEl}
        </div>

        {version?.secciones.map((s) => (
          <section key={s.id} className={cn(cardSurface, 'flex flex-col')} aria-labelledby={`sec-${s.id}`}>
            <h3 id={`sec-${s.id}`} className="border-b border-line p-4 text-sm font-semibold text-ink sm:px-5">
              {s.nombre}
            </h3>
            {s.actividades.length === 0 ? (
              <p className="p-5 text-sm text-ink-subtle">{t.seccionVacia}</p>
            ) : (
              <ol className="divide-y divide-line-soft">
                {s.actividades.map((a, i) => {
                  const formato = a.tipo === 'formato' && a.formatoId ? datos.formatos.find((f) => f.formatoId === a.formatoId) : undefined;
                  return (
                    <li key={a.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                      <div className="flex min-w-0 flex-col gap-1">
                        <p className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs text-ink-subtle">{i + 1}.</span>
                          <span className="text-sm font-medium text-ink">{a.titulo}</span>
                        </p>
                        <p className="flex flex-wrap items-center gap-1.5">
                          <Badge>{t.tipos[a.tipo]}</Badge>
                          {a.codigo && <Badge className="font-mono">{a.codigo}</Badge>}
                          {formato && <Badge>{t.digital}</Badge>}
                          <Badge variant={a.obligatoria ? 'default' : 'warning'}>{a.obligatoria ? t.obligatoria : t.opcional}</Badge>
                          {a.tipo === 'documento' && a.config.vigenciaDias !== null && (
                            <span className="font-mono text-xs text-ink-subtle">{a.config.vigenciaDias} d</span>
                          )}
                        </p>
                      </div>
                      <div className="flex shrink-0 flex-wrap gap-1.5">
                        {editable && formato && (
                          <IconButton icon="file-text" label={t.acciones.ayudas} disabled={ocupado} onClick={() => setModal({ tipo: 'ayudas', formato })} />
                        )}
                        {enEdicion && (
                          <>
                            <IconButton
                              icon="arrow-up"
                              label={t.acciones.subir}
                              disabled={ocupado || i === 0}
                              onClick={() => void ejecutar(() => programasApi.mover(audiencia, a.id, 'subir'), actualizar(null))}
                            />
                            <IconButton
                              icon="arrow-down"
                              label={t.acciones.bajar}
                              disabled={ocupado || i === s.actividades.length - 1}
                              onClick={() => void ejecutar(() => programasApi.mover(audiencia, a.id, 'bajar'), actualizar(null))}
                            />
                            <IconButton icon="pencil" label={t.acciones.editar} disabled={ocupado} onClick={() => setModal({ tipo: 'editar', actividad: a })} />
                            <IconButton
                              icon="x"
                              tone="danger"
                              label={t.acciones.quitar}
                              disabled={ocupado}
                              onClick={() => setModal({ tipo: 'quitar', actividad: a })}
                            />
                          </>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        ))}
      </div>

      <Dialog open={modal?.tipo === 'editar'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-lg">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.editarDialog.title}</DialogTitle>
            <DialogDescription className="sr-only">{modal?.tipo === 'editar' ? modal.actividad.titulo : ''}</DialogDescription>
          </DialogHeader>
          {modal?.tipo === 'editar' && (
            <ActividadForm
              key={modal.actividad.id}
              actividad={modal.actividad}
              datos={datos}
              videosHref={videosHref}
              evaluacionHrefs={evaluacionHrefs}
              texts={t}
              ocupado={ocupado}
              error={errorEl}
              onCancelar={cerrar}
              onGuardar={(cambios) => void ejecutar(() => programasApi.editar(audiencia, modal.actividad.id, cambios), actualizar(t.guardado))}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.tipo === 'agregar'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.agregarDialog.title}</DialogTitle>
            <DialogDescription className="sr-only">{t.agregarDialog.title}</DialogDescription>
          </DialogHeader>
          {modal?.tipo === 'agregar' && (
            <AgregarForm
              datos={datos}
              texts={t.agregarDialog}
              ocupado={ocupado}
              error={errorEl}
              onCancelar={cerrar}
              onAgregar={(payload) => void ejecutar(() => programasApi.agregar(audiencia, payload), actualizar(t.guardado))}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.tipo === 'ayudas'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-2xl">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">
              {t.ayudasDialog.title}
              {modal?.tipo === 'ayudas' && <span className="ml-2 font-mono text-sm text-ink-subtle">{modal.formato.codigo}</span>}
            </DialogTitle>
            <DialogDescription className="text-ink-secondary">{t.ayudasDialog.intro}</DialogDescription>
          </DialogHeader>
          {modal?.tipo === 'ayudas' && (
            <AyudasForm
              key={modal.formato.formatoId}
              formato={modal.formato}
              texts={t.ayudasDialog}
              ocupado={ocupado}
              error={errorEl}
              onCancelar={cerrar}
              onGuardar={(ayudas) =>
                void ejecutar(
                  () => programasApi.ayudas(modal.formato.formatoId, ayudas),
                  (f) => {
                    setDatos((d) => ({ ...d, formatos: d.formatos.map((x) => (x.formatoId === f.formatoId ? f : x)) }));
                    setModal(null);
                    setAviso(t.ayudasDialog.guardado);
                  },
                )
              }
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={modal?.tipo === 'quitar'} onOpenChange={(o) => !o && cerrar()}>
        <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
          <DialogHeader className="text-left">
            <DialogTitle className="text-ink">{t.quitarDialog.title}</DialogTitle>
            <DialogDescription className="text-ink-secondary">
              {modal?.tipo === 'quitar' ? `${modal.actividad.titulo}. ${t.quitarDialog.message}` : ''}
            </DialogDescription>
          </DialogHeader>
          {errorEl}
          <DialogFooter>
            <Button variant="outline" onClick={cerrar} disabled={ocupado}>
              {t.quitarDialog.cancelar}
            </Button>
            <Button
              variant="danger"
              icon="x"
              disabled={ocupado}
              onClick={() => modal?.tipo === 'quitar' && void ejecutar(() => programasApi.quitar(audiencia, modal.actividad.id), actualizar(t.guardado))}
            >
              {t.quitarDialog.confirmar}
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
              onClick={() => void ejecutar(() => programasApi.publicar(audiencia), actualizar(t.publicado))}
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
            <Button variant="danger" icon="undo" disabled={ocupado} onClick={() => void ejecutar(() => programasApi.descartar(audiencia), actualizar(null))}>
              {t.descartarDialog.confirmar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </TooltipProvider>
  );
}

const casilla = 'size-4 shrink-0 rounded border-line-control accent-brand';

function ActividadForm({
  actividad: a,
  datos,
  videosHref,
  evaluacionHrefs,
  texts: t,
  ocupado,
  error,
  onCancelar,
  onGuardar,
}: {
  readonly actividad: Actividad;
  readonly datos: ProgramaContenido;
  readonly videosHref: string;
  readonly evaluacionHrefs: Readonly<Record<string, string>>;
  readonly texts: AdminProgramasTexts;
  readonly ocupado: boolean;
  readonly error: ReactNode;
  readonly onCancelar: () => void;
  readonly onGuardar: (cambios: ActividadCambios) => void;
}) {
  const id = useId();
  const e = t.editarDialog;
  const [titulo, setTitulo] = useState(a.titulo);
  const [descripcion, setDescripcion] = useState(a.descripcion ?? '');
  const [obligatoria, setObligatoria] = useState(a.obligatoria);
  const [modulo, setModulo] = useState(a.tipo === 'modulo' ? { cursoId: a.cursoId, ...a.config } : null);
  const [documento, setDocumento] = useState(
    a.tipo === 'documento'
      ? {
          vigencia: a.config.vigenciaDias === null ? '' : String(a.config.vigenciaDias),
          permiteNoPosee: a.config.permiteNoPosee,
          dosis: { ...(a.config.dosis ?? (a.config.requisito === 'vacunas' ? VACUNAS_CONTRATISTA : {})) } as Partial<Record<VacunaContratista, number>>,
        }
      : null,
  );
  const esVacunas = a.tipo === 'documento' && a.config.requisito === 'vacunas';
  const curso = modulo ? datos.cursos.find((c) => c.id === modulo.cursoId) : undefined;

  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const vigencia = Number(documento?.vigencia);
    onGuardar({
      titulo: titulo.trim(),
      descripcion: descripcion.trim() || null,
      obligatoria,
      ...(modulo ? { modulo } : {}),
      ...(documento
        ? {
            documento: {
              vigenciaDias: !esVacunas && documento.vigencia.trim() && Number.isInteger(vigencia) ? vigencia : null,
              permiteNoPosee: documento.permiteNoPosee,
              dosis: esVacunas ? documento.dosis : null,
            },
          }
        : {}),
    });
  };

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-t`} className={fieldLabel}>
          {e.titulo}
        </label>
        <input id={`${id}-t`} required maxLength={200} value={titulo} onChange={(x) => setTitulo(x.target.value)} className={fieldControl} />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-d`} className={fieldLabel}>
          {e.descripcion}
        </label>
        <textarea
          id={`${id}-d`}
          rows={2}
          maxLength={600}
          value={descripcion}
          onChange={(x) => setDescripcion(x.target.value)}
          className={cn(fieldControl, 'h-auto py-2')}
        />
      </div>
      <Casilla id={`${id}-o`} label={e.obligatoria} hint={e.obligatoriaHint} checked={obligatoria} onChange={setObligatoria} />

      {modulo && (
        <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-c`} className={fieldLabel}>
              {e.curso}
            </label>
            <select id={`${id}-c`} value={modulo.cursoId} onChange={(x) => setModulo({ ...modulo, cursoId: x.target.value })} className={fieldControl}>
              {datos.cursos.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.titulo}
                </option>
              ))}
            </select>
            <p className={fieldHint}>{e.cursoHint}</p>
            {curso && (
              <p className="text-xs text-ink-secondary">
                {formatTemplate(e.cursoInfo, {
                  video: curso.videoListo ? (curso.videoTitulo ?? e.videoPropio) : e.sinVideo,
                  evaluacion: curso.evaluacionVersion === null ? e.sinEvaluacion : formatTemplate(e.evaluacionVersion, { n: curso.evaluacionVersion }),
                })}
              </p>
            )}
            {curso?.videoRespaldo && (
              <p className="flex items-start gap-1.5 text-xs font-medium text-warning" data-video-respaldo>
                <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
                {e.videoRespaldo}
              </p>
            )}
            <p className="flex flex-wrap gap-3 text-xs">
              <a href={videosHref} className={cn('text-ink-secondary underline underline-offset-4 hover:text-ink', focusRing)}>
                {e.irVideos}
              </a>
              {evaluacionHrefs[modulo.cursoId] && (
                <a href={evaluacionHrefs[modulo.cursoId]} className={cn('text-ink-secondary underline underline-offset-4 hover:text-ink', focusRing)}>
                  {e.irEvaluacion}
                </a>
              )}
            </p>
          </div>
          <Casilla id={`${id}-me`} label={e.conEvaluacion} checked={modulo.evaluacion} onChange={(v) => setModulo({ ...modulo, evaluacion: v })} />
          <Casilla id={`${id}-mp`} label={e.conPeligros} checked={modulo.peligros} onChange={(v) => setModulo({ ...modulo, peligros: v })} />
        </fieldset>
      )}

      {documento && (
        <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
          {esVacunas ? (
            <div className="flex flex-col gap-2">
              <p className={fieldLabel}>{e.vacunas}</p>
              <p className={fieldHint}>{e.vacunasHint}</p>
              {VACUNAS.map((v) => {
                const dosis = documento.dosis[v];
                return (
                  <div key={v} className="flex items-center justify-between gap-3">
                    <Casilla
                      id={`${id}-v-${v}`}
                      label={e.nombresVacuna[v]}
                      checked={dosis !== undefined}
                      onChange={(on) => {
                        const { [v]: _quitada, ...resto } = documento.dosis;
                        setDocumento({ ...documento, dosis: on ? { ...resto, [v]: VACUNAS_CONTRATISTA[v] } : resto });
                      }}
                    />
                    {dosis !== undefined && (
                      <input
                        type="number"
                        min={1}
                        max={REGLAS_REQUISITO.maxDosis}
                        value={dosis}
                        aria-label={`${e.dosis} · ${e.nombresVacuna[v]}`}
                        onChange={(x) =>
                          setDocumento({
                            ...documento,
                            dosis: { ...documento.dosis, [v]: Math.min(REGLAS_REQUISITO.maxDosis, Math.max(1, Math.trunc(Number(x.target.value)) || 1)) },
                          })
                        }
                        className={cn(fieldControl, 'h-9 w-20 font-mono')}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <label htmlFor={`${id}-vd`} className={fieldLabel}>
                {e.vigencia}
              </label>
              <input
                id={`${id}-vd`}
                type="number"
                inputMode="numeric"
                min={1}
                max={REGLAS_REQUISITO.maxVigenciaDias}
                value={documento.vigencia}
                onChange={(x) => setDocumento({ ...documento, vigencia: x.target.value })}
                className={cn(fieldControl, 'w-32 font-mono')}
              />
              <p className={fieldHint}>
                {a.tipo === 'documento' && a.config.requisito === 'seguridad_social' ? e.vigenciaSeguridadSocial : e.vigenciaHint}
              </p>
            </div>
          )}
          <Casilla
            id={`${id}-np`}
            label={e.permiteNoPosee}
            hint={e.permiteNoPoseeHint}
            checked={documento.permiteNoPosee}
            onChange={(v) => setDocumento({ ...documento, permiteNoPosee: v })}
          />
        </fieldset>
      )}

      {error}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancelar} disabled={ocupado}>
          {e.cancelar}
        </Button>
        <Button type="submit" icon="check" disabled={ocupado || (esVacunas && Object.keys(documento?.dosis ?? {}).length === 0)}>
          {e.guardar}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AgregarForm({
  datos,
  texts: t,
  ocupado,
  error,
  onCancelar,
  onAgregar,
}: {
  readonly datos: ProgramaContenido;
  readonly texts: AdminProgramasTexts['agregarDialog'];
  readonly ocupado: boolean;
  readonly error: ReactNode;
  readonly onCancelar: () => void;
  readonly onAgregar: (payload: AgregarActividadPayload) => void;
}) {
  const id = useId();
  const secciones = datos.borrador?.secciones ?? [];
  const [seccionId, setSeccionId] = useState(secciones[0]?.id ?? '');
  const opciones = [
    ...datos.formatosDisponibles.map((f) => ({ valor: `f:${f.origenId}`, texto: f.codigo ? `${f.codigo} · ${f.titulo}` : f.titulo, grupo: 'f' })),
    ...datos.requisitosDisponibles.map((r) => ({ valor: `r:${r.requisito}`, texto: r.titulo, grupo: 'r' })),
  ];
  const [elegida, setElegida] = useState(opciones[0]?.valor ?? '');

  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const formato = datos.formatosDisponibles.find((f) => `f:${f.origenId}` === elegida);
    const requisito = datos.requisitosDisponibles.find((r) => `r:${r.requisito}` === elegida);
    if (formato) onAgregar({ tipo: 'formato', seccionId, origenId: formato.origenId });
    else if (requisito) onAgregar({ tipo: 'documento', seccionId, requisito: requisito.requisito });
  };

  if (opciones.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-ink-secondary">{t.nada}</p>
        <DialogFooter>
          <Button variant="outline" onClick={onCancelar}>
            {t.cancelar}
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-s`} className={fieldLabel}>
          {t.seccion}
        </label>
        <select id={`${id}-s`} value={seccionId} onChange={(x) => setSeccionId(x.target.value)} className={fieldControl}>
          {secciones.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-a`} className={fieldLabel}>
          {t.que}
        </label>
        <select id={`${id}-a`} value={elegida} onChange={(x) => setElegida(x.target.value)} className={fieldControl}>
          {datos.formatosDisponibles.length > 0 && (
            <optgroup label={t.formatos}>
              {opciones
                .filter((o) => o.grupo === 'f')
                .map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.texto}
                  </option>
                ))}
            </optgroup>
          )}
          {datos.requisitosDisponibles.length > 0 && (
            <optgroup label={t.requisitos}>
              {opciones
                .filter((o) => o.grupo === 'r')
                .map((o) => (
                  <option key={o.valor} value={o.valor}>
                    {o.texto}
                  </option>
                ))}
            </optgroup>
          )}
        </select>
      </div>
      {error}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancelar} disabled={ocupado}>
          {t.cancelar}
        </Button>
        <Button type="submit" icon="plus" disabled={ocupado || !seccionId || !elegida}>
          {t.agregar}
        </Button>
      </DialogFooter>
    </form>
  );
}

function AyudasForm({
  formato,
  texts: t,
  ocupado,
  error,
  onCancelar,
  onGuardar,
}: {
  readonly formato: FormatoAyudas;
  readonly texts: AdminProgramasTexts['ayudasDialog'];
  readonly ocupado: boolean;
  readonly error: ReactNode;
  readonly onCancelar: () => void;
  readonly onGuardar: (ayudas: readonly { readonly campoId: string; readonly ayuda: string }[]) => void;
}) {
  const id = useId();
  const [ayudas, setAyudas] = useState<Readonly<Record<string, string>>>(
    Object.fromEntries(formato.campos.map((c) => [c.campoId, c.ayuda ?? ''])),
  );
  const enviar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const cambiadas = formato.campos
      .filter((c) => (ayudas[c.campoId] ?? '').trim() !== (c.ayuda ?? ''))
      .map((c) => ({ campoId: c.campoId, ayuda: (ayudas[c.campoId] ?? '').trim() }));
    if (cambiadas.length === 0) onCancelar();
    else onGuardar(cambiadas);
  };
  const secciones = [...new Set(formato.campos.map((c) => c.seccion))];
  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      {secciones.map((s) => (
        <fieldset key={s} className="flex flex-col gap-3">
          <legend className="mb-1 text-xs font-semibold tracking-wide text-ink-subtle uppercase">{s}</legend>
          {formato.campos
            .filter((c) => c.seccion === s)
            .map((c) => (
              <div key={c.campoId} className="flex flex-col gap-1.5">
                <label htmlFor={`${id}-${c.campoId}`} className={fieldLabel}>
                  {c.etiqueta}
                </label>
                <input
                  id={`${id}-${c.campoId}`}
                  maxLength={500}
                  value={ayudas[c.campoId] ?? ''}
                  onChange={(x) => setAyudas({ ...ayudas, [c.campoId]: x.target.value })}
                  className={fieldControl}
                />
              </div>
            ))}
        </fieldset>
      ))}
      {error}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancelar} disabled={ocupado}>
          {t.cancelar}
        </Button>
        <Button type="submit" icon="check" disabled={ocupado}>
          {t.guardar}
        </Button>
      </DialogFooter>
    </form>
  );
}

function Casilla({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" checked={checked} onChange={(x) => onChange(x.target.checked)} className={cn(casilla, 'mt-0.5')} />
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="text-sm text-ink">
          {label}
        </label>
        {hint && <p className={fieldHint}>{hint}</p>}
      </div>
    </div>
  );
}
