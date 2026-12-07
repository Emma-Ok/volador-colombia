import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** Reglas de dependencia de la arquitectura hexagonal liviana (skill `arquitectura-backend`). */
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '../src');

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (statSync(ruta).isDirectory()) return archivos(ruta);
    return ruta.endsWith('.ts') ? [ruta] : [];
  });
}

/** Capa de cada import relativo del archivo (`dominio`, `aplicacion`, `puertos`, `adaptadores`, `http`, `lib`…). */
function capasImportadas(ruta: string): { capa: string; tipo: boolean }[] {
  const texto = readFileSync(ruta, 'utf8');
  return [...texto.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'(\.[^']+)';/gms)].map((m) => {
    const destino = relative(SRC, resolve(dirname(ruta), m[2] ?? ''));
    return { capa: destino.split('/')[0] ?? '', tipo: m[1] !== undefined };
  });
}

function violaciones(capa: string, prohibidas: readonly string[], soloTipos: readonly string[] = []): string[] {
  return archivos(join(SRC, capa)).flatMap((ruta) =>
    capasImportadas(ruta)
      .filter((i) => prohibidas.includes(i.capa) || (soloTipos.includes(i.capa) && !i.tipo))
      .map((i) => `${relative(SRC, ruta)} → ${i.capa}`),
  );
}

describe('arquitectura del backend', () => {
  it('la prueba ve los imports de cada capa (no pasa en vacío)', () => {
    const capas = capasImportadas(join(SRC, 'aplicacion/index.ts')).map((i) => i.capa);
    expect(capas).toContain('aplicacion');
    expect(capas).toContain('puertos');
    expect(capasImportadas(join(SRC, 'dominio/progreso.ts'))).toEqual([{ capa: 'puertos', tipo: true }]);
  });

  it('el dominio no depende de la aplicación, los adaptadores ni HTTP (de los puertos, solo tipos)', () => {
    expect(violaciones('dominio', ['aplicacion', 'adaptadores', 'http', 'services', 'repositories'], ['puertos'])).toEqual([]);
  });

  it('los puertos solo declaran contratos: no importan adaptadores, aplicación ni HTTP', () => {
    expect(violaciones('puertos', ['aplicacion', 'adaptadores', 'http'])).toEqual([]);
  });

  it('la aplicación no conoce a los adaptadores ni a HTTP', () => {
    expect(violaciones('aplicacion', ['adaptadores', 'http'])).toEqual([]);
  });

  it('HTTP llama a casos de uso: nunca a un adaptador', () => {
    expect(violaciones('http', ['adaptadores'])).toEqual([]);
  });

  it('solo los adaptadores de Supabase usan @supabase/*', () => {
    const fuera = archivos(SRC)
      .filter((ruta) => !relative(SRC, ruta).startsWith('adaptadores/supabase/'))
      .filter((ruta) => readFileSync(ruta, 'utf8').includes("from '@supabase/"));
    expect(fuera.map((r) => relative(SRC, r))).toEqual([]);
  });
});
