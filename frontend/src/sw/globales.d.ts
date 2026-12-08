/** Los inyecta esbuild al compilar el service worker (`integraciones/service-worker.mjs`). */
declare const VERSION_SW: string;
/** Archivos que se guardan al instalar: la página sin conexión, sus estilos y fuentes, el manifiesto y los íconos. */
declare const PRECACHE_SW: readonly string[];
