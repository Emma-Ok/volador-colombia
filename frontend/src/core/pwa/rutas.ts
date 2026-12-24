/**
 * Qué hace el service worker con cada petición (PWA, sin conexión). Módulo puro: lo usan el service worker
 * (`src/sw/`), las islas (nombres de las cachés, para limpiarlas al salir) y las pruebas.
 *
 * Regla de oro: **lista de permitidos**. Lo que no está aquí va directo a la red y nunca se guarda: el panel
 * (`/admin/**`, `/api/admin/**`), el login, los POST, la cuenta del header y cualquier ruta nueva.
 */

/** Caché de lo que es de la persona con sesión (páginas del recorrido, datos y PDFs). Se borra al salir y al entrar. */
export const CACHE_USUARIO = 'volador-usuario-v1';
/** Prefijo de la caché de archivos públicos (JS, CSS, fuentes, íconos, formatos de descarga): una por despliegue. */
export const PREFIJO_CACHE_ESTATICO = 'volador-estatico-';
/** Página de respaldo cuando no hay red ni copia guardada. */
export const RUTA_OFFLINE = '/offline/';
/** Mensaje de las islas al service worker: invalida lo que estaba en camino de guardarse (cierre de sesión). */
export const MENSAJE_LIMPIAR = 'volador:limpiar-cache-usuario';

export type Estrategia =
  /** No se intercepta: va a la red como si no hubiera service worker. */
  | { readonly tipo: 'red' }
  /** Otra página del portal (login, verificación…): solo red; sin red, la página "Sin conexión". */
  | { readonly tipo: 'pagina-red' }
  /**
   * Archivo público: primero la caché del despliegue. `conHash`: su nombre cambia con su contenido; los demás se
   * confirman con el servidor antes de guardarlos (el navegador puede tener la copia de un día del despliegue anterior).
   */
  | { readonly tipo: 'estatico'; readonly conHash: boolean }
  /** Página pública prerenderizada: copia guardada al instante y se actualiza por detrás. */
  | { readonly tipo: 'pagina-publica' }
  /** Página del recorrido (SSR con sesión): copia guardada al instante y se actualiza por detrás. */
  | { readonly tipo: 'pagina-usuario'; readonly audiencia: AudienciaRuta }
  /** Entrada del recorrido (`/sst`, `/contratistas`): siempre redirige; sin red, a la última actividad guardada. */
  | { readonly tipo: 'entrada'; readonly audiencia: AudienciaRuta }
  /** Datos del recorrido: la red manda (verdad del servidor); sin red, la última copia. */
  | { readonly tipo: 'api-red-primero' }
  /** PDF inmutable (formato enviado, soporte subido): si está guardado no se vuelve a pedir. */
  | { readonly tipo: 'pdf-cache-primero' }
  /** PDF que puede cambiar (certificado revocado): copia guardada al instante y se actualiza por detrás. */
  | { readonly tipo: 'pdf-swr' };

export type AudienciaRuta = 'sst' | 'contratistas';

