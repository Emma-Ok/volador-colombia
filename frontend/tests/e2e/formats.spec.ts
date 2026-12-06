import { readdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { expect, test } from '@playwright/test';

/**
 * Archivos publicados en `public/docs/sst/` (formatos del programa y guías). Qué formato descarga cada actividad lo
 * dice el programa en la BD (`actividades.config`): la coincidencia de ruta, nombre y peso con estos archivos la
 * verifican `programa.spec.ts` y `document-access.spec.ts` (con la API).
 */
const DIR = join(process.cwd(), 'public', 'docs', 'sst');
const archivos = readdirSync(DIR).filter((f) => !f.startsWith('.'));

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

test.describe('Documentos publicados (Word/Excel/PDF reales)', () => {
  test('solo hay PDF, Word y Excel, con nombre en kebab-case', () => {
    expect(archivos.length).toBeGreaterThan(0);
    for (const archivo of archivos) {
      expect(archivo).toMatch(/^[a-z0-9-]+\.(pdf|docx|xlsx)$/);
    }
  });

  for (const archivo of archivos) {
    test(`${archivo} se sirve con 200, completo y sin caer en una página HTML`, async ({ request }) => {
      const url = `/docs/sst/${archivo}`;
      const res = await request.get(url);
      expect(res.status()).toBe(200);
      // `astro preview` no envía Content-Type para .docx/.xlsx; nginx (Docker) y Cloudflare sí, por extensión.
      const type = res.headers()['content-type'] ?? '';
      if (type !== '') expect(type).toContain(CONTENT_TYPES[extname(archivo)]);
      const body = await res.body();
      expect(body.byteLength).toBe(statSync(join(DIR, archivo)).size);
      // Firma del archivo: ZIP para Word/Excel (OOXML) y %PDF para PDF.
      expect(body.subarray(0, 4).toString('latin1')).toBe(extname(archivo) === '.pdf' ? '%PDF' : 'PK\u0003\u0004');
    });
  }
});
