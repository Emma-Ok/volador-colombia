import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CACHE_USUARIO } from '../src/core/pwa/rutas';
import { navegador } from './swFalso';

const PAGINA = '/sst/actividad/a';
const estaticas = async (n: ReturnType<typeof navegador>) => (await n.caches.keys()).filter((c) => c.startsWith('volador-estatico-'));

/** Despliegue `v`: la página de la actividad pide su propio JS y el del despliegue anterior deja de existir. */
function publicar({ servidor }: ReturnType<typeof navegador>, v: number) {
  servidor.delete(`/_astro/app.v${v - 1}.js`);
  servidor.set(PAGINA, `html v${v}`);
  servidor.set(`/_astro/app.v${v}.js`, `js v${v}`);
  servidor.set(`/_astro/offline.v${v}.js`, `offline v${v}`);
}

/** Un celular que instaló la versión 1 y abrió la actividad con red. */
async function conVersion1() {
  const n = navegador();
  publicar(n, 1);
  await n.instalar(['/_astro/offline.v1.js']);
  await n.abrir(PAGINA);
  await n.asentar();
  await n.pedir('/_astro/app.v1.js');
  await n.asentar();
  return n;
}

async function desplegar(n: ReturnType<typeof navegador>, v: number) {
  publicar(n, v);
  await n.instalar([`/_astro/offline.v${v}.js`]);
}

describe('despliegue con un service worker nuevo y una página guardada del anterior', () => {
  it('con red se ve la página nueva, no la copia vieja', async () => {
    const n = await conVersion1();
    await desplegar(n, 2);
    expect(await n.abrir(PAGINA)).toEqual({ status: 200, texto: 'html v2' });
  });

  it('sin red, la copia vieja conserva los archivos de su despliegue', async () => {
    const n = await conVersion1();
    await desplegar(n, 2);
    n.estado.enLinea = false;
    expect((await n.abrir(PAGINA)).texto).toBe('html v1');
    expect(await n.pedir('/_astro/app.v1.js')).toEqual({ status: 200, texto: 'js v1' });
  });

  it('lo que se siguió usando sobrevive a otro despliegue más', async () => {
    const n = await conVersion1();
    await desplegar(n, 2);
    n.estado.enLinea = false;
    await n.pedir('/_astro/app.v1.js');
    n.estado.enLinea = true;
    await desplegar(n, 3);
    n.estado.enLinea = false;
    expect((await n.pedir('/_astro/app.v1.js')).status).toBe(200);
  });

  it('solo quedan la caché actual y la anterior', async () => {
    const n = await conVersion1();
    const [v1] = await estaticas(n);
    await desplegar(n, 2);
    expect(await estaticas(n)).toHaveLength(2);
    await desplegar(n, 3);
    expect(await estaticas(n)).toHaveLength(2);
    expect(await estaticas(n)).not.toContain(v1);
  });

  it('"Sin conexión" es la de la versión actual, aunque la anterior siga guardada', async () => {
    const n = await conVersion1();
    n.servidor.set('/offline/', 'Sin conexión v2');
    await desplegar(n, 2);
    n.estado.enLinea = false;
    expect((await n.abrir('/sst/ingresar')).texto).toBe('Sin conexión v2');
  });
});

describe('página del recorrido: la red y, de respaldo, la copia', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('si la red tarda, muestra la copia y no guarda la página tardía (sus archivos no se han pedido)', async () => {
    const n = await conVersion1();
    n.servidor.set(PAGINA, 'html v2');
    n.estado.demora = 10_000;
    const abierta = n.abrir(PAGINA);
    await vi.advanceTimersByTimeAsync(3_000);
    expect((await abierta).texto).toBe('html v1');
    await vi.advanceTimersByTimeAsync(10_000);
    await n.asentar();
    const usuario = await n.caches.open(CACHE_USUARIO);
    expect(await (await usuario.match(PAGINA))?.text()).toBe('html v1');
  });

  it('si el servidor falla (5xx), muestra la copia y la conserva', async () => {
    const n = await conVersion1();
    n.servidor.set(PAGINA, 503);
    expect(await n.abrir(PAGINA)).toEqual({ status: 200, texto: 'html v1' });
    await n.asentar();
    n.estado.enLinea = false;
    expect((await n.abrir(PAGINA)).texto).toBe('html v1');
  });

  it('si ya no es para esta sesión (403), olvida la copia', async () => {
    const n = await conVersion1();
    n.servidor.set(PAGINA, 403);
    expect((await n.abrir(PAGINA)).status).toBe(403);
    await n.asentar();
    n.estado.enLinea = false;
    expect((await n.abrir(PAGINA)).texto).toBe('Sin conexión');
  });
});

describe('archivos públicos', () => {
  it('un documento sin hash corregido llega sin que cambie el service worker', async () => {
    const n = await conVersion1();
    n.servidor.set('/docs/formato.pdf', 'versión 1');
    expect((await n.pedir('/docs/formato.pdf')).texto).toBe('versión 1');
    await n.asentar();
    n.servidor.set('/docs/formato.pdf', 'versión 2');
    // La copia al instante, y por detrás la nueva (confirmada con el servidor, no con la caché HTTP).
    expect((await n.pedir('/docs/formato.pdf')).texto).toBe('versión 1');
    await n.asentar();
    expect(n.pedidas.at(-1)).toEqual({ ruta: '/docs/formato.pdf', cache: 'no-cache' });
    expect((await n.pedir('/docs/formato.pdf')).texto).toBe('versión 2');
  });

  it('sin red, el documento guardado sigue disponible', async () => {
    const n = await conVersion1();
    n.servidor.set('/docs/formato.pdf', 'versión 1');
    await n.pedir('/docs/formato.pdf');
    await n.asentar();
    n.estado.enLinea = false;
    expect((await n.pedir('/docs/formato.pdf')).texto).toBe('versión 1');
  });

  it('un archivo con hash guardado no se vuelve a pedir', async () => {
    const n = await conVersion1();
    const antes = n.pedidas.length;
    expect((await n.pedir('/_astro/app.v1.js')).texto).toBe('js v1');
    expect(n.pedidas).toHaveLength(antes);
  });
});
