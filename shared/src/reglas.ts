/** Constantes compartidas sin dependencias (seguras para el bundle del navegador). */

// ── Reglas del seguimiento (las comparten el reproductor y el servidor) ───────────────────────────────────────

export const REGLAS_PROGRESO = {
  /** Cada cuántos segundos de reproducción real el reproductor envía un heartbeat. */
  heartbeatCadaSeg: 10,
  /** Máximo de segundos que un heartbeat puede sumar. */
  deltaMaximoSeg: 15,
  /** Holgura (s) sobre el tiempo transcurrido desde la última actualización y sobre lo visto para `maxPosicion`. */
  toleranciaSeg: 5,
  /** Holgura (s) del reproductor al detectar que el usuario intenta adelantar. */
  toleranciaAdelantarSeg: 2,
  /** Duración de la sesión del trabajador. */
  sesionHoras: 12,
} as const;

/** Nombre de la cookie httpOnly de la sesión del trabajador. */
export const COOKIE_SESION = 'sst_sesion';

/** Rutas de la API de capacitación (mismo origen: el frontend las reenvía al Worker `volador-api`). */
export const API_SST = {
  login: '/api/sst/login',
  logout: '/api/sst/logout',
  me: '/api/sst/me',
  cursos: '/api/sst/cursos',
  curso: (cursoId: string) => `/api/sst/cursos/${encodeURIComponent(cursoId)}`,
  progreso: '/api/sst/progreso',
} as const;

