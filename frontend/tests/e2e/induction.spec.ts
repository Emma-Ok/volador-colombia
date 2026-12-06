import { expect, test } from '@playwright/test';
import {
  availableActivities,
  confirmButton,
  dockCta,
  documents,
  expectActiveStep,
  expectProgress,
  first,
  forms,
  gotoInduction,
  isDesktop,
  labels,
  openTask,
  presentations,
  progressBar,
  quickLinks,
  railStep,
  sectionTrigger,
  seedProgress,
  stepIds,
  steps,
  taskRow,
  trackableIds,
  videos,
  waitForInductionReady,
} from './fixtures';
import { formatTemplate, isAvailable } from '@modules/sst/services/progress';

const [step1, step2, step3] = [first(steps, 'pasos'), steps[1], steps[2]];
const playableVideo = first(
  videos.filter((v) => !v.isPlaceholder),
  'videos publicados',
);
/** IDs de Google Drive asignados (Orden #08.1): título de la actividad → ID. */
const socializationVideoIds: Readonly<Record<string, string>> = {
  'Socialización de políticas': '1AKmxcjSOdhCi21AOXvQcfryMUYX3Vt-C',
  'Reporte de actos y condiciones inseguras': '1ls2z4qesG26p_n2HwGTVLkSyGYrk0h6p',
};
const presentation = first(presentations, 'presentaciones');
const [firstDocument, secondDocument] = [first(documents, 'documentos'), documents[1]];
const firstForm = first(forms, 'formularios');

