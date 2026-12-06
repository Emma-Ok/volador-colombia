import { execFileSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Actividad, ProgramaTrabajador } from '@volador/shared';
import { API_SST } from '@volador/shared/reglas';
import { site } from '@core/config/site';
import { actividadHref, certificadoHref } from '@modules/sst/lib/capacitacion';
import {
  TRABAJADOR,
  TRABAJADOR_MOVIL,
  activityNav,
  blockingViolations,
  capacitacion,
  enviarIngreso,
  esperarPrograma,
  ingresar,
  isDesktop,
  labels,
  llenarIngreso,
  leerPrograma,
  skipSinApi,
  stubExternalServices,
  textos,
} from './fixtures';

/**
 * Recorrido unificado `/sst` de punta a punta contra la API real (`pnpm dev` + BD de dev):
 *
 *   PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker programa
 *
 * Escritorio recorre el programa completo con el trabajador 123456789; móvil, el drawer y la barra de progreso con
 * 1020300777 (cada proyecto su trabajador: corren en paralelo). La BD se toca solo con `scripts/e2e-db.mjs`
 * (reinicio del trabajador y videos marcados completos para no esperar su duración).
 */

// Sin movimiento: capturas estables y axe mide el contraste del estado final.
test.use({ reducedMotion: 'reduce' });

const RAIZ = join(process.cwd(), '..');
const CAPTURAS = join(RAIZ, 'tmp', 'programa');

function db(...args: string[]): string {
  return execFileSync('node', [join(RAIZ, 'scripts', 'e2e-db.mjs'), ...args], { encoding: 'utf8' });
}

async function captura(page: Page, nombre: string, fullPage = false): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  await page.screenshot({ path: join(CAPTURAS, `${nombre}.png`), fullPage, animations: 'disabled' });
}

const enOrden = (pt: ProgramaTrabajador): Actividad[] => pt.programa.secciones.flatMap((s) => s.actividades);
const deTipo = <T extends Actividad['tipo']>(pt: ProgramaTrabajador, tipo: T) =>
  enOrden(pt).filter((a): a is Extract<Actividad, { tipo: T }> => a.tipo === tipo);

/** "N/total" que muestra el panel (en escritorio, el encabezado del aside; en móvil, la barra fija). */
async function expectContador(page: Page, completadas: number, total: number): Promise<void> {
  await expect(page.locator('[data-programa]')).toHaveAttribute('data-completadas', String(completadas));
  await expect(page.locator('[data-programa]')).toHaveAttribute('data-total', String(total));
}

test.describe('Redirecciones de la capacitación anterior (301)', () => {
  test.beforeEach(async ({ page }) => skipSinApi(page));

  test('las rutas /sst/capacitacion/* llevan al recorrido /sst conservando la query', async ({ request }) => {
    const casos = [
      ['/sst/capacitacion/ingresar?empresa=VOLADOR', '/sst/ingresar?empresa=VOLADOR'],
      ['/sst/capacitacion', '/sst'],
      ['/sst/capacitacion/33333333-3333-4333-8333-000000000001', '/sst'],
      ['/sst/capacitacion/33333333-3333-4333-8333-000000000001/evaluacion', '/sst'],
      ['/sst/capacitacion/33333333-3333-4333-8333-000000000001/certificado', '/sst/certificado'],
    ] as const;
    for (const [desde, hacia] of casos) {
      const res = await request.get(desde, { maxRedirects: 0 });
      expect(res.status(), desde).toBe(301);
      const destino = new URL(res.headers()['location'] ?? '', 'http://x');
      expect(`${destino.pathname}${destino.search}`, desde).toBe(hacia);
    }
  });

  test('sin sesión, /sst pide ingresar (con la empresa del QR) y vuelve al recorrido', async ({ page }) => {
    await page.goto('/sst?empresa=VOLADOR');
    await expect(page).toHaveURL(/\/sst\/ingresar\?/);
    const url = new URL(page.url());
    expect(url.searchParams.get('empresa')).toBe('VOLADOR');
    expect(url.searchParams.get('next')).toBe('/sst');
  });
});

