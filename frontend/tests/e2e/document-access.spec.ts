import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { DocumentActivity } from '@modules/sst/domain/types';
import { previewDomId } from '@modules/sst/services/progress';
import { documents, labels, openTask, program, trainingResources, waitForInductionReady } from './fixtures';

/**
 * Prueba de punta a punta de los formatos: el trabajador DESCARGA el archivo completo y lo PREVISUALIZA.
 *
 * Sin stubs del visor de Office: Microsoft descarga el archivo desde el sitio publicado (`site` en
 * `astro.config.mjs`), así que la vista previa solo pasa si producción sirve exactamente el archivo del repositorio.
 *
 *   pnpm exec playwright test document-access                                       # portal local (build + preview)
 *   PLAYWRIGHT_BASE_URL=https://<sitio> pnpm exec playwright test document-access   # sitio desplegado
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

async function openDocument(page: Page, doc: DocumentActivity, testInfo: Parameters<typeof openTask>[2]) {
  await page.goto('/sst');
  await waitForInductionReady(page);
  return openTask(page, doc, testInfo);
}

const officeDocuments = documents.filter((d) => d.fileType !== 'pdf');

test.describe('Formatos SST: descarga y vista previa reales', () => {
  for (const doc of documents) {
    test(`${doc.code}: "${labels.primaryAction.document}" descarga el archivo completo`, async ({ page }, testInfo) => {
      const scope = await openDocument(page, doc, testInfo);
      const link = scope.getByRole('link', { name: labels.primaryAction.document });
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);

      expect(download.suggestedFilename()).toBe(doc.downloadFileName);
      expect(await download.failure()).toBeNull();
      const received = await readFile(await download.path());
      // Byte a byte el archivo del repositorio (no una página de error ni un archivo truncado).
      expect(received.byteLength).toBe(doc.fileSizeBytes);
      expect(received.equals(await repoFile(doc.downloadUrl))).toBe(true);
    });
  }

  for (const doc of officeDocuments) {
    test(`${doc.code}: la vista previa abre el documento en el visor de Office`, async ({ page, request }, testInfo) => {
      test.slow(); // el visor de Microsoft tarda en arrancar
      const scope = await openDocument(page, doc, testInfo);
      await scope.getByRole('button', { name: labels.preview.show }).click();

      const panel = page.locator(`#${previewDomId(doc.id)} [data-slot="document-preview"]`);
      await expect(panel).toHaveAttribute('data-state', 'ready');
      const iframe = panel.locator('iframe');
      await expect(iframe).toBeVisible();
      const src = (await iframe.getAttribute('src')) ?? '';
      const { embedUrlPrefix } = program.documentViewer;
      expect(src.startsWith(embedUrlPrefix)).toBe(true);
      const fileUrl = decodeURIComponent(src.slice(embedUrlPrefix.length));

      // Lo que descarga Microsoft: el sitio publicado debe servir exactamente el archivo del repositorio.
      const published = await request.get(fileUrl);
      expect(published.status(), `${fileUrl} debe estar publicado`).toBe(200);
      expect((await published.body()).equals(await repoFile(doc.downloadUrl))).toBe(true);

      // Y el visor real lo abre (sesión de Word/Excel), sin caer en "File not found".
      await expect
        .poll(() => officeViewerState(page), { timeout: 60_000, message: `visor de Office para ${fileUrl}` })
        .not.toBe('loading');
      expect(officeViewerState(page)).toBe('rendered');
      await expect(iframe).toBeVisible();
    });
  }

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
