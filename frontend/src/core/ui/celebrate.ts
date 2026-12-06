/** Colores del confeti: zinc-900, emerald-600 y zinc-400. */
const COLORS = ['#18181b', '#059669', '#a1a1aa'];

/**
 * Una ráfaga de confeti (≤ 80 partículas). No hace nada con `prefers-reduced-motion`.
 * canvas-confetti se carga con import dinámico solo cuando se celebra.
 * @returns `true` si se lanzó el confeti.
 */
export async function celebrate(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
  const { default: confetti } = await import('canvas-confetti');
  void confetti({
    particleCount: 80,
    spread: 70,
    startVelocity: 38,
    ticks: 180,
    origin: { y: 0.7 },
    colors: COLORS,
    disableForReducedMotion: true,
  });
  return true;
}