test.describe('Recorrido completo (escritorio)', () => {
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(!isDesktop(testInfo), 'El recorrido completo corre en escritorio; móvil prueba el drawer');
    await skipSinApi(page);
    await stubExternalServices(page);
  });

  test('de 0/12 al certificado: formatos, videos, evaluación, peligros y asistencias', async ({ page }) => {
    test.slow();
    db('reiniciar', TRABAJADOR.cedula, TRABAJADOR.fecha);

    // 1. Inicio → "Abrir módulo" → ingresar → primera actividad.
    await page.goto('/');
    await page.getByRole('link', { name: site.home.openModuleLabel }).first().click();
    await expect(page).toHaveURL(/\/sst\/ingresar/);
    await enviarIngreso(page);
    await expect(page).toHaveURL(/\/sst\/actividad\//);

    let pt = await leerPrograma(page);
    const total = pt.progreso.total;
    expect(total).toBe(12);
    await expectContador(page, 0, total);
    await expect(page.locator('[data-account-menu]')).toContainText(/Hola, /);

    // Bloqueos: la evaluación muestra el candado y el motivo.
    const evaluacion = deTipo(pt, 'evaluacion')[0];
    if (!evaluacion) throw new Error('El programa no tiene evaluación');
    const filaEvaluacion = page.locator(`#actividad-${evaluacion.id}`);
    await expect(filaEvaluacion).toHaveAttribute('aria-disabled', 'true');
    await captura(page, 'escritorio-1-inicio');

    // 2. Formatos: "Marcar como firmado" se guarda en el servidor.
    const formatos = deTipo(pt, 'formato');
    for (const [i, formato] of formatos.entries()) {
      // El peso declarado en la BD es el del archivo publicado.
      expect(statSync(join(process.cwd(), 'public', formato.config.archivoUrl)).size, formato.codigo ?? '').toBe(formato.config.peso);
      await page.goto(actividadHref(formato.id));
      await esperarPrograma(page);
      await page.getByRole('button', { name: labels.confirm.document, exact: true }).locator('visible=true').click();
      await expectContador(page, i + 1, total);
    }
    await expect(page.locator(`#actividad-${formatos[0]?.id ?? ''}`)).toHaveAttribute('data-state', 'done');
    await captura(page, 'escritorio-2-formatos');

    // 3. Videos (acelerados por SQL): al recargar, cada video y la asistencia de su origen se marcan solos.
    db('videos', TRABAJADOR.cedula);
    const video = deTipo(pt, 'video')[0];
    if (!video) throw new Error('El programa no tiene videos');
    await page.goto(actividadHref(video.id));
    await esperarPrograma(page);
    pt = await leerPrograma(page);
    const videos = deTipo(pt, 'video').length;
    const asistenciasDeVideo = deTipo(pt, 'asistencia').filter((a) =>
      deTipo(pt, 'video').some((v) => v.id === a.config.actividadOrigenId),
    ).length;
    await expectContador(page, formatos.length + videos + asistenciasDeVideo, total);
    await expect(page.getByText(capacitacion.player.completedHint, { exact: true }).first()).toBeVisible();
    await captura(page, 'escritorio-3-video');

    // 4. Evaluación (respuestas correctas desde la BD de dev).
    const correctas = JSON.parse(db('respuestas')) as Record<string, string>;
    await page.goto(actividadHref(evaluacion.id));
    await esperarPrograma(page);
    await page.locator('fieldset h2').first().waitFor({ timeout: 30_000 });
    for (let i = 0; i < 50; i++) {
      const enunciado = (await page.locator('fieldset h2').first().innerText()).trim();
      const texto = correctas[enunciado];
      if (!texto) throw new Error(`Pregunta sin respuesta conocida: ${enunciado}`);
      await page.locator('fieldset label').filter({ hasText: texto }).first().click();
      const revisar = page.getByRole('button', { name: capacitacion.evaluacion.review });
      if (await revisar.isVisible()) {
        await revisar.click();
        break;
      }
      await page.getByRole('button', { name: capacitacion.evaluacion.next, exact: true }).click();
    }
    await page.getByRole('button', { name: capacitacion.evaluacion.submit }).click();
    await page.getByRole('button', { name: capacitacion.evaluacion.confirmSubmit }).click();
    await expect(page.getByRole('heading', { name: capacitacion.evaluacion.passedTitle })).toBeVisible({ timeout: 20_000 });
    pt = await leerPrograma(page);
    const tras = pt.progreso.completadas;
    await expectContador(page, tras, total);
    // "Continuar" lleva a la identificación de peligros (ya desbloqueada).
    const peligros = deTipo(pt, 'peligros')[0];
    if (!peligros) throw new Error('El programa no tiene identificación de peligros');
    await expect(page.locator(`#actividad-${peligros.id}`)).not.toHaveAttribute('aria-disabled', 'true');
    await captura(page, 'escritorio-4-evaluacion');

    // 5. Identificación de peligros.
    await page.locator('[data-continue]').first().click();
    await expect(page).toHaveURL(new RegExp(actividadHref(peligros.id)));
    await esperarPrograma(page);
    const p = capacitacion.peligros;
    await page.getByLabel(p.areaLabel).fill('Frente 2, bodega de material');
    await page.getByLabel(p.actividadLabel).fill('Descargue y almacenamiento de cemento');
    await page.getByRole('button', { name: p.next, exact: true }).click();
    await page.locator('fieldset label').first().click();
    await page.getByRole('button', { name: p.next, exact: true }).click();
    await page.getByText(p.niveles.medio, { exact: true }).first().click();
    await page.getByRole('button', { name: p.next, exact: true }).click();
    await page.getByRole('button', { name: p.submit }).click();
    await page.getByRole('button', { name: p.confirmSubmit }).click();
    await expect(page.getByText(p.doneTitle, { exact: true }).first()).toBeVisible({ timeout: 20_000 });

    // 6. Todas las asistencias marcadas: 12/12 y el certificado disponible.
    await expectContador(page, total, total);
    await expect(page.getByText(textos.toastComplete).first()).toBeVisible();
    pt = await leerPrograma(page);
    expect(pt.progreso.certificado.disponible).toBe(true);
    for (const a of deTipo(pt, 'asistencia')) {
      expect(pt.estados.find((e) => e.actividadId === a.id)?.estado, a.titulo).toBe('completada');
    }
    await captura(page, 'escritorio-5-completo');

    // 7. Certificado: vista previa, descarga y verificación.
    await page.getByRole('link', { name: textos.viewCertificate }).first().click();
    await expect(page).toHaveURL(new RegExp(`${certificadoHref()}$`));
    await esperarPrograma(page);
    const codigoCert = (await page.locator('[data-certificado-codigo]').innerText()).trim();
    expect(codigoCert).toMatch(/^VC-\d{4}-[A-HJ-NP-Z2-9]{8}$/);
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: capacitacion.certificado.download }).click(),
    ]);
    expect(await download.failure()).toBeNull();
    const pdf = await page.request.get(API_SST.certificadoPdf(codigoCert));
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 4).toString('latin1')).toBe('%PDF');
    await captura(page, 'escritorio-6-certificado');
    expect(await blockingViolations(page)).toEqual([]);

    // Anterior / Siguiente en una actividad intermedia.
    const segunda = enOrden(pt)[1];
    if (segunda) {
      await page.goto(actividadHref(segunda.id));
      await esperarPrograma(page);
      await expect(activityNav(page)).toBeVisible();
      expect(await blockingViolations(page)).toEqual([]);
    }

    // Verificación pública.
    await page.goto(`/verificar/${codigoCert}`);
    await expect(page.getByText(codigoCert).first()).toBeVisible();
  });
});

