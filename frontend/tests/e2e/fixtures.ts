import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import type { CanalPublico, ProgramaTrabajador } from '@volador/shared';
import { API_REPORTES, API_SST } from '@volador/shared/reglas';
import type { SafetyConceptsSection, TrainingLibrary, TrainingResource, UnsafeReportChannel } from '@modules/sst/domain/types';
import { capacitacionContent } from '@modules/sst/data/capacitacion.data';
import { induccionContent } from '@modules/sst/data/induccion.data';
import { unsafeReportChannel } from '@modules/sst/data/reports.data';
import { safetyConcepts } from '@modules/sst/data/concepts.data';
import { sstQuickLinks } from '@modules/sst/data/navigation.data';
import { sstTrainingLibrary } from '@modules/sst/data/trainings.data';
import { isProgramaTrabajador } from '@modules/sst/lib/capacitacion';

/** Todo lo que verifican las pruebas sale de los datos: nada de textos ni ids a mano. */
export const induccion = induccionContent;
export const labels = induccionContent.labels;
export const textos = induccionContent.programa;
export const capacitacion = capacitacionContent;
export const channel: UnsafeReportChannel = unsafeReportChannel;
export const library: TrainingLibrary = sstTrainingLibrary;
export const quickLinks = sstQuickLinks;
export const concepts: SafetyConceptsSection = safetyConcepts;
export const trainingResources: readonly TrainingResource[] = library.categories.flatMap((c) => c.resources);

/** Páginas estáticas del portal (no necesitan la API). El recorrido `/sst` se prueba en `programa.spec.ts`. */
export const ROUTES = [
  { path: '/', slug: 'hub' },
  { path: channel.pageHref, slug: 'sst-reportes' },
  { path: library.pageHref, slug: 'sst-capacitaciones' },
] as const;

export function first<T>(items: readonly T[], what: string): T {
  const item = items[0];
  if (item === undefined) throw new Error(`Los datos no contienen ${what}`);
  return item;
}

const EXTERNAL_SERVICES = /^https:\/\/(drive\.google\.com|docs\.google\.com|forms\.gle|www\.canva\.com|view\.officeapps\.live\.com)\//;

/** Bloquea servicios externos (Drive/Forms/Canva/visor de Office) para que las pruebas sean deterministas y offline. */
export async function stubExternalServices(page: Page): Promise<void> {
  await page
    .context()
    .route(EXTERNAL_SERVICES, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>stub</title>' }),
    );
}

export const CANAL_INTERNO: CanalPublico = { canal: 'interno', url: null, codigoEmpresa: 'VOLADOR' };

/** QR de mentira (SVG válido y liviano) para probar la tarjeta sin la API. */
const QR_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" width="512" height="512"><path d="M1 1h3v3H1z"/></svg>';

/** Canal de reportes y su QR simulados: `/sst/reportes` es estática y se prueba también con `astro preview` (sin API). */
export async function simularCanalReportes(page: Page, canal: CanalPublico = CANAL_INTERNO): Promise<void> {
  await page.route(`**${API_REPORTES.canal}*`, (route) => route.fulfill({ json: canal }));
  await page.route(`**${API_REPORTES.qr}*`, (route) => route.fulfill({ contentType: 'image/svg+xml', body: QR_SVG }));
}

const BLOCKING = new Set(['serious', 'critical']);

/** WCAG 2.2 AA (2.2 agrega el tamaño mínimo de los objetivos táctiles). */
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const objetivos = (nodes: readonly { readonly target: readonly unknown[] }[]) => nodes.map((n) => n.target.join(' '));

/**
 * Violaciones de accesibilidad serious/critical (WCAG 2.2 A/AA) de la página tal como está. Lo que axe no puede decidir
 * solo (`incomplete`, p. ej. el contraste sobre una imagen) queda como anotación en el reporte, sin fallar la prueba.
 */
export async function blockingViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  for (const r of results.incomplete) {
    test.info().annotations.push({ type: 'axe: revisar a mano', description: `${r.id}: ${objetivos(r.nodes).join(' | ')}` });
  }
  return results.violations
    .filter((v) => v.impact != null && BLOCKING.has(v.impact))
    .map((v) => ({ id: v.id, impact: v.impact, help: v.help, targets: objetivos(v.nodes) }));
}

/** Proyecto desktop (≥1024px): panel lateral + detalle. Mobile: barra de progreso + drawer. */
export function isDesktop(testInfo: TestInfo): boolean {
  return testInfo.project.name === 'desktop';
}

// ── Recorrido /sst (necesita la API y la BD de dev) ────────────────────────────────────────────────────────────

/** Datos de ingreso del trabajador: cédula + fecha de expedición (`aaaa-mm-dd`) + código de empresa. */
export interface DatosIngreso {
  readonly cedula: string;
  readonly fecha: string;
  readonly empresa: string;
}

/**
 * `E2E_TRABAJADOR=cedula,aaaa-mm-dd,EMPRESA` cambia el trabajador de las specs que solo inician sesión
 * (`acceso-admin`, `document-access`): en QA no existen los del seed de dev, p. ej.
 * `E2E_TRABAJADOR=<cédula>,<aaaa-mm-dd>,VOLADOR` (una persona registrada para pruebas). `programa` y `pwa` reinician la BD
 * de dev con `scripts/e2e-db.mjs`: solo corren contra `pnpm dev`.
 */