test.describe('Inducción SG-SST como asistente guiado', () => {
  test('suma solo las actividades publicadas y el anillo arranca en 0', async ({ page }) => {
    expect(steps).toHaveLength(3);
    expect(trackableIds).toEqual(availableActivities.map((a) => a.id));
    await gotoInduction(page);
    await expectProgress(page, 0);
    await expect(progressBar(page)).toHaveAttribute('aria-valuenow', '0');
  });

  test('sin hash abre el primer paso con pendientes y lo refleja en la URL', async ({ page }) => {
    await gotoInduction(page);
    await expectActiveStep(page, step1);
  });

  test('con el paso 1 completo, sin hash abre el paso 2', async ({ page }) => {
    await seedProgress(page, stepIds(step1));
    await gotoInduction(page);
    expect(step2).toBeDefined();
    if (step2) await expectActiveStep(page, step2);
  });

  test('el selector de pasos permite ir a cualquier paso sin bloquear la navegación', async ({ page }, testInfo) => {
    await gotoInduction(page);
    for (const step of [step3, step2, step1]) {
      if (!step) continue;
      const firstAvailable = first(step.activities.filter(isAvailable), 'actividades publicadas');
      if (isDesktop(testInfo)) {
        // Escritorio: la cabecera de la sección solo pliega/despliega; elegir una tarea activa su paso.
        const header = sectionTrigger(page, step);
        if ((await header.getAttribute('aria-expanded')) !== 'true') await header.click();
        await taskRow(page, firstAvailable).click();
      } else {
        await railStep(page, step).click();
      }
      await expectActiveStep(page, step);
      await expect(taskRow(page, firstAvailable)).toBeVisible();
    }
  });

  test('el hash selecciona el paso al cargar y al cambiar', async ({ page }) => {
    if (!step3) throw new Error('Faltan pasos');
    await gotoInduction(page, `#${step3.anchor}`);
    await expectActiveStep(page, step3);
    await page.evaluate((anchor) => (window.location.hash = anchor), step1.anchor);
    await expectActiveStep(page, step1);
  });

  test('deslizar horizontalmente cambia de paso', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Gesto táctil del móvil');
    if (!step2) throw new Error('Faltan pasos');
    await gotoInduction(page, `#${step1.anchor}`);
    const panel = page.locator(`[data-step-panel="${step1.anchor}"]`);
    const box = await panel.boundingBox();
    if (!box) throw new Error('Panel sin caja');
    const y = box.y + 40;
    await panel.dispatchEvent('pointerdown', { pointerType: 'touch', clientX: box.x + 280, clientY: y });
    await panel.dispatchEvent('pointerup', { pointerType: 'touch', clientX: box.x + 40, clientY: y });
    await expectActiveStep(page, step2);
  });

  test('la hoja se cierra con el botón, con Esc y arrastrándola, y devuelve el foco', async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'En escritorio el detalle va en línea');
    await gotoInduction(page);
    const row = taskRow(page, firstDocument);

    let sheet = await openTask(page, firstDocument, testInfo);
    await sheet.getByRole('button', { name: labels.close }).click();
    await expect(sheet).toBeHidden();
    await expect(row).toBeFocused();

    sheet = await openTask(page, firstDocument, testInfo);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(row).toBeFocused();

    sheet = await openTask(page, firstDocument, testInfo);
    // vaul ignora arrastres en los primeros ~500ms tras abrir (evita cierres accidentales).
    await page.waitForTimeout(600);
    const handle = sheet.locator('[data-drawer-handle]');
    const box = await handle.boundingBox();
    if (!box) throw new Error('Manija sin caja');
    await page.mouse.move(box.x + box.width / 2, box.y + 8);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 220, { steps: 8 });
    await page.mouse.up();
    await expect(sheet).toBeHidden();
  });

  test('completar un formato desde la hoja/detalle suma 1, pasa a la siguiente fila y persiste', async ({ page }, testInfo) => {
    if (!secondDocument) throw new Error('Faltan documentos');
    await gotoInduction(page);
    const scope = await openTask(page, firstDocument, testInfo);
    // El código de formato aparece una sola vez en el detalle: en el badge mono.
    await expect(scope.getByText(firstDocument.code, { exact: true })).toHaveCount(1);
    await expect(scope.getByText(labels.signatureNotice)).toBeVisible();
    const download = scope.getByRole('link', { name: labels.primaryAction.document });
    await expect(download).toHaveAttribute('href', firstDocument.downloadUrl);
    await expect(download).toHaveAttribute('download', firstDocument.downloadFileName);
    // Tipo y peso junto a la descarga ("Word · 39 KB"), asociados como descripción del enlace.
    await expect(download).toHaveAccessibleDescription(/^Word · \d+ KB$/);

    await confirmButton(scope, firstDocument).click();
    await expectProgress(page, 1);
    // Toast discreto con el avance.
    await expect(
      page.getByText(formatTemplate(labels.toast.activityDone, { completed: 1, total: trackableIds.length }), { exact: true }),
    ).toBeVisible();
    // Tras el check animado (600ms) el foco pasa a la siguiente fila pendiente.
    await expect(taskRow(page, secondDocument)).toBeFocused();
    if (isDesktop(testInfo)) {
      await expect(scope.getByRole('heading', { name: secondDocument.title })).toBeVisible();
    } else {
      await expect(scope).toBeHidden();
    }
    await expect(taskRow(page, firstDocument)).toContainText(labels.status.done);

    await page.reload();
    await waitForInductionReady(page);
    await expectProgress(page, 1);
    await expect(taskRow(page, firstDocument)).toContainText(labels.status.done);
  });

  test('el video se ve 16:9 dentro de la hoja/detalle, con respaldo externo, y se marca como visto', async ({ page }, testInfo) => {
    if (!step2) throw new Error('Faltan pasos');
    await gotoInduction(page, `#${step2.anchor}`);
    const scope = await openTask(page, playableVideo, testInfo);
    const iframe = scope.locator('iframe');
    await expect(iframe).toHaveAttribute('src', playableVideo.embedUrl);
    await expect(iframe).toHaveAttribute('title', playableVideo.title);
    await expect(iframe).toHaveAttribute('allow', 'autoplay; fullscreen; picture-in-picture');
    await expect(iframe).toHaveAttribute('allowfullscreen', '');
    const box = await iframe.boundingBox();
    expect(box).not.toBeNull();
    if (box) expect(box.width / box.height).toBeCloseTo(16 / 9, 1);
    await expect(scope.getByRole('button', { name: labels.video.fullscreen })).toBeVisible();
    // Drive queda como respaldo secundario (enlace pequeño), no como acción principal.
    const external = scope.getByRole('link', { name: labels.video.openInProvider });
    await expect(external).toHaveAttribute('href', playableVideo.externalUrl);
    await expect(external).toHaveAttribute('target', '_blank');
    await expect(external).toHaveAttribute('rel', /noopener/);

    await confirmButton(scope, playableVideo).click();
    await expectProgress(page, 1);
  });

  test('la presentación de Canva se ve en el visor y se marca como vista', async ({ page }, testInfo) => {
    if (!step2) throw new Error('Faltan pasos');
    await gotoInduction(page, `#${step2.anchor}`);
    const scope = await openTask(page, presentation, testInfo);
    await expect(scope.locator('iframe')).toHaveAttribute('src', presentation.embedUrl);
    await expect(scope.getByRole('link', { name: labels.primaryAction.presentation })).toHaveAttribute(
      'href',
      presentation.externalUrl,
    );
    await confirmButton(scope, presentation).click();
    await expectProgress(page, 1);
    await expect(taskRow(page, presentation)).toContainText(labels.status.done);
  });

  test('los videos de socialización cargan su iframe /preview de Drive con el ID real', async ({ page }, testInfo) => {
    if (!step2) throw new Error('Faltan pasos');
    expect(videos.filter((v) => v.isPlaceholder)).toEqual([]);
    for (const [title, id] of Object.entries(socializationVideoIds)) {
      const video = first(videos.filter((v) => v.title === title), title);
      await gotoInduction(page, `#${step2.anchor}`);
      const row = taskRow(page, video);
      await expect(row).toBeEnabled();
      await expect(row).not.toContainText(labels.unavailable);
      const scope = await openTask(page, video, testInfo);
      await expect(scope.locator('iframe')).toHaveAttribute('src', `https://drive.google.com/file/d/${id}/preview`);
      await expect(scope.getByRole('link', { name: labels.video.openInProvider })).toHaveAttribute(
        'href',
        `https://drive.google.com/file/d/${id}/view`,
      );
    }
  });

  test('el formulario abre en pestaña nueva y al volver el detalle sigue abierto para marcarlo como enviado', async ({ page }, testInfo) => {
    if (!step3) throw new Error('Faltan pasos');
    await gotoInduction(page, `#${step3.anchor}`);
    const scope = await openTask(page, firstForm, testInfo);
    await expect(scope.getByText(labels.formExplanation)).toBeVisible();
    const link = scope.getByRole('link', { name: labels.primaryAction.form });
    await expect(link).toHaveAttribute('href', firstForm.formUrl);
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', /noopener/);

    const popupPromise = page.waitForEvent('popup');
    await link.click();
    const popup = await popupPromise;
    await popup.close();
    // Simula salir de la pestaña y volver a ella.
    await page.evaluate(() => {
      const setVisibility = (state: DocumentVisibilityState) => {
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      setVisibility('hidden');
      setVisibility('visible');
    });

    await expect(scope).toBeVisible();
    await expect(scope.getByRole('status')).toContainText(labels.formReturnPrompt);
    await confirmButton(scope, firstForm).click();
    await expectProgress(page, 1);
  });

  test('el dock propone continuar con la siguiente pendiente y abre su detalle', async ({ page }, testInfo) => {
    await gotoInduction(page);
    const cta = dockCta(page);
    await expect(cta).toHaveText(formatTemplate(labels.dock.continue, { title: firstDocument.title }));
    await cta.click();
    const scope = isDesktop(testInfo)
      ? page.getByRole('region', { name: labels.detailRegionLabel })
      : page.getByRole('dialog', { name: firstDocument.title });
    await expect(scope.getByRole('heading', { name: firstDocument.title })).toBeVisible();
  });

  test('con el paso completo el dock lleva al siguiente paso', async ({ page }) => {
    if (!step2) throw new Error('Faltan pasos');
    await seedProgress(page, stepIds(step1));
    await gotoInduction(page, `#${step1.anchor}`);
    const cta = dockCta(page);
    await expect(cta).toHaveText(formatTemplate(labels.dock.nextStep, { order: step2.order, title: step2.shortTitle }));
    await cta.click();
    await expectActiveStep(page, step2);
  });

  test('completada, la tarea muestra el badge y permite deshacer', async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'En móvil el drawer se cierra al completar');
    await gotoInduction(page);
    const scope = await openTask(page, firstDocument, testInfo);
    await confirmButton(scope, firstDocument).click();
    await expectProgress(page, 1);
    await taskRow(page, firstDocument).click();
    await expect(scope.getByText(labels.completedBadge, { exact: true })).toBeVisible();
    await scope.getByRole('button', { name: labels.undo }).click();
    await expectProgress(page, 0);
    await expect(confirmButton(scope, firstDocument)).toBeVisible();
  });

  test('al completar un paso aparece el toast y el dock propone el siguiente', async ({ page }, testInfo) => {
    if (!step2) throw new Error('Faltan pasos');
    const ids = stepIds(step1);
    const lastDocument = documents[documents.length - 1];
    if (!lastDocument) throw new Error('Faltan documentos');
    await seedProgress(page, ids.filter((id) => id !== lastDocument.id));
    await gotoInduction(page, `#${step1.anchor}`);
    const scope = await openTask(page, lastDocument, testInfo);
    await confirmButton(scope, lastDocument).click();
    await expect(page.getByText(formatTemplate(labels.toast.stepDone, { order: step1.order }), { exact: true })).toBeVisible();
    // Un toast por acción: el del paso sustituye al de la actividad.
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(1);
    await expect(dockCta(page)).toHaveText(formatTemplate(labels.dock.nextStep, { order: step2.order, title: step2.shortTitle }));
    await expect(dockCta(page)).toBeFocused();
  });

  test('reiniciar devuelve el progreso a 0 tras confirmar', async ({ page }) => {
    await seedProgress(page, [firstDocument.id]);
    await gotoInduction(page, `#${step1.anchor}`);
    await expectProgress(page, 1);
    page.once('dialog', (dialog) => {
      expect(dialog.type()).toBe('confirm');
      expect(dialog.message()).toBe(labels.resetConfirm);
      void dialog.accept();
    });
    await page.getByRole('button', { name: labels.reset, exact: true }).click();
    await expectProgress(page, 0);
    await expect(page.getByText(labels.toast.reset, { exact: true })).toBeVisible();
  });

  test('el encabezado da acceso a Reportes y a la biblioteca', async ({ page }) => {
    await gotoInduction(page);
    const nav = page.getByRole('navigation', { name: labels.headerLinksLabel });
    for (const link of quickLinks) {
      await expect(nav.getByRole('link', { name: link.title })).toHaveAttribute('href', link.href);
    }
    for (const step of steps) await expect(railStep(page, step)).toBeVisible();
  });
});
