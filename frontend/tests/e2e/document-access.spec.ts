import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { ActividadFormato, ProgramaTrabajador } from '@volador/shared';
import { actividadHref } from '@modules/sst/lib/capacitacion';
import { aDocumento } from '@modules/sst/lib/programa';
import { previewDomId } from '@modules/sst/services/progress';
import { induccion, ingresar, labels, leerPrograma, skipSinApi, trainingResources } from './fixtures';

/**
 * Prueba de punta a punta de los formatos: el trabajador DESCARGA el archivo completo y lo PREVISUALIZA.
 *
 * Sin stubs del visor de Office: Microsoft descarga el archivo desde el sitio publicado (`site` en
 * `astro.config.mjs`), así que la vista previa solo pasa si producción sirve exactamente el archivo del repositorio.
 *
 * Los formatos salen del programa (`GET /api/sst/programa`): las pruebas con sesión necesitan la API. No supone un
 * programa fijo: prueba los formatos de DESCARGA que haya (archivo en `public/`). Los digitales (`formatoId`) se
 * diligencian en la app y no tienen archivo que bajar; si el programa de dev no tiene ninguno de descarga, esas
 * pruebas se omiten y lo dicen.
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker document-access    # contra `pnpm dev`
 *   PLAYWRIGHT_BASE_URL=https://<sitio> pnpm test:e2e:docker document-access          # sitio desplegado
 */

/** Archivo del repositorio que debe llegar al trabajador (`public/<downloadUrl>`). */
function repoFile(url: string): Promise<Buffer> {
  return readFile(join(process.cwd(), 'public', url));
}

/** Sesiones del visor de Office: solo se abren cuando Microsoft logró descargar y leer el archivo. */
const OFFICE_RENDERED = /^https:\/\/[a-z0-9-]+-(word-view|excel)\.officeapps\.live\.com\//;
/** Página de error del visor ("File not found… not publicly accessible"). */
const OFFICE_NOT_FOUND = /^https:\/\/view\.officeapps\.live\.com\/op\/filenotfound\.htm/;

type OfficeViewerState = 'loading' | 'rendered' | 'not-found';

function officeViewerState(page: Page): OfficeViewerState {
  const urls = page.frames().map((f) => f.url());
  if (urls.some((u) => OFFICE_NOT_FOUND.test(u))) return 'not-found';
  if (urls.some((u) => OFFICE_RENDERED.test(u))) return 'rendered';
  return 'loading';
}

/** Formatos de descarga del programa (los digitales, con `formatoId`, no tienen archivo). */
function formatosDe(pt: ProgramaTrabajador): ActividadFormato[] {
  return pt.programa.secciones.flatMap((s) => s.actividades).filter((a): a is ActividadFormato => a.tipo === 'formato' && !a.formatoId);
}

/** Sesión del trabajador de prueba y formatos de descarga de su programa (se omite la prueba si no hay). */
async function formatos(page: Page): Promise<ActividadFormato[]> {
  await skipSinApi(page);
  await ingresar(page);
  const pt = await leerPrograma(page);
  const lista = formatosDe(pt);
  const digitales = pt.programa.secciones.flatMap((s) => s.actividades).filter((a) => a.tipo === 'formato' && a.formatoId);
  test.skip(
    lista.length === 0,
    `El programa de dev no tiene formatos de descarga (${digitales.length} digitales): no hay archivo que descargar ni previsualizar.`,
  );
  return lista;
}

test.describe('Formatos SST: descarga y vista previa reales', () => {
  test('"Descargar formato" descarga cada archivo completo', async ({ page }) => {
    for (const actividad of await formatos(page)) {
      const doc = aDocumento(actividad);
      await page.goto(actividadHref(actividad.id));
      const link = page.getByRole('link', { name: labels.primaryAction.document }).locator('visible=true');
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);

      expect(download.suggestedFilename()).toBe(doc.downloadFileName);
      expect(await download.failure()).toBeNull();
      const received = await readFile(await download.path());
      // Byte a byte el archivo del repositorio (no una página de error ni un archivo truncado).
      expect(received.byteLength, doc.code).toBe(doc.fileSizeBytes);
      expect(received.equals(await repoFile(doc.downloadUrl))).toBe(true);
    }
  });

  test('la vista previa abre los Word/Excel en el visor de Office', async ({ page, request }) => {
    test.slow(); // el visor de Microsoft tarda en arrancar
    for (const actividad of (await formatos(page)).filter((a) => a.config.formato !== 'pdf')) {
      const doc = aDocumento(actividad);
      await page.goto(actividadHref(actividad.id));
      await page.getByRole('button', { name: labels.preview.show }).locator('visible=true').click();

      const panel = page.locator(`#${previewDomId(doc.id)} [data-slot="document-preview"]`);
      await expect(panel).toHaveAttribute('data-state', 'ready');
      const iframe = panel.locator('iframe');
      await expect(iframe).toBeVisible();
      const src = (await iframe.getAttribute('src')) ?? '';
      const { embedUrlPrefix } = induccion.documentViewer;
      expect(src.startsWith(embedUrlPrefix)).toBe(true);
      const fileUrl = decodeURIComponent(src.slice(embedUrlPrefix.length));

      // Lo que descarga Microsoft: el sitio publicado debe servir exactamente el archivo del repositorio.
      const published = await request.get(fileUrl);
      expect(published.status(), `${fileUrl} debe estar publicado`).toBe(200);
      expect((await published.body()).equals(await repoFile(doc.downloadUrl))).toBe(true);

      // Y el visor real lo abre (sesión de Word/Excel), sin caer en "File not found".
      await expect.poll(() => officeViewerState(page), { timeout: 60_000, message: `visor de Office para ${fileUrl}` }).not.toBe('loading');
      expect(officeViewerState(page)).toBe('rendered');
    }
  });

  test('la guía PDF de capacitaciones está publicada completa', async ({ request }) => {
    const guides = trainingResources.filter((r) => r.kind === 'document');
    expect(guides.length).toBeGreaterThan(0);
    for (const guide of guides) {
      const res = await request.get(guide.externalUrl);
      expect(res.status(), `${guide.externalUrl} debe estar publicado`).toBe(200);
      expect((await res.body()).equals(await repoFile(guide.externalUrl))).toBe(true);
    }
  });
});