function trabajadorDelEntorno(): DatosIngreso | null {
  const [cedula, fecha, empresa] = (process.env['E2E_TRABAJADOR'] ?? '').split(',').map((v) => v.trim());
  return cedula && fecha && empresa ? { cedula, fecha, empresa } : null;
}

/** Trabajadores de `supabase/seed.sql` (empresa VOLADOR), con sus fechas de expedición ficticias. */
export const TRABAJADOR: DatosIngreso = trabajadorDelEntorno() ?? { cedula: '123456789', fecha: '2010-03-15', empresa: 'VOLADOR' };
export const TRABAJADOR_MOVIL = { cedula: '1020300777', fecha: '2015-07-22', empresa: 'VOLADOR' } as const satisfies DatosIngreso;

/** Contratista de `supabase/seed.sql` (empresa VOLADOR, dev). */
export const CONTRATISTA = { cedula: '7012345678', fecha: '2011-04-18', empresa: 'VOLADOR' } as const satisfies DatosIngreso;

/**
 * El recorrido `/sst` lee la API (Service Binding → `volador-api` → Supabase). Con `astro preview` no hay binding:
 * esas pruebas se omiten. Se corren contra `pnpm dev`: `PLAYWRIGHT_BASE_URL=http://localhost:4321 pnpm test:e2e:docker programa`.
 */
export async function skipSinApi(page: Page): Promise<void> {
  const res = await page.request.get(API_SST.cuenta).catch(() => null);
  test.skip(res === null || res.status() !== 200, 'Sin API: correr contra `pnpm dev` (PLAYWRIGHT_BASE_URL)');
  await ocultarBarraDev(page);
}

/** `pnpm dev` inyecta la barra de herramientas de Astro, que tapa la barra de acción inferior y el pie. */
export async function ocultarBarraDev(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'astro-dev-toolbar{display:none!important}';
      document.head.append(style);
    });
  });
}

/** Elige `aaaa-mm-dd` en las tres listas (día / mes / año) del grupo `legend`. */
export async function elegirFecha(page: Page, legend: string, fecha: string): Promise<void> {
  const [anio = '', mes = '', dia = ''] = fecha.split('-');
  const grupo = page.getByRole('group', { name: legend });
  await grupo.getByLabel('Día').selectOption(String(Number(dia)));
  await grupo.getByLabel('Mes').selectOption(String(Number(mes)));
  await grupo.getByLabel('Año').selectOption(anio);
}

/** Llena el formulario de ingreso (ya en `/sst/ingresar`, isla hidratada) y lo envía, sin esperar el resultado. */
export async function llenarIngreso(page: Page, datos: DatosIngreso): Promise<void> {
  await expect(page.locator('astro-island:has(form)')).not.toHaveAttribute('ssr', { timeout: 30_000 });
  await page.getByLabel(capacitacion.login.cedulaLabel).fill(datos.cedula);
  await elegirFecha(page, capacitacion.login.fechaLabel, datos.fecha);
  const codigo = page.getByLabel(capacitacion.login.codigoLabel);
  if ((await codigo.inputValue()) !== datos.empresa) await codigo.fill(datos.empresa);
  await page.getByRole('button', { name: capacitacion.login.submit }).click();
}

/** Llena y envía el formulario de ingreso y espera el recorrido. */
export async function enviarIngreso(page: Page, datos: DatosIngreso = TRABAJADOR): Promise<void> {
  await llenarIngreso(page, datos);
  await expect(page).toHaveURL(/\/sst\/(actividad\/|certificado)/, { timeout: 30_000 });
  await esperarPrograma(page);
}

/** Ingresa con cédula + fecha de expedición + código (formulario real) y espera el recorrido. */
export async function ingresar(page: Page, path = '/sst', datos: DatosIngreso = TRABAJADOR): Promise<void> {
  await page.goto(path);
  await expect(page).toHaveURL(/\/sst\/ingresar/);
  await enviarIngreso(page, datos);
}

/**
 * La isla de React que contiene `dentro` ya hidrató (Astro quita `ssr`). Contra un sitio desplegado tarda ~1 s: un
 * clic antes de eso no hace nada.
 */
export async function esperarHidratacion(page: Page, dentro: Locator): Promise<void> {
  await expect(page.locator('astro-island').filter({ has: dentro }).last()).not.toHaveAttribute('ssr', { timeout: 30_000 });
}

/** La isla del recorrido hidrató (el panel lateral pinta el estado del servidor). */
export async function esperarPrograma(page: Page): Promise<void> {
  await expect(page.locator('astro-island:has([data-programa])')).not.toHaveAttribute('ssr', { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
}

/** Programa del trabajador con sesión (misma cookie que la página). */
export async function leerPrograma(page: Page): Promise<ProgramaTrabajador> {
  const res = await page.request.get(API_SST.programa);
  expect(res.status()).toBe(200);
  const body: unknown = await res.json();
  if (!isProgramaTrabajador(body)) throw new Error('Respuesta de /api/sst/programa con forma inesperada');
  return body;
}

/** Barra de progreso global (en escritorio la del panel lateral; en móvil la barra fija). */
export function progressBar(page: Page): Locator {
  return page.locator('[role="progressbar"]:visible').first();
}

/** Barra Anterior / Siguiente del detalle. */
export function activityNav(page: Page): Locator {
  return page.getByRole('navigation', { name: labels.navigation.regionLabel });
}