test.describe('Recorrido en el celular', () => {
  // Todas usan al trabajador móvil y lo reinician (borra sus sesiones): una a la vez.
  test.describe.configure({ mode: 'serial' });

  test.beforeEach(async ({ page }, testInfo) => {
    test.skip(isDesktop(testInfo), 'Drawer y barra fija: proyecto mobile');
    await skipSinApi(page);
    await stubExternalServices(page);
  });

  test('fecha incorrecta y cédula inexistente dan el MISMO mensaje; con la fecha correcta entra', async ({ page }) => {
    db('reiniciar', TRABAJADOR_MOVIL.cedula, TRABAJADOR_MOVIL.fecha);
    const mensaje = 'Los datos no coinciden. Revisa tu cédula y la fecha de expedición.';
    await page.goto('/sst/ingresar?empresa=VOLADOR');
    await expect(page.getByText(capacitacion.login.fechaHint)).toBeVisible();

    await llenarIngreso(page, { ...TRABAJADOR_MOVIL, fecha: '2015-07-23' });
    await expect(page.getByRole('alert')).toHaveText(mensaje);
    await expect(page).toHaveURL(/\/sst\/ingresar/);

    await llenarIngreso(page, { ...TRABAJADOR_MOVIL, cedula: '999000111' });
    await expect(page.getByRole('alert')).toHaveText(mensaje);

    await llenarIngreso(page, TRABAJADOR_MOVIL);
    await expect(page).toHaveURL(/\/sst\/(actividad\/|certificado)/, { timeout: 30_000 });
    // Deja la cédula sin fallos registrados para las demás pruebas.
    db('reiniciar', TRABAJADOR_MOVIL.cedula, TRABAJADOR_MOVIL.fecha);
  });

  test('barra de progreso siempre visible, panel lateral en drawer y "Continuar" en la barra inferior', async ({ page }) => {
    db('reiniciar', TRABAJADOR_MOVIL.cedula, TRABAJADOR_MOVIL.fecha);
    await ingresar(page, '/sst', TRABAJADOR_MOVIL);
    const pt = await leerPrograma(page);
    await expectContador(page, 0, pt.progreso.total);

    const barra = page.locator('[data-mobile-progress]');
    await expect(barra).toBeVisible();
    await captura(page, 'movil-1-actividad');

    // Firmar el primer formato desde el celular.
    await page.getByRole('button', { name: labels.confirm.document, exact: true }).locator('visible=true').click();
    await expectContador(page, 1, pt.progreso.total);

    // La barra sigue a la vista al bajar.
    await page.mouse.wheel(0, 1500);
    await expect(barra).toBeInViewport();

    // Drawer con las secciones y el certificado bloqueado.
    await page.getByRole('button', { name: textos.openSidebar }).click();
    const drawer = page.getByRole('dialog', { name: textos.sidebarTitle });
    await expect(drawer).toBeVisible();
    await expect(drawer.getByRole('navigation', { name: textos.sectionsLabel })).toBeVisible();
    await captura(page, 'movil-2-drawer');
    expect(await blockingViolations(page)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();

    // "Continuar" lleva a la siguiente actividad.
    await page.locator('[data-continue], #induccion-siguiente-accion').locator('visible=true').first().click();
    await expect(page).toHaveURL(/\/sst\/actividad\//);
    await esperarPrograma(page);
    await captura(page, 'movil-3-siguiente');
    // Al final del contenido, Anterior / Siguiente quedan por encima de la barra fija.
    await page.mouse.wheel(0, 4000);
    await expect(activityNav(page)).toBeInViewport({ ratio: 1 });
    await captura(page, 'movil-4-final');

    // Una actividad bloqueada (título largo en el botón) no desborda la pantalla.
    const evaluacion = deTipo(pt, 'evaluacion')[0];
    if (!evaluacion) throw new Error('El programa no tiene evaluación');
    await page.goto(actividadHref(evaluacion.id));
    await esperarPrograma(page);
    await expect(page.locator('[data-estado-card="locked"]')).toBeVisible();
    const { scrollWidth, clientWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    const boton = await page.locator('[data-estado-card="locked"] a').boundingBox();
    expect(boton && boton.x + boton.width <= clientWidth).toBe(true);
    await captura(page, 'movil-5-bloqueada');

    db('reiniciar', TRABAJADOR_MOVIL.cedula, TRABAJADOR_MOVIL.fecha);
  });
});
