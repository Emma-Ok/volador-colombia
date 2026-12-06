import type { ReactNode } from 'react';
import { cn } from '@core/lib/cn';

export interface MetaListItem {
  readonly label: string;
  readonly value: string;
  /** Icono de 14px junto a la etiqueta (decorativo). */
  readonly icon?: ReactNode;
}

export interface MetaListProps {
  readonly items: ReadonlyArray<MetaListItem>;
  readonly className?: string | undefined;
}

/** Ficha de datos compacta (`<dl>`): etiqueta zinc-500 sobre valor zinc-900, en 2 columnas (3 desde `sm`). */
export function MetaList({ items, className }: MetaListProps) {
  return (
    <dl className={cn('grid grid-cols-2 gap-x-6 gap-y-3 text-xs sm:grid-cols-3', className)}>
      {items.map((item) => (
        <div key={item.label} className="min-w-0">
          <dt className="flex items-center gap-1.5 text-zinc-500 [&_svg]:size-3.5 [&_svg]:shrink-0">
            {item.icon}
            {item.label}
          </dt>
          <dd className="mt-1 font-medium text-pretty text-zinc-900">{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}
