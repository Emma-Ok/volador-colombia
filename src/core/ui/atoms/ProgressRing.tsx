import { cn } from '@core/lib/cn';

export interface ProgressRingProps {
  /** 0–100, o `null` mientras carga. */
  readonly value: number | null;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly complete?: boolean;
  readonly label: string;
  readonly valueText: string;
  readonly className?: string | undefined;
}

/** Anillo de progreso mini (rail contraído). Accesible como `progressbar`; el arco anima con CSS (transform-free). */
export function ProgressRing({ value, size = 32, strokeWidth = 3, complete = false, label, valueText, className }: ProgressRingProps) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value ?? 0));
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value === null ? undefined : pct}
      aria-valuetext={valueText}
      className={cn('relative inline-flex shrink-0', className)}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true" className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" strokeWidth={strokeWidth} className="stroke-zinc-200" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - pct / 100)}
          className={cn(
            'transition-[stroke-dashoffset] duration-250 ease-out motion-reduce:transition-none',
            complete ? 'stroke-emerald-600' : 'stroke-zinc-900',
          )}
        />
      </svg>
    </span>
  );
}
