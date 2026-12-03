import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { Activity, DocumentActivity, InductionStep } from '@modules/sst/domain/types';
import { describeActivityMeta, resolveActivityMeta } from '@modules/sst/lib/activity-meta';
import { previewDomId } from '@modules/sst/services/progress';
import { documents, first, gotoInduction, isDesktop, labels, openTask, program, steps, taskRow, videos } from './fixtures';

const firstDocument = first(documents, 'documentos');
const secondDocument = documents[1];
const playableVideo = first(
  videos.filter((v) => !v.isPlaceholder),
  'videos publicados',
);

function stepOf(activity: Activity): InductionStep {
  return first(
    steps.filter((s) => s.activities.some((a) => a.id === activity.id)),
    `el paso de ${activity.id}`,
  );
}

/** Botón "Vista previa" / "Ocultar vista previa" (se ubica por `aria-controls`: su nombre cambia). */
function previewToggle(scope: Locator, activity: DocumentActivity): Locator {
  return scope.locator(`[aria-controls="${previewDomId(activity.id)}"]`);
}

function previewFrame(page: Page, activity: DocumentActivity): Locator {
  return page.locator(`#${previewDomId(activity.id)} [data-slot="document-preview"]`);
}

/** Cierra la hoja (móvil) para poder tocar otra fila; en escritorio no hace nada. */
async function closeSheet(scope: Locator, testInfo: TestInfo): Promise<void> {
  if (isDesktop(testInfo)) return;
  await scope.getByRole('button', { name: labels.close }).click();
  await expect(scope).toBeHidden();
}

test.describe('Detalle de la actividad: ficha técnica y vista previa', () => {
  for (const activity of [firstDocument, playableVideo]) {
    test(`la ficha técnica muestra 3 datos (${activity.kind})`, async ({ page }, testInfo) => {
      await gotoInduction(page, `#${stepOf(activity).anchor}`);
      const scope = await openTask(page, activity, testInfo);
      const expected = describeActivityMeta(resolveActivityMeta(activity, program.metaDefaults), labels.meta);
      expect(expected).toHaveLength(3);
      const facts = scope.locator('dl');
      await expect(facts.locator('dt')).toHaveText(expected.map((e) => e.label));
      await expect(facts.locator('dd')).toHaveText(expected.map((e) => e.value));
    });
  }

  test('"Vista previa" alterna aria-expanded, abre el contenedor y muestra el respaldo', async ({ page }, testInfo) => {
    await gotoInduction(page);
    const scope = await openTask(page, firstDocument, testInfo);
    const toggle = previewToggle(scope, firstDocument);
    await expect(toggle).toHaveAccessibleName(labels.preview.show);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Nada se monta (ni se descarga) antes de abrir.
    await expect(previewFrame(page, firstDocument)).toHaveCount(0);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAccessibleName(labels.preview.hide);
    const frame = previewFrame(page, firstDocument);
    await expect(frame).toBeVisible();
    const box = await frame.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.width / box.height).toBeCloseTo(4 / 3, 1);

    // Word/Excel en localhost: el visor de Office no alcanza el archivo. Aviso + descarga, sin iframe.
    expect(firstDocument.fileType).not.toBe('pdf');
    await expect(frame).toHaveAttribute('data-state', 'published-only');
    await expect(frame.getByText(labels.preview.publishedOnlyTitle, { exact: true })).toBeVisible();
    await expect(frame.locator('iframe')).toHaveCount(0);
    const download = frame.getByRole('link', { name: labels.primaryAction.document });
    await expect(download).toHaveAttribute('href', firstDocument.downloadUrl);
    await expect(download).toHaveAttribute('download', firstDocument.downloadFileName);

    // El código del formato aparece una sola vez en el panel (badge mono), también con la vista previa abierta.
    await expect(scope.getByText(firstDocument.code, { exact: true })).toHaveCount(1);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(frame).toHaveCount(0);
  });

  test('cambiar de actividad cierra la vista previa', async ({ page }, testInfo) => {
    if (!secondDocument) throw new Error('Faltan documentos');
    await gotoInduction(page);
    let scope = await openTask(page, firstDocument, testInfo);
    await previewToggle(scope, firstDocument).click();
    await expect(previewFrame(page, firstDocument)).toBeVisible();

    await closeSheet(scope, testInfo);
    scope = await openTask(page, secondDocument, testInfo);
    await expect(previewToggle(scope, secondDocument)).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('[data-slot="document-preview"]')).toHaveCount(0);

    // Volver a la primera tampoco la reabre.
    await closeSheet(scope, testInfo);
    scope = await openTask(page, firstDocument, testInfo);
    await expect(previewToggle(scope, firstDocument)).toHaveAttribute('aria-expanded', 'false');
    await expect(taskRow(page, firstDocument)).toBeVisible();
  });

  test('solo los formatos tienen vista previa', async ({ page }, testInfo) => {
    await gotoInduction(page, `#${stepOf(playableVideo).anchor}`);
    const scope = await openTask(page, playableVideo, testInfo);
    await expect(scope.getByRole('button', { name: labels.preview.show })).toHaveCount(0);
  });
});