/** Páginas públicas prerenderizadas que vale la pena tener sin conexión. */
const PAGINAS_PUBLICAS = new Set(['/', '/sst/capacitaciones', '/sst/reportes', '/privacidad', RUTA_OFFLINE.slice(0, -1)]);
/** Archivos públicos fuera de `/_astro/` (los de `/_astro/` llevan hash en el nombre). */
const ESTATICOS = [/^\/_astro\//, /^\/icons\//, /^\/images\//, /^\/docs\//, /^\/favicon\.svg$/, /^\/manifest\.webmanifest$/];

/** Video (archivo o HLS): nunca se guarda (pesa demasiado y no se puede ver sin red ni adelantar). */
const VIDEO = /\.(mp4|m4v|webm|mov|m3u8|ts|m4s)$/i;

const SEGMENTO = '[^/]+';
const BASE_API = '/api/(sst|contratistas|induccion)';
const API_DATOS = [
  new RegExp(`^${BASE_API}/programa$`),
  new RegExp(`^${BASE_API}/cursos/${SEGMENTO}$`),
  new RegExp(`^${BASE_API}/formatos/${SEGMENTO}$`),
  new RegExp(`^${BASE_API}/peligros/catalogo$`),
  /^\/api\/contratistas\/documentos$/,
];
const PDF_INMUTABLES = [new RegExp(`^${BASE_API}/formatos/${SEGMENTO}/pdf$`), /^\/api\/contratistas\/archivos\/[^/]+$/];
const PDF_CAMBIANTES = [new RegExp(`^${BASE_API}/certificados/${SEGMENTO}/pdf$`)];
const PAGINAS_USUARIO = /^\/(sst|contratistas)\/(actividad\/[^/]+|certificado|induccion)$/;
const ENTRADAS = /^\/(sst|contratistas)$/;

/** Ruta sin la barra final (salvo la raíz). */
function normalizar(pathname: string): string {
  return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
}

const coincide = (patrones: readonly RegExp[], ruta: string) => patrones.some((p) => p.test(ruta));

function estrategiaDePagina(ruta: string): Estrategia {
  const usuario = PAGINAS_USUARIO.exec(ruta);
  if (usuario) return { tipo: 'pagina-usuario', audiencia: usuario[1] === 'sst' ? 'sst' : 'contratistas' };
  const entrada = ENTRADAS.exec(ruta);
  if (entrada) return { tipo: 'entrada', audiencia: entrada[1] === 'sst' ? 'sst' : 'contratistas' };
  return PAGINAS_PUBLICAS.has(ruta) ? { tipo: 'pagina-publica' } : { tipo: 'pagina-red' };
}

function estrategiaDeApi(ruta: string): Estrategia {
  if (coincide(PDF_INMUTABLES, ruta)) return { tipo: 'pdf-cache-primero' };
  if (coincide(PDF_CAMBIANTES, ruta)) return { tipo: 'pdf-swr' };
  return coincide(API_DATOS, ruta) ? { tipo: 'api-red-primero' } : { tipo: 'red' };
}

export interface PeticionRuta {
  readonly url: URL;
  readonly method: string;
  /** `navigate` para las páginas. */
  readonly mode: string;
  /** Origen del propio portal (`self.location.origin`). */
  readonly origen: string;
}

/** Estrategia de una petición. Otro origen, otro método o el panel → `red` (no se toca). */
export function estrategiaDe({ url, method, mode, origen }: PeticionRuta): Estrategia {
  if (url.origin !== origen || method !== 'GET') return { tipo: 'red' };
  const ruta = normalizar(url.pathname);
  if (VIDEO.test(ruta)) return { tipo: 'red' };
  if (ruta === '/admin' || ruta.startsWith('/admin/') || ruta.startsWith('/api/admin')) return { tipo: 'red' };
  if (mode === 'navigate') return estrategiaDePagina(ruta);
  if (ruta.startsWith('/api/')) return estrategiaDeApi(ruta);
  return coincide(ESTATICOS, ruta) ? { tipo: 'estatico', conHash: ruta.startsWith('/_astro/') } : { tipo: 'red' };
}

/** Clave de una página en la caché: sin query ni hash (`?empresa=` no cambia lo que se ve con sesión). */
export function clavePagina(url: URL): string {
  return `${url.origin}${normalizar(url.pathname)}`;
}

/** `true` si la URL guardada es una página del recorrido de esa audiencia (para la entrada sin red). */
export function esPaginaDeAudiencia(url: URL, audiencia: AudienciaRuta): boolean {
  const usuario = PAGINAS_USUARIO.exec(normalizar(url.pathname));
  return usuario !== null && usuario[1] === audiencia && usuario[2]?.startsWith('actividad/') === true;
}

/** La red dice que la página ya no es para esta sesión: redirige (sesión vencida) o responde 403 (otra audiencia). */
export function yaNoCorresponde(res: Response): boolean {
  return res.type === 'opaqueredirect' || res.redirected || res.status === 403;
}
