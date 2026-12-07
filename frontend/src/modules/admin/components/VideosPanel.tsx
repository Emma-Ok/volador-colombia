import { useId, useState, type ReactNode, type SubmitEvent } from 'react';
import type { VideoAdmin, VideosContenido } from '@volador/shared';
import { REGLAS_VIDEO, type EstadoVideo } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface, fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import type { AdminVideosTexts } from '@modules/admin/domain/types';
import { formatDuracion, formatTemplate } from '@modules/admin/lib/admin';
import { subirAStream, videosApi, type AdminResult } from '@modules/admin/services/adminApi';

export interface VideosPanelProps {
  readonly inicial: VideosContenido;
  readonly texts: AdminVideosTexts;
  readonly networkError: string;
}

const TONO: Readonly<Record<EstadoVideo, BadgeVariant>> = { subiendo: 'default', procesando: 'warning', listo: 'success', error: 'danger' };
const MAX_MB = Math.round(REGLAS_VIDEO.maxBytes / (1024 * 1024));

/**
 * Videos del gestor (isla): subida directa a Cloudflare Stream con progreso (el archivo va del navegador a Stream,
 * nunca por el Worker), Video ID a mano, estado, % mínimo y el video de cada módulo. Rol `consulta`: solo ve.
 */
export function VideosPanel({ inicial, texts: t, networkError }: VideosPanelProps) {
  const id = useId();
  const [datos, setDatos] = useState(inicial);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [progreso, setProgreso] = useState<number | null>(null);
  const { editable, streamConfigurado, videos, modulos } = datos;
  const listos = videos.filter((v) => v.estado === 'listo');

  async function ejecutar(accion: () => Promise<AdminResult<VideosContenido>>, mensaje: string | null): Promise<boolean> {
    setOcupado(true);
    setError(null);
    setAviso(null);
    const r = await accion();
    setOcupado(false);
    if (r.ok) {
      setDatos(r.data);
      setAviso(mensaje);
      return true;
    }
    if (r.status === 401) window.location.reload();
    setError(r.status === 0 || !r.message ? networkError : r.message);
    return false;
  }

  const subir = async (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const titulo = String(new FormData(form).get('titulo') ?? '').trim();
    const archivo = (form.elements.namedItem('archivo') as HTMLInputElement | null)?.files?.[0];
    setError(null);
    setAviso(null);
    if (!archivo) return setError(t.subir.sinArchivo);
    if (archivo.size > REGLAS_VIDEO.maxBytes) return setError(formatTemplate(t.subir.muyGrande, { mb: MAX_MB }));
    setOcupado(true);
    const pedido = await videosApi.crearSubida(titulo);
    if (!pedido.ok) {
      setOcupado(false);
      if (pedido.status === 401) window.location.reload();
      return setError(pedido.status === 0 || !pedido.message ? networkError : pedido.message);
    }
    setProgreso(0);
    const subido = await subirAStream(pedido.data.uploadUrl, archivo, setProgreso);
    setProgreso(null);
    if (!subido) {
      setOcupado(false);
      return setError(t.subir.fallo);
    }
    form.reset();
    await ejecutar(() => videosApi.listar(), t.subir.listo);
  };

  const registrar = (ev: SubmitEvent<HTMLFormElement>) => {
    ev.preventDefault();
    const form = ev.currentTarget;
    const f = new FormData(form);
    const duracion = Number(f.get('duracion'));
    void ejecutar(
      () =>
        videosApi.registrarManual({
          titulo: String(f.get('titulo') ?? '').trim(),
          streamUid: String(f.get('streamUid') ?? '').trim().toLowerCase(),
          duracionSeg: Number.isInteger(duracion) && duracion > 0 ? duracion : null,
          porcentajeMinimo: Number(f.get('porcentaje')) || REGLAS_VIDEO.porcentajeMinimo.defecto,
        }),
      t.guardado,
    ).then((ok) => ok && form.reset());
  };

  const mensajes = (
    <>
      <p aria-live="polite" className={cn('text-sm text-success', !aviso && 'sr-only')}>
        {aviso}
      </p>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      {!streamConfigurado && (
        <p className="flex items-start gap-2 rounded-lg border border-warning-line bg-warning-soft px-3 py-2 text-sm text-warning">
          <Icon name="alert" className="mt-0.5 size-4 shrink-0" />
          {t.streamPendiente}
        </p>
      )}

      {editable && (
        <div className="grid gap-4 lg:grid-cols-2">
          {streamConfigurado && (
            <form onSubmit={(e) => void subir(e)} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')} aria-labelledby={`${id}-subir`}>
              <h2 id={`${id}-subir`} className="text-sm font-semibold text-ink">
                {t.subir.title}
              </h2>
              <Campo id={`${id}-st`} label={t.subir.titulo}>
                <input id={`${id}-st`} name="titulo" required maxLength={200} className={fieldControl} />
              </Campo>
              <Campo id={`${id}-sa`} label={t.subir.archivo} hint={formatTemplate(t.subir.archivoHint, { mb: MAX_MB })}>
                <input id={`${id}-sa`} name="archivo" type="file" required accept={REGLAS_VIDEO.tipos.join(',')} className={cn(fieldControl, 'py-1.5')} />
              </Campo>
              {progreso !== null && (
                <p aria-live="polite" className="font-mono text-sm text-ink-secondary">
                  {formatTemplate(t.subir.progreso, { p: progreso })}
                </p>
              )}
              <div>
                <Button type="submit" icon="upload" disabled={ocupado}>
                  {t.subir.enviar}
                </Button>
              </div>
            </form>
          )}
          <form onSubmit={registrar} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')} aria-labelledby={`${id}-manual`}>
            <div className="flex flex-col gap-1">
              <h2 id={`${id}-manual`} className="text-sm font-semibold text-ink">
                {t.manual.title}
              </h2>
              <p className={fieldHint}>{t.manual.hint}</p>
            </div>
            <Campo id={`${id}-mt`} label={t.manual.titulo}>
              <input id={`${id}-mt`} name="titulo" required maxLength={200} className={fieldControl} />
            </Campo>
            <Campo id={`${id}-mu`} label={t.manual.streamUid}>
              <input
                id={`${id}-mu`}
                name="streamUid"
                required
                pattern="[a-fA-F0-9]{32}"
                maxLength={32}
                autoComplete="off"
                spellCheck={false}
                className={cn(fieldControl, 'font-mono')}
              />
            </Campo>
            <div className="grid gap-4 sm:grid-cols-2">
              <Campo id={`${id}-md`} label={t.manual.duracion} hint={streamConfigurado ? undefined : t.manual.duracionHint}>
                <input
                  id={`${id}-md`}
                  name="duracion"
                  type="number"
                  min={1}
                  inputMode="numeric"
                  required={!streamConfigurado}
                  className={cn(fieldControl, 'font-mono')}
                />
              </Campo>
              <Campo id={`${id}-mp`} label={t.manual.porcentaje}>
                <input
                  id={`${id}-mp`}
                  name="porcentaje"
                  type="number"
                  min={REGLAS_VIDEO.porcentajeMinimo.min}
                  max={REGLAS_VIDEO.porcentajeMinimo.max}
                  defaultValue={REGLAS_VIDEO.porcentajeMinimo.defecto}
                  className={cn(fieldControl, 'font-mono')}
                />
              </Campo>
            </div>
            <div>
              <Button type="submit" variant="outline" icon="plus" disabled={ocupado}>
                {t.manual.enviar}
              </Button>
            </div>
          </form>
        </div>
      )}

      {mensajes}

      <section className={cn(cardSurface, 'flex flex-col')} aria-labelledby={`${id}-lista`}>
        <h2 id={`${id}-lista`} className="border-b border-line p-4 text-sm font-semibold text-ink sm:p-5">
          {t.lista.title} <span className="font-mono text-ink-subtle">({videos.length})</span>
        </h2>
        {videos.length === 0 ? (
          <p className="p-5 text-sm text-ink-secondary">{t.lista.vacio}</p>
        ) : (
          <ul className="divide-y divide-line-soft">
            {videos.map((v) => (
              <VideoFila
                key={v.id}
                video={v}
                modulos={modulos.filter((m) => v.cursos.includes(m.cursoId)).map((m) => m.titulo)}
                texts={t}
                editable={editable}
                streamConfigurado={streamConfigurado}
                ocupado={ocupado}
                onPorcentaje={(p) => void ejecutar(() => videosApi.editar(v.id, { porcentajeMinimo: p }), t.guardado)}
                onActualizar={() => void ejecutar(() => videosApi.actualizar(v.id), null)}
              />
            ))}
          </ul>
        )}
      </section>

      <section className={cn(cardSurface, 'flex flex-col')} aria-labelledby={`${id}-modulos`}>
        <div className="flex flex-col gap-1 border-b border-line p-4 sm:p-5">
          <h2 id={`${id}-modulos`} className="text-sm font-semibold text-ink">
            {t.modulos.title}
          </h2>
          <p className={fieldHint}>{t.modulos.intro}</p>
        </div>
        <ul className="divide-y divide-line-soft">
          {modulos.map((m) => (
            <li key={m.cursoId} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="flex min-w-0 flex-col gap-1">
                <label htmlFor={`${id}-mod-${m.cursoId}`} className="text-sm font-medium text-ink">
                  {m.titulo}
                </label>
                {m.respaldo && (
                  <p className="flex items-start gap-1.5 text-xs font-medium text-warning" data-video-respaldo>
                    <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
                    {t.modulos.respaldo}
                  </p>
                )}
              </div>
              <select
                id={`${id}-mod-${m.cursoId}`}
                value={m.videoId ?? ''}
                disabled={!editable || ocupado}
                aria-label={formatTemplate(t.modulos.etiqueta, { modulo: m.titulo })}
                onChange={(ev) => void ejecutar(() => videosApi.asignar(m.cursoId, ev.target.value || null), t.guardado)}
                className={cn(fieldControl, 'sm:w-80')}
              >
                <option value="">{t.modulos.sinVideo}</option>
                {listos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.titulo}
                  </option>
                ))}
                {/* El asignado aparece aunque haya dejado de estar listo. */}
                {m.videoId && !listos.some((v) => v.id === m.videoId) && (
                  <option value={m.videoId}>{videos.find((v) => v.id === m.videoId)?.titulo ?? m.videoId}</option>
                )}
              </select>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Campo({
  id,
  label,
  hint,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={fieldLabel}>
        {label}
      </label>
      {children}
      {hint && <p className={fieldHint}>{hint}</p>}
    </div>
  );
}

function VideoFila({
  video: v,
  modulos,
  texts: t,
  editable,
  streamConfigurado,
  ocupado,
  onPorcentaje,
  onActualizar,
}: {
  readonly video: VideoAdmin;
  readonly modulos: readonly string[];
  readonly texts: AdminVideosTexts;
  readonly editable: boolean;
  readonly streamConfigurado: boolean;
  readonly ocupado: boolean;
  readonly onPorcentaje: (p: number) => void;
  readonly onActualizar: () => void;
}) {
  const id = useId();
  const [porcentaje, setPorcentaje] = useState(v.porcentajeMinimo);
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:gap-4 sm:p-5">
      <div className="aspect-video w-full shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted sm:w-40">
        {v.miniaturaUrl ? (
          <img src={v.miniaturaUrl} alt={formatTemplate(t.lista.miniatura, { titulo: v.titulo })} loading="lazy" className="size-full object-cover" />
        ) : (
          <span className="flex size-full items-center justify-center text-ink-subtle">
            <Icon name="film" className="size-5" />
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <p className="flex flex-wrap items-center gap-2">
          <span className="text-sm font-medium text-ink">{v.titulo}</span>
          <Badge variant={TONO[v.estado]}>{t.estados[v.estado]}</Badge>
        </p>
        <p className="truncate font-mono text-xs text-ink-subtle">{v.streamUid}</p>
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-secondary">
          <div className="flex gap-1">
            <dt>{t.lista.duracion}:</dt>
            <dd className="font-mono">{v.duracionSeg ? formatDuracion(v.duracionSeg) : t.lista.sinDuracion}</dd>
          </div>
          <div className="flex gap-1">
            <dt>{t.lista.modulos}:</dt>
            <dd>{modulos.length > 0 ? modulos.join(', ') : t.lista.sinModulos}</dd>
          </div>
        </dl>
      </div>
      <div className="flex flex-wrap items-end gap-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-p`} className="text-xs text-ink-subtle">
            {t.lista.porcentaje}
          </label>
          <input
            id={`${id}-p`}
            type="number"
            min={REGLAS_VIDEO.porcentajeMinimo.min}
            max={REGLAS_VIDEO.porcentajeMinimo.max}
            value={porcentaje}
            disabled={!editable || ocupado}
            onChange={(e) => setPorcentaje(Number(e.target.value))}
            className={cn(fieldControl, 'h-9 w-20 font-mono')}
          />
        </div>
        {editable && porcentaje !== v.porcentajeMinimo && (
          <Button size="sm" variant="outline" disabled={ocupado} onClick={() => onPorcentaje(porcentaje)}>
            {t.lista.guardarPorcentaje}
          </Button>
        )}
        {editable && streamConfigurado && v.estado !== 'listo' && (
          <Button size="sm" variant="outline" icon="refresh" disabled={ocupado} onClick={onActualizar}>
            {t.lista.actualizar}
          </Button>
        )}
      </div>
    </li>
  );
}
