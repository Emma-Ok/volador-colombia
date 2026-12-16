import type { Notificacion } from '@volador/shared';
import type { PrioridadNotificacion } from '@volador/shared/notificaciones-reglas';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';
import { cn } from '@core/lib/cn';
import { categoriaDe } from '@volador/shared/notificaciones/categorias-reglas';
import { estiloCategoria } from '@modules/admin/lib/categoriasNotificacion';
import type { NotificacionesTexts } from '@modules/admin/data/admin.notificaciones.data';

const VARIANTE: Record<PrioridadNotificacion, BadgeVariant> = { alta: 'danger', media: 'warning', baja: 'default' };

const FECHA = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Bogota' });

export function fechaNotificacion(iso: string): string {
  const fecha = new Date(iso);
  return Number.isNaN(fecha.getTime()) ? '' : FECHA.format(fecha);
}

export interface NotificacionResumenProps {
  readonly notificacion: Notificacion;
  readonly texts: Pick<NotificacionesTexts, 'prioridades' | 'bandeja' | 'categorias'>;
  /** Mensaje en dos líneas como máximo (campana). */
  readonly compacta?: boolean;
}

/**
 * Contenido de una notificación: categoría (escrita y en su color), punto de "nueva" (con texto para lectores de
 * pantalla), prioridad, título, mensaje y fecha. El estado nunca depende solo del color: la prioridad va escrita y "Nueva" se anuncia.
 */
export function NotificacionResumen({ notificacion, texts, compacta = false }: NotificacionResumenProps) {
  const nueva = notificacion.leidaEn === null;
  return (
    <div className="flex min-w-0 gap-3">
      <span
        aria-hidden="true"
        className={cn('mt-1.5 size-2 shrink-0 rounded-full', nueva ? 'bg-brand' : 'bg-transparent ring-1 ring-line-strong')}
      />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          {/* Encabezado con la categoría escrita y en su color (el fondo de la fila es el mismo color, más suave). */}
          <span
            className={cn('text-caption font-semibold tracking-wide uppercase', estiloCategoria(notificacion.evento).etiqueta)}
            data-categoria={categoriaDe(notificacion.evento)}
          >
            <span className="sr-only">{texts.bandeja.categoria}: </span>
            {texts.categorias[categoriaDe(notificacion.evento)]}
          </span>
          <Badge variant={VARIANTE[notificacion.prioridad]}>{texts.prioridades[notificacion.prioridad]}</Badge>
          <span className="sr-only">{nueva ? texts.bandeja.nueva : texts.bandeja.leida}</span>
          <time dateTime={notificacion.creadaEn} className="text-caption text-ink-secondary">
            {fechaNotificacion(notificacion.creadaEn)}
          </time>
        </div>
        <p className={cn('text-label text-ink', nueva ? 'font-semibold' : 'font-medium')}>{notificacion.titulo}</p>
        <p className={cn('text-label text-ink-secondary', compacta && 'line-clamp-2')}>{notificacion.mensaje}</p>
      </div>
    </div>
  );
}
