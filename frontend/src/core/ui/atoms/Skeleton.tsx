import { cn } from '@core/lib/cn';
import { cardSurface } from '@core/ui/tokens';

export type SkeletonVariante = 'lista' | 'tarjeta' | 'tabla';

export interface SkeletonProps {
  readonly variante?: SkeletonVariante;
  /** Filas de la lista o de la tabla (3 por defecto). */
  readonly filas?: number;
  /** Columnas de la tabla desde `md` (4 por defecto; en el celular la tabla se ve como lista). */
  readonly columnas?: number;
  readonly className?: string;
}

/** Bloque gris: el pulso es de opacidad y se apaga con "reducir movimiento". */
export function Bloque({ className }: { readonly className?: string }) {
  return <span className={cn('block rounded-md bg-line motion-safe:animate-pulse', className)} />;
}

const indices = (n: number) => Array.from({ length: Math.max(1, n) }, (_, i) => i);

function Lista({ filas }: { readonly filas: number }) {
  return (
    <ul className="divide-y divide-line-soft">
      {indices(filas).map((i) => (
        <li key={i} className="flex items-start justify-between gap-3 px-4 py-3">
          <span className="flex min-w-0 flex-1 flex-col gap-2">
            <Bloque className="h-4 w-2/3" />
            <Bloque className="h-3 w-1/3" />
          </span>
          <Bloque className="h-5 w-16 shrink-0" />
        </li>
      ))}
    </ul>
  );
}

function Tarjeta() {
  return (
    <div className="flex flex-col gap-3 p-4 sm:p-5">
      <Bloque className="h-4 w-1/2" />
      <Bloque className="h-3 w-full" />
      <Bloque className="h-3 w-5/6" />
      <Bloque className="mt-1 h-11 w-32 desk:h-9" />
    </div>
  );
}

function Tabla({ filas, columnas }: { readonly filas: number; readonly columnas: number }) {
  return (
    <>
      <div className="md:hidden">
        <Lista filas={filas} />
      </div>
      <div className="hidden md:block">
        {indices(filas + 1).map((fila) => (
          <div key={fila} className={cn('flex gap-4 px-4 py-3', fila === 0 ? 'bg-surface-muted' : 'border-t border-line-soft')}>
            {indices(columnas).map((col) => (
              <Bloque key={col} className={cn('h-4 flex-1', col === 0 && 'flex-[2]')} />
            ))}
          </div>
        ))}
      </div>
    </>
  );
}

/**
 * Esqueleto de carga para listas, tarjetas y filas de tabla. Es decorativo (`aria-hidden`): el anuncio lo hace quien
 * lo envuelve (`EstadoCarga`, con `role="status"`).
 */
export function Skeleton({ variante = 'lista', filas = 3, columnas = 4, className }: SkeletonProps) {
  return (
    <div aria-hidden="true" data-skeleton={variante} className={cn(cardSurface, 'overflow-hidden', className)}>
      {variante === 'lista' && <Lista filas={filas} />}
      {variante === 'tarjeta' && <Tarjeta />}
      {variante === 'tabla' && <Tabla filas={filas} columnas={columnas} />}
    </div>
  );
}
