import type { ReactNode } from 'react';
import type { EstadoCarga as Estado } from '@volador/shared/ui/estado-carga';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Cargando, TEXTO_CARGANDO } from '@core/ui/atoms/Cargando';
import { Skeleton, type SkeletonVariante } from '@core/ui/atoms/Skeleton';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface } from '@core/ui/tokens';

/** Textos por defecto (cada vista puede pasar los suyos). */
export const TEXTOS_ESTADO_CARGA = {
  error: 'No pudimos cargar esta información. Revisa tu conexión e inténtalo de nuevo.',
  reintentar: 'Reintentar',
  vacio: 'No hay nada para mostrar todavía.',
} as const;

export interface EstadoCargaProps {
  readonly estado: Estado;
  /** Con él, el error muestra el botón "Reintentar". */
  readonly onReintentar?: (() => void) | undefined;
  readonly mensajeVacio?: string | undefined;
  readonly mensajeError?: string | null | undefined;
  readonly textoReintentar?: string | undefined;
  /** Qué se ve mientras carga: un esqueleto con la forma del contenido o un spinner. */
  readonly carga?: SkeletonVariante | 'spinner';
  readonly filas?: number;
  readonly etiquetaCarga?: string;
  readonly className?: string;
  /** Contenido de la vista: solo se dibuja en `listo`. */
  readonly children?: ReactNode;
}

function AvisoError({
  mensaje,
  onReintentar,
  texto,
}: {
  readonly mensaje: string;
  readonly onReintentar?: (() => void) | undefined;
  readonly texto: string;
}) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-danger-line bg-danger-soft p-3 text-label">
      <p className="flex min-w-0 flex-1 items-start gap-2 text-danger">
        <Icon name="alert" className="mt-0.5 shrink-0" />
        <span className="min-w-0">{mensaje}</span>
      </p>
      {onReintentar && (
        <Button variant="outline" size="sm" icon="refresh" onClick={onReintentar}>
          {texto}
        </Button>
      )}
    </div>
  );
}

/**
 * Lo que ve la persona mientras una vista pide datos: esqueleto o spinner (cargando), error con "Reintentar",
 * mensaje de vacío o el contenido. Nunca un hueco en blanco.
 */
export function EstadoCarga({
  estado,
  onReintentar,
  mensajeVacio = TEXTOS_ESTADO_CARGA.vacio,
  mensajeError,
  textoReintentar = TEXTOS_ESTADO_CARGA.reintentar,
  carga = 'lista',
  filas,
  etiquetaCarga = TEXTO_CARGANDO,
  className,
  children,
}: EstadoCargaProps) {
  if (estado === 'listo') return <>{children}</>;
  if (estado === 'error') {
    return (
      <div className={className}>
        <AvisoError mensaje={mensajeError ?? TEXTOS_ESTADO_CARGA.error} onReintentar={onReintentar} texto={textoReintentar} />
      </div>
    );
  }
  if (estado === 'vacio') {
    return <p className={cn(cardSurface, 'p-6 text-center text-label text-ink-secondary', className)}>{mensajeVacio}</p>;
  }
  if (carga === 'spinner') {
    return (
      <div className={cn('flex justify-center py-6', className)} data-estado-carga="cargando">
        <Cargando etiqueta={etiquetaCarga} conTexto />
      </div>
    );
  }
  return (
    <div className={className} aria-busy="true" data-estado-carga="cargando">
      <span role="status" aria-live="polite" className="sr-only">
        {etiquetaCarga}
      </span>
      <Skeleton variante={carga} {...(filas === undefined ? {} : { filas })} />
    </div>
  );
}
