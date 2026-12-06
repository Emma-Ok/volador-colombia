import { statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { DocumentFileType } from '@modules/sst/domain/types';
import { officeOnlineViewer } from '@modules/sst/data/media.data';
import { previewDomId } from '@modules/sst/services/progress';
import { documents, first, isDesktop, labels, openTask, stubExternalServices, waitForInductionReady } from './fixtures';

const CONTENT_TYPES: Readonly<Record<DocumentFileType, string>> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

/** Origen "publicado" de mentira: todas sus peticiones se sirven desde el servidor de pruebas. */
const PUBLISHED_ORIGIN = 'https://portal-volador.test';

async function servePublished(page: Page, baseURL: string): Promise<void> {
  await page.route(`${PUBLISHED_ORIGIN}/**`, async (route) => {
    const url = new URL(route.request().url());
    const response = await route.fetch({ url: `${baseURL}${url.pathname}${url.search}` });
    await route.fulfill({ response });
  });
  await page.route(`${new URL(officeOnlineViewer.embedUrlPrefix).origin}/**`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>office</title>' }),
  );
}

test.describe('Formatos oficiales (Word/Excel reales)', () => {
  test('los 4 formatos están publicados: sin marcadores, con slug y la extensión de su tipo', () => {
    expect(documents).toHaveLength(4);
    for (const doc of documents) {
      expect(doc.isPlaceholder).toBeUndefined();
      expect(doc.downloadUrl).toMatch(/^\/docs\/sst\/[a-z0-9-]+\.(pdf|docx|xlsx)$/);
      expect(doc.downloadUrl.endsWith(`.${doc.fileType}`)).toBe(true);
      expect(doc.downloadFileName.endsWith(`.${doc.fileType}`)).toBe(true);
      // El peso declarado en los datos es el del archivo publicado.
      expect(statSync(join(process.cwd(), 'public', doc.downloadUrl)).size).toBe(doc.fileSizeBytes);
    }
  });

  for (const doc of documents) {
    test(`${doc.code} se sirve con 200, el archivo completo y sin caer en una página HTML`, async ({ request }) => {
      const res = await request.get(doc.downloadUrl);
      expect(res.status()).toBe(200);
      // `astro preview` no envía Content-Type para .docx/.xlsx; nginx (Docker) y Cloudflare sí, por extensión.
      // Si llega, debe ser el del tipo real (nunca text/html de una página de error).
      const type = res.headers()['content-type'] ?? '';
      if (type !== '') expect(type).toContain(CONTENT_TYPES[doc.fileType]);
      const body = await res.body();
      expect(body.byteLength).toBe(doc.fileSizeBytes);
      // Firma del archivo: ZIP para Word/Excel (OOXML) y %PDF para PDF.
      expect(body.subarray(0, 4).toString('latin1')).toBe(doc.fileType === 'pdf' ? '%PDF' : 'PK\u0003\u0004');
    });
  }

  test('"Descargar formato" descarga cada formato con su nombre legible y muestra tipo y peso', async ({ page }, testInfo) => {
    for (const doc of documents) {
      await stubExternalServices(page);
      await page.goto('/sst');
      await waitForInductionReady(page);
      const scope = await openTask(page, doc, testInfo);
      const link = scope.getByRole('link', { name: labels.primaryAction.document });
      await expect(link).toHaveAccessibleDescription(
        new RegExp(`^${labels.fileTypes[doc.fileType]} · \\d+ KB$`),
      );
      await expect(scope.locator('[data-file-meta]')).toBeVisible();
      const [download] = await Promise.all([page.waitForEvent('download'), link.click()]);
      expect(download.suggestedFilename()).toBe(doc.downloadFileName);
    }
  });

  test('en el sitio publicado, Word/Excel se previsualizan con el visor de Office', async ({ page, baseURL }, testInfo) => {
    if (!baseURL) throw new Error('Falta baseURL');
    const doc = first(
      documents.filter((d) => d.fileType !== 'pdf'),
      'formatos Word/Excel',
    );
    await stubExternalServices(page);
    await servePublished(page, baseURL);
    await page.goto(`${PUBLISHED_ORIGIN}/sst`);
    await waitForInductionReady(page);
    const scope = await openTask(page, doc, testInfo);
    await scope.locator(`[aria-controls="${previewDomId(doc.id)}"]`).click();

    const frame = page.locator(`#${previewDomId(doc.id)} [data-slot="document-preview"]`);
    await expect(frame).toHaveAttribute('data-state', 'ready');
    const src = await frame.locator('iframe').getAttribute('src');
    expect(src?.startsWith(officeOnlineViewer.embedUrlPrefix)).toBe(true);
    // La URL del archivo es absoluta (la del sitio publicado), codificada.
    const fileUrl = decodeURIComponent((src ?? '').slice(officeOnlineViewer.embedUrlPrefix.length));
    expect(fileUrl).toMatch(/^https:\/\//);
    expect(new URL(fileUrl).pathname).toBe(doc.downloadUrl);

    // En el celular se mantiene "Abrir en pestaña nueva" (visor completo de Office).
    const open = page.locator(`#${previewDomId(doc.id)}`).getByRole('link', { name: labels.openExternal });
    if (isDesktop(testInfo)) {
      await expect(open).toBeHidden();
    } else {
      await expect(open).toBeVisible();
      await expect(open).toHaveAttribute('href', `${officeOnlineViewer.pageUrlPrefix}${encodeURIComponent(fileUrl)}`);
      await expect(open).toHaveAttribute('target', '_blank');
    }
  });
});
