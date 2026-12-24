import { compilar } from '../integraciones/service-worker.mjs';

/**
 * Navegador de mentira para el service worker **compilado** (el mismo `/sw.js` que sale del build): Cache API en
 * memoria, un servidor que la prueba cambia como en un despliegue y los eventos `install`, `activate` y `fetch`.
 */
export const ORIGEN = 'https://portal.example';

const absoluta = (ruta: string) => new URL(ruta, ORIGEN).href;
const urlDe = (peticion: string | { readonly url: string }) => absoluta(typeof peticion === 'string' ? peticion : peticion.url);

/** Respuesta del mismo origen (`type: 'basic'`, que `new Response` no permite fijar). */
function basica(cuerpo: string, status = 200): Response {
  const res = new Response(cuerpo, { status });
  Object.defineProperty(res, 'type', { value: 'basic' });
  Object.defineProperty(res, 'clone', { value: () => basica(cuerpo, status) });
  return res;
}

class CacheFalsa {
  readonly filas = new Map<string, Response>();
  async match(peticion: string | Request) {
    return this.filas.get(urlDe(peticion))?.clone();
  }
  async put(peticion: string | Request, res: Response) {
    this.filas.set(urlDe(peticion), res);
  }
  async delete(peticion: string | Request) {
    return this.filas.delete(urlDe(peticion));
  }
}

/** `caches`: las cachés salen en orden de creación, como en el navegador. */
class CachesFalsas {
  readonly todas = new Map<string, CacheFalsa>();
  readonly #pedir: (peticion: string | Request) => Promise<Response>;
  constructor(pedir: (peticion: string | Request) => Promise<Response>) {
    this.#pedir = pedir;
  }
  async open(nombre: string) {
    const pedir = this.#pedir;
    const cache = this.todas.get(nombre) ?? new CacheFalsa();
    this.todas.set(nombre, cache);
    return Object.assign(cache, {
      addAll: async (peticiones: readonly Request[]) => {
        for (const p of peticiones) await cache.put(p, await pedir(p));
      },
    });
  }
  async keys() {
    return [...this.todas.keys()];
  }
  async delete(nombre: string) {
    return this.todas.delete(nombre);
  }
  async match(peticion: string | Request, { cacheName }: { readonly cacheName?: string } = {}) {
    for (const [nombre, cache] of this.todas) {
      const res = cacheName === undefined || cacheName === nombre ? await cache.match(peticion) : undefined;
      if (res) return res;
    }
    return undefined;
  }
}

type Manejador = (evento: Record<string, unknown>) => void;

export function navegador() {
  /** Lo que hay publicado ahora: ruta → contenido, o el estado HTTP de una falla. */
  const servidor = new Map<string, string | number>([['/offline/', 'Sin conexión']]);
  const estado = { enLinea: true, demora: 0 };
  const pedidas: { readonly ruta: string; readonly cache: RequestCache | undefined }[] = [];

  const pedir = async (peticion: string | Request, init?: RequestInit) => {
    const ruta = new URL(urlDe(peticion)).pathname;
    pedidas.push({ ruta, cache: init?.cache });
    if (estado.demora > 0) await new Promise((resolve) => setTimeout(resolve, estado.demora));
    if (!estado.enLinea) throw new TypeError('Failed to fetch');
    const publicado = servidor.get(ruta);
    if (typeof publicado === 'number') return basica('falla', publicado);
    return publicado === undefined ? basica('no existe', 404) : basica(publicado);
  };
  const caches = new CachesFalsas(pedir);
  let manejadores = new Map<string, Manejador>();

  async function emitir(tipo: string, datos: Record<string, unknown> = {}): Promise<Response | null> {
    const enCurso: Promise<unknown>[] = [];
    let respuesta: Promise<Response> | null = null;
    manejadores.get(tipo)?.({
      ...datos,
      waitUntil: (p: Promise<unknown>) => void enCurso.push(p),
      respondWith: (p: Promise<Response>) => {
        respuesta = p;
      },
    });
    const res = await (respuesta as Promise<Response> | null);
    // Lo que sigue por detrás (también lo que se agregue mientras tanto) termina antes de la próxima acción.
    segundoPlano = (async () => {
      for (const p of enCurso) await p;
    })();
    if (tipo !== 'fetch') await segundoPlano;
    return res;
  }
  let segundoPlano: Promise<void> = Promise.resolve();

  /** Publica un `sw.js` nuevo y el navegador lo instala y lo activa. Otra precarga = otra versión. */
  async function instalar(precarga: readonly string[]): Promise<void> {
    const codigo = await compilar({ precache: ['/offline/', ...precarga], minify: true });
    manejadores = new Map();
    const self = {
      location: { origin: ORIGEN },
      addEventListener: (tipo: string, manejador: Manejador) => void manejadores.set(tipo, manejador),
      skipWaiting: async () => {},
      clients: { claim: async () => {} },
    };
    class PeticionRelativa {
      readonly url: string;
      constructor(ruta: string) {
        this.url = absoluta(ruta);
      }
    }
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- es el service worker compilado por el propio repo
    new Function('self', 'caches', 'fetch', 'Request', codigo)(self, caches, pedir, PeticionRelativa);
    await emitir('install');
    await emitir('activate');
  }

  async function pedirPorSw(ruta: string, mode: string): Promise<{ readonly status: number; readonly texto: string }> {
    const request = { url: absoluta(ruta), method: 'GET', mode };
    const res = (await emitir('fetch', { request })) ?? (await pedir(request as Request));
    return { status: res.status, texto: await res.text() };
  }

  return {
    servidor,
    estado,
    pedidas,
    caches,
    instalar,
    abrir: (ruta: string) => pedirPorSw(ruta, 'navigate'),
    pedir: (ruta: string) => pedirPorSw(ruta, 'cors'),
    /** Espera lo que el service worker dejó en segundo plano. */
    asentar: () => segundoPlano,
  };
}
