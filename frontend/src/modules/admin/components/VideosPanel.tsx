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
import { videosApi } from '@modules/admin/services/adminApi';
import { MAX_MB, useVideosPanel } from '@modules/admin/services/useVideosPanel';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export interface VideosPanelProps {
  readonly inicial: VideosContenido;
  readonly texts: AdminVideosTexts;
  readonly networkError: string;
}

const TONO: Readonly<Record<EstadoVideo, BadgeVariant>> = { subiendo: 'default', procesando: 'warning', listo: 'success', error: 'danger' };

/**
 * Videos del gestor (isla): subida directa a Cloudflare Stream con progreso (el archivo va del navegador a Stream,
 * nunca por el Worker), Video ID a mano, estado, % mínimo y el video de cada módulo. Rol `consulta`: solo ve.
 */
function VideosPanelIsla({ inicial, texts: t, networkError }: VideosPanelProps) {
  const { datos, ocupado, error, aviso, progreso, ejecutar, subir, registrar } = useVideosPanel(inicial, t, networkError);
  const { editable, streamConfigurado } = datos;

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
          {streamConfigurado && <FormSubir t={t} ocupado={ocupado} progreso={progreso} onSubir={subir} />}
          <FormManual t={t} ocupado={ocupado} streamConfigurado={streamConfigurado} onRegistrar={registrar} />
        </div>
      )}

      {mensajes}

      <ListaVideos
        t={t}
        datos={datos}
        ocupado={ocupado}
        onPorcentaje={(v, p) => void ejecutar(() => videosApi.editar(v, { porcentajeMinimo: p }), t.guardado)}
        onActualizar={(v) => void ejecutar(() => videosApi.actualizar(v), null)}
      />

      <ModulosVideo
        t={t}
        datos={datos}
        ocupado={ocupado}
        onAsignar={(curso, video) => void ejecutar(() => videosApi.asignar(curso, video), t.guardado)}
      />
    </div>
  );
}

interface FormSubirProps {
  readonly t: AdminVideosTexts;
  readonly ocupado: boolean;
  readonly progreso: number | null;
  readonly onSubir: (ev: SubmitEvent<HTMLFormElement>) => Promise<void>;
}

/** Subida directa a Cloudflare Stream (solo con Stream configurado), con su progreso. */
function FormSubir({ t, ocupado, progreso, onSubir }: FormSubirProps) {
  const id = useId();
  return (
    <form onSubmit={(e) => void onSubir(e)} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')} aria-labelledby={`${id}-subir`}>
      <h2 id={`${id}-subir`} className="text-sm font-semibold text-ink">
        {t.subir.title}
      </h2>
      <Campo id={`${id}-st`} label={t.subir.titulo}>
        <input id={`${id}-st`} name="titulo" required maxLength={200} className={fieldControl} />
      </Campo>
      <Campo id={`${id}-sa`} label={t.subir.archivo} hint={formatTemplate(t.subir.archivoHint, { mb: MAX_MB })}>
        <input
          id={`${id}-sa`}
          name="archivo"
          type="file"
          required
          accept={REGLAS_VIDEO.tipos.join(',')}
          className={cn(fieldControl, 'py-1.5')}
        />
      </Campo>
      {progreso !== null && (
        <p aria-live="polite" className="font-mono text-sm text-ink-secondary">
          {formatTemplate(t.subir.progreso, { p: progreso })}
        </p>
      )}
      <div>
        <Button type="submit" icon="upload" cargando={ocupado}>
          {t.subir.enviar}
        </Button>
      </div>
    </form>
  );
}

interface FormManualProps {
  readonly t: AdminVideosTexts;
  readonly ocupado: boolean;
  readonly streamConfigurado: boolean;
  readonly onRegistrar: (ev: SubmitEvent<HTMLFormElement>) => void;
}

/** Registro a mano por Video ID (sin Stream, la duración es obligatoria). */
function FormManual({ t, ocupado, streamConfigurado, onRegistrar }: FormManualProps) {
  const id = useId();
  return (
    <form onSubmit={onRegistrar} className={cn(cardSurface, 'flex flex-col gap-4 p-4 sm:p-5')} aria-labelledby={`${id}-manual`}>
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
        <Button type="submit" variant="outline" icon="plus" cargando={ocupado}>
          {t.manual.enviar}
        </Button>
      </div>
    </form>
  );
}

interface ListaVideosProps {
  readonly t: AdminVideosTexts;
  readonly datos: VideosContenido;
  readonly ocupado: boolean;
  readonly onPorcentaje: (videoId: string, porcentaje: number) => void;
  readonly onActualizar: (videoId: string) => void;
}

/** Videos registrados con su estado, % mínimo y los módulos que los usan. */
function ListaVideos({ t, datos, ocupado, onPorcentaje, onActualizar }: ListaVideosProps) {
  const id = useId();
  const { editable, streamConfigurado, videos, modulos } = datos;
  return (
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
              onPorcentaje={(p) => onPorcentaje(v.id, p)}
              onActualizar={() => onActualizar(v.id)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

interface ModulosVideoProps {
  readonly t: AdminVideosTexts;
  readonly datos: VideosContenido;
  readonly ocupado: boolean;
  readonly onAsignar: (cursoId: string, videoId: string | null) => void;
}

/** Video de cada módulo (solo los listos; el asignado aparece aunque haya dejado de estarlo) y aviso de respaldo. */
function ModulosVideo({ t, datos, ocupado, onAsignar }: ModulosVideoProps) {
  const id = useId();
  const { editable, videos, modulos } = datos;
  const listos = videos.filter((v) => v.estado === 'listo');
  return (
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
              onChange={(ev) => onAsignar(m.cursoId, ev.target.value || null)}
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

/** Miniatura de Stream (o un ícono mientras no hay). */
function MiniaturaVideo({ url, alt }: { readonly url: string | null; readonly alt: string }) {
  return (
    <div className="aspect-video w-full shrink-0 overflow-hidden rounded-lg border border-line bg-surface-muted sm:w-40">
      {url ? (
        <img src={url} alt={alt} loading="lazy" className="size-full object-cover" />
      ) : (
        <span className="flex size-full items-center justify-center text-ink-subtle">
          <Icon name="film" className="size-5" />
        </span>
      )}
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
      <MiniaturaVideo url={v.miniaturaUrl} alt={formatTemplate(t.lista.miniatura, { titulo: v.titulo })} />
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

export const VideosPanel = conLimiteDeError(VideosPanelIsla, 'VideosPanel');
