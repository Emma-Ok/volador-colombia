/**
 * Contadores de una petición: cuántas veces fue a Supabase, cuánto esperó y qué resolvió la caché en memoria. Salen en
 * el log `peticion` (solo números: sin rutas reales ni datos personales) y **nunca** en la respuesta: el número de
 * consultas del login diría si una cédula existe.
 */
export interface Metricas {
  /** Peticiones a Supabase (base, Storage y Auth). */
  consultas: number;
  /** Suma de sus esperas: con consultas en paralelo puede superar la duración de la petición. */
  esperaMs: number;
  cacheAciertos: number;
  cacheFallos: number;
}

export const nuevasMetricas = (): Metricas => ({ consultas: 0, esperaMs: 0, cacheAciertos: 0, cacheFallos: 0 });

let metricasActuales: () => Metricas | undefined = () => {};

/** `app.ts` indica de dónde salen las de la petición en curso (contexto de Hono). Fuera de una petición no se cuenta. */
export function configurarMetricas(actuales: () => Metricas | undefined): void {
  metricasActuales = actuales;
}

export function contarCache(acierto: boolean): void {
  const m = metricasActuales();
  if (!m) return;
  if (acierto) m.cacheAciertos += 1;
  else m.cacheFallos += 1;
}

/** `fetch` que cuenta cada llamada y su espera en las métricas de la petición en curso. */
export function medirFetch(base: typeof fetch): typeof fetch {
  return async (entrada, opciones) => {
    const m = metricasActuales();
    const inicio = Date.now();
    try {
      return await base(entrada, opciones);
    } finally {
      if (m) {
        m.consultas += 1;
        m.esperaMs += Date.now() - inicio;
      }
    }
  };
}
