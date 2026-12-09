import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.ts';
import { createServices } from '../src/aplicacion/index.ts';
import { CONFIG_PRUEBAS, crearRepositoriosEnMemoria, relojEn } from './fakes.ts';

const ENV = { SUPABASE_URL: 'http://no-usado', SUPABASE_SERVICE_ROLE_KEY: 'no-usado', PUBLIC_SITE_URL: 'http://localhost:4321' };

function montar() {
  const { repos } = crearRepositoriosEnMemoria(relojEn('2026-12-05T10:00:00.000Z').ahora);
  const app = createApp(() => createServices(repos, CONFIG_PRUEBAS));
  return (path: string, init?: RequestInit) => app.request(path, init, ENV);
}

describe('GET /api/salud', () => {
  it('responde 200 { ok: true } sin sesión, sin caché y sin revelar versión ni ambiente', async () => {
    const res = await montar()('/api/salud');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('una ruta protegida sin cookie sigue respondiendo 401', async () => {
    const request = montar();
    expect((await request('/api/sst/programa')).status).toBe(401);
    expect((await request('/api/admin/resumen')).status).toBe(401);
  });

  it('no agrega cabeceras CORS (mismo origen por el Service Binding) aunque llegue un Origin ajeno', async () => {
    const res = await montar()('/api/salud', { headers: { origin: 'https://otro-sitio.example' } });
    expect(res.headers.get('access-control-allow-origin')).toBeNull();
  });
});
