#!/usr/bin/env node
// Capturas de pantalla de las guías de docs/ (docs/img/*.png), recorriendo la app real contra `pnpm dev`.
//
//   pnpm docs:capturas            # con el dev server arriba en http://localhost:4321 (contenedor volador-dev)
//   pnpm docs:capturas --limpiar  # solo deja la BD de dev limpia (sin capturas)
//
// Qué hace:
//   1. Se relanza dentro del contenedor oficial de Playwright (`docker run --rm --network host`), igual que
//      `pnpm test:e2e:docker`: en este WSL Chromium no arranca en el equipo. Instala poppler (pdftoppm) dentro del
//      contenedor efímero para convertir el PDF del certificado a PNG.
//   2. Limpia los datos de prueba, crea un admin DEMO (correo ficticio, sin enviar correos: el código se genera con
//      la API admin de Supabase Auth) y recorre: el trabajador en móvil (390 px) de 0/12 al certificado por el
//      recorrido /sst (formatos, video real, evaluación, peligros, asistencias), una vista de escritorio del recorrido
//      y el panel admin en escritorio (1440 px). Los otros dos videos del programa se marcan por SQL.
//   3. Al terminar deja la BD de dev limpia: trabajadores de prueba (123456789 y 1020300777) en cero, trabajadores
//      demo borrados (cédulas 11002003xx) y admin demo eliminado.
//
// Lee SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY de backend/.dev.vars (solo dev; jamás se imprimen).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const DENTRO = args.includes('--dentro');
const SOLO_LIMPIAR = args.includes('--limpiar');

// ── Relanzar en el contenedor de Playwright ────────────────────────────────────────────────────────────────────
if (!DENTRO && !SOLO_LIMPIAR) {
  const { devDependencies } = JSON.parse(readFileSync(join(raiz, 'frontend', 'package.json'), 'utf8'));
  const version = String(devDependencies['@playwright/test']).replace(/^[^\d]*/, '');
  const uid = typeof process.getuid === 'function' ? `${process.getuid()}:${process.getgid?.() ?? 0}` : '0:0';
  const inner = [
    'apt-get update -qq >/dev/null',
    'DEBIAN_FRONTEND=noninteractive apt-get install -y -qq poppler-utils >/dev/null',
    'node scripts/capturas-docs.mjs --dentro',
  ].join(' && ');
  // Corre como root (apt), y al final devuelve los archivos generados al usuario del equipo.
  const cmd = `${inner}; s=$?; chown -R ${uid} docs/img tmp/docs 2>/dev/null; exit $s`;
  const r = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--init',
      '--ipc=host',
      '--network',
      'host',
      '-e',
      'HOME=/tmp',
      '-v',
      `${raiz}:/work`,
      '-w',
      '/work',
      `mcr.microsoft.com/playwright:v${version}-noble`,
      'sh',
      '-c',
      cmd,
    ],
    { stdio: 'inherit' },
  );
  process.exit(r.status ?? 1);
}

// ── Configuración ──────────────────────────────────────────────────────────────────────────────────────────────
const BASE = process.env.DOCS_BASE_URL ?? 'http://localhost:4321';
const IMG = join(raiz, 'docs', 'img');
const TMP = join(raiz, 'tmp', 'docs');
const EMPRESA = 'VOLADOR';
const CEDULAS_PRUEBA = ['123456789', '1020300777'];
// Fecha de expedición (segundo factor del ingreso) de cada cédula que entra por la API o el formulario.
const FECHAS = {
  123456789: '2010-03-15',
  1020300777: '2015-07-22',
  1100200301: '2009-02-14',
  1100200302: '2001-08-23',
};
const PREFIJO_DEMO = '11002003'; // trabajadores demo creados por este script (se borran al final)
const RESTOS_F3 = ['9001001', '9001002']; // trabajadores de las pruebas manuales de la F3 (se borran)
const ADMIN_DEMO = { email: 'responsable.sst@volador-demo.co', nombre: 'Carolina Muñoz Peña' };
const EMAIL_NO_ADMIN = 'sst@empresa-ejemplo.co'; // para la captura del login: no es admin, no se envía correo

function leerDevVars() {
  const vars = {};
  const texto = readFileSync(join(raiz, 'backend', '.dev.vars'), 'utf8');
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(linea);
    if (m) vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return vars;
}
const vars = { ...leerDevVars(), ...process.env };
const SB = String(vars.SUPABASE_URL ?? '').replace(/\/+$/, '');
const KEY = vars.SUPABASE_SERVICE_ROLE_KEY;
if (!SB || !KEY) throw new Error('Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY en backend/.dev.vars');
const H = { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json' };

async function sb(ruta, { method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${SB}${ruta}`, {
    method,
    headers: { ...H, ...(prefer ? { prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`${method} ${ruta.split('?')[0]} → ${res.status} ${texto.slice(0, 200)}`);
  return texto ? JSON.parse(texto) : null;
}
const rest = (ruta, opts) => sb(`/rest/v1/${ruta}`, opts);
const enLista = (ids) => `in.(${ids.map((i) => `"${i}"`).join(',')})`;

// ── Datos de la BD ─────────────────────────────────────────────────────────────────────────────────────────────
const [empresa] = await rest(`empresas?select=id&codigo_acceso=eq.${EMPRESA}`);
if (!empresa) throw new Error(`No existe la empresa ${EMPRESA}`);
const [programa] = await rest(`programas?select=id&empresa_id=eq.${empresa.id}&activo=eq.true&order=created_at&limit=1`);
if (!programa) throw new Error('La empresa no tiene un programa activo (migración 0005)');
const actividades = await rest(
  `actividades?select=id,tipo,titulo,curso_id,config,secciones!inner(programa_id,orden),orden&secciones.programa_id=eq.${programa.id}`,
);
actividades.sort((a, b) => a.secciones.orden - b.secciones.orden || a.orden - b.orden);
const actividadDe = (tipo) => actividades.find((a) => a.tipo === tipo);
const ACT = {
  formatos: actividades.filter((a) => a.tipo === 'formato'),
  videos: actividades.filter((a) => a.tipo === 'video'),
  evaluacion: actividadDe('evaluacion'),
  peligros: actividadDe('peligros'),
  asistencia: actividadDe('asistencia'),
};
// Curso principal: el de la evaluación del programa (video de inducción, preguntas, peligros).
const [curso] = await rest(`cursos?select=id,duracion_seg&id=eq.${ACT.evaluacion.curso_id}`);
const cursosVideo = await rest(`cursos?select=id,duracion_seg&id=${enLista(ACT.videos.map((v) => v.curso_id))}`);
const actividadHref = (a) => `/sst/actividad/${a.id}`;

async function trabajadoresDonde(filtro) {
  return rest(`trabajadores?select=id,cedula&empresa_id=eq.${empresa.id}&${filtro}`);
}

/** Borra el avance (video, intentos, peligros, certificados con su PDF, sesiones) de esos trabajadores. */
async function reiniciar(ids) {
  if (ids.length === 0) return;
  const lista = enLista(ids);
  const certs = await rest(`certificados?select=id,pdf_path&trabajador_id=${lista}`);
  const rutas = certs.map((c) => c.pdf_path).filter(Boolean);
  if (rutas.length) await sb('/storage/v1/object/certificados', { method: 'DELETE', body: { prefixes: rutas } });
  if (certs.length) await rest(`certificados?trabajador_id=${lista}`, { method: 'DELETE' });
  const intentos = await rest(`intentos?select=id&trabajador_id=${lista}`);
  if (intentos.length) {
    await rest(`respuestas?intento_id=${enLista(intentos.map((i) => i.id))}`, { method: 'DELETE' });
    await rest(`intentos?trabajador_id=${lista}`, { method: 'DELETE' });
  }
  await rest(`identificaciones_peligros?trabajador_id=${lista}`, { method: 'DELETE' }); // ítems en cascada
  await rest(`progreso_video?trabajador_id=${lista}`, { method: 'DELETE' });
  await rest(`progreso_actividad?trabajador_id=${lista}`, { method: 'DELETE' });
  await rest(`sesiones?trabajador_id=${lista}`, { method: 'DELETE' });
}

async function borrarAdminDemo() {
  const admins = await rest(`admins?select=id&email=eq.${encodeURIComponent(ADMIN_DEMO.email)}`);
  for (const a of admins) {
    await rest(`audit_log?admin_id=eq.${a.id}`, { method: 'DELETE' });
    await rest(`admins?id=eq.${a.id}`, { method: 'DELETE' }); // sesiones en cascada
  }
  for (const email of [ADMIN_DEMO.email, EMAIL_NO_ADMIN]) {
    await rest(`admin_otp_eventos?email=eq.${encodeURIComponent(email)}`, { method: 'DELETE' });
  }
  const usuarios = await sb('/auth/v1/admin/users?per_page=1000');
  for (const u of usuarios.users ?? []) {
    if (u.email === ADMIN_DEMO.email) await sb(`/auth/v1/admin/users/${u.id}`, { method: 'DELETE' });
  }
}

async function limpiar() {
  const prueba = await trabajadoresDonde(`cedula=${enLista(CEDULAS_PRUEBA)}`);
  const demo = [...(await trabajadoresDonde(`cedula=like.${PREFIJO_DEMO}*`)), ...(await trabajadoresDonde(`cedula=${enLista(RESTOS_F3)}`))];
  await reiniciar([...prueba, ...demo].map((t) => t.id));
  if (demo.length) await rest(`trabajadores?id=${enLista(demo.map((t) => t.id))}`, { method: 'DELETE' });
  await borrarAdminDemo();
  console.log(`✓ BD limpia: ${prueba.length} trabajadores de prueba en cero, ${demo.length} demo borrados, admin demo eliminado.`);
}

if (SOLO_LIMPIAR) {
  await limpiar();
  process.exit(0);
}

// ── Utilidades del recorrido ───────────────────────────────────────────────────────────────────────────────────
const require = createRequire(join(raiz, 'frontend', 'package.json'));
const { chromium, request: pwRequest } = require('@playwright/test');
mkdirSync(IMG, { recursive: true });
mkdirSync(TMP, { recursive: true });

const respuestasCorrectas = new Map(); // enunciado → { correcta, incorrecta }
for (const o of await rest(`opciones?select=texto,es_correcta,preguntas!inner(enunciado,curso_id)&preguntas.curso_id=eq.${curso.id}`)) {
  const e = respuestasCorrectas.get(o.preguntas.enunciado) ?? {};
  if (o.es_correcta) e.correcta = o.texto;
  else e.incorrecta ??= o.texto;
  respuestasCorrectas.set(o.preguntas.enunciado, e);
}

async function marcarVideoCompleto(trabajadorId, porcentaje = 100, c = curso) {
  const segundos = Math.round((c.duracion_seg * porcentaje) / 100);
  await rest('progreso_video?on_conflict=trabajador_id,curso_id,ciclo', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: {
      trabajador_id: trabajadorId,
      curso_id: c.id,
      segundos_vistos: segundos,
      max_posicion: segundos,
      porcentaje,
      completado_at: porcentaje >= 95 ? new Date().toISOString() : null,
      updated_at: new Date().toISOString(),
    },
  });
}

/** Marca completos los videos del programa (todos o los indicados). */
async function marcarVideos(trabajadorId, cursos = cursosVideo) {
  for (const c of cursos) await marcarVideoCompleto(trabajadorId, 100, c);
}

/** Completa el programa por la API (sin capturas): sirve para que el panel tenga datos variados. */
async function completarPorApi(cedula, { errores = 0, area, actividad, peligros }) {
  const [t] = await trabajadoresDonde(`cedula=eq.${cedula}`);
  await marcarVideos(t.id);
  const api = await pwRequest.newContext({ baseURL: BASE });
  const ok = async (r) => {
    if (!r.ok()) throw new Error(`${r.url()} → ${r.status()} ${await r.text()}`);
    return r.json().catch(() => null);
  };
  await ok(await api.post('/api/sst/login', { data: { cedula, fechaExpedicion: FECHAS[cedula], codigoEmpresa: EMPRESA } }));
  for (const f of ACT.formatos) await ok(await api.post(`/api/sst/actividades/${f.id}/completar`, { data: {} }));
  const intento = await ok(await api.post(`/api/sst/cursos/${curso.id}/intentos`, { data: {} }));
  const respuestas = intento.preguntas.map((p, i) => {
    const r = respuestasCorrectas.get(p.enunciado);
    const texto = i < errores ? r.incorrecta : r.correcta;
    return { preguntaId: p.id, opcionId: p.opciones.find((o) => o.texto === texto).id };
  });
  await ok(await api.post(`/api/sst/intentos/${intento.intentoId}/respuestas`, { data: { intentoId: intento.intentoId, respuestas } }));
  const catalogo = await ok(await api.get('/api/sst/peligros/catalogo'));
  const items = peligros.map(([nombre, nivelPercibido, controlSugerido]) => ({
    peligroId: catalogo.find((c) => c.nombre.startsWith(nombre)).id,
    nivelPercibido,
    controlSugerido,
  }));
  await ok(await api.post(`/api/sst/cursos/${curso.id}/peligros`, { data: { cursoId: curso.id, area, actividad, items } }));
  await api.dispose();
}

async function crearAdminDemo() {
  await sb('/auth/v1/admin/users', { method: 'POST', body: { email: ADMIN_DEMO.email, email_confirm: true } }).catch(() => null);
  await rest('admins?on_conflict=email', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: { empresa_id: empresa.id, email: ADMIN_DEMO.email, nombre: ADMIN_DEMO.nombre, activo: true },
  });
  // Código de un solo uso sin enviar correo (API admin de Supabase Auth, solo dev).
  const link = await sb('/auth/v1/admin/generate_link', { method: 'POST', body: { type: 'magiclink', email: ADMIN_DEMO.email } });
  const otp = link.email_otp ?? link.properties?.email_otp;
  if (!otp) throw new Error('generate_link no devolvió email_otp');
  return otp;
}

const browser = await chromium.launch();
const errores = [];
let ultimaPagina = null; // para la captura de diagnóstico si algo falla
async function nuevoContexto(tipo) {
  const opts =
    tipo === 'movil'
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
  const ctx = await browser.newContext({ ...opts, locale: 'es-CO', timezoneId: 'America/Bogota', baseURL: BASE });
  // La barra de herramientas de Astro (solo en dev) no va en las capturas.
  await ctx.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const style = document.createElement('style');
      style.textContent = 'astro-dev-toolbar{display:none!important}';
      document.head.append(style);
    });
  });
  const page = await ctx.newPage();
  ultimaPagina = page;
  page.on('pageerror', (e) => errores.push(`${tipo}: ${e.message}`));
  const go = async (ruta) => {
    // Una acción anterior puede estar recargando la página (p. ej. tras reiniciar): se reintenta una vez.
    await page.goto(ruta, { waitUntil: 'networkidle', timeout: 90_000 }).catch(async (e) => {
      if (!String(e.message).includes('ERR_ABORTED')) throw e;
      await page.waitForLoadState('networkidle');
      await page.goto(ruta, { waitUntil: 'networkidle', timeout: 90_000 });
    });
    await page.waitForTimeout(400);
  };
  const shot = async (nombre, { full = true } = {}) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(IMG, `${nombre}.png`), fullPage: full, animations: 'disabled' });
    console.log(`  · ${nombre}.png`);
  };
  return { ctx, page, go, shot };
}

const escapar = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
async function responderEvaluacion(page, { correctas, shot }) {
  for (let i = 0; i < 50; i++) {
    const enunciado = (await page.locator('fieldset h2').first().innerText()).trim();
    const r = respuestasCorrectas.get(enunciado);
    if (!r) throw new Error(`Pregunta sin respuesta conocida: ${enunciado}`);
    const texto = correctas ? r.correcta : r.incorrecta;
    await page
      .locator('fieldset label')
      .filter({ has: page.locator('span', { hasText: new RegExp(`^${escapar(texto)}$`) }) })
      .click();
    if (i === 0 && shot) await shot();
    const revisar = page.getByRole('button', { name: 'Revisar respuestas' });
    if (await revisar.isVisible()) {
      await revisar.click();
      return;
    }
    await page.getByRole('button', { name: 'Siguiente' }).click();
    await page.waitForTimeout(150);
  }
  throw new Error('La evaluación no terminó');
}

async function enviarEvaluacion(page) {
  await page.getByRole('button', { name: 'Enviar respuestas' }).click();
  await page.getByRole('button', { name: 'Sí, enviar' }).click();
  await page
    .getByRole('heading', { name: /Aprobaste la evaluación|No alcanzaste la nota mínima|Debes volver a ver el video/ })
    .waitFor({ timeout: 20_000 });
  await page.waitForTimeout(500);
}

/** Elige `aaaa-mm-dd` en las listas día / mes / año (`scope`: la página o el grupo de la fecha). */
async function elegirFecha(scope, fecha) {
  const [anio, mes, dia] = fecha.split('-');
  await scope.getByLabel('Día', { exact: true }).selectOption(String(Number(dia)));
  await scope.getByLabel('Mes', { exact: true }).selectOption(String(Number(mes)));
  await scope.getByLabel('Año', { exact: true }).selectOption(anio);
}

/** Espera a que la isla del recorrido (o la del formulario) haya hidratado. */
async function hidratada(page) {
  await page.waitForFunction(() => document.querySelectorAll('astro-island[ssr]').length === 0, null, { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
}

// ── Recorrido ──────────────────────────────────────────────────────────────────────────────────────────────────
let fallo = null;
try {
  await limpiar();

  // 1. Trabajador (móvil): Laura, recorrido completo y real (el video se reproduce de verdad).
  console.log('Trabajador (móvil 390 px)…');
  {
    const { ctx, page, go, shot } = await nuevoContexto('movil');
    // Inicio → "Abrir módulo" → ingresar (sin sesión). El QR trae ?empresa=.
    await go(`/sst?empresa=${EMPRESA}`);
    await page.waitForURL('**/sst/ingresar?**');
    await hidratada(page);
    // Fecha equivocada: mismo mensaje que una cédula que no existe.
    await page.getByLabel('Número de cédula').fill('1020300777');
    await elegirFecha(page, '2015-07-23');
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.getByText('Los datos no coinciden. Revisa tu cédula y la fecha de expedición.', { exact: true }).waitFor();
    await shot('trabajador-datos-no-coinciden', { full: false });
    await elegirFecha(page, FECHAS['1020300777']);
    await shot('trabajador-ingresar', { full: false });
    await page.getByRole('button', { name: 'Ingresar' }).click();
    await page.waitForURL('**/sst/actividad/**', { timeout: 30_000 });
    await hidratada(page);
    await shot('trabajador-inicio', { full: false });

    // Panel lateral en el drawer.
    await page.getByRole('button', { name: 'Actividades' }).click();
    await page.getByRole('dialog', { name: 'Tu inducción' }).waitFor();
    await page.waitForTimeout(500);
    await shot('trabajador-panel', { full: false });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // Formatos: descargar y "Marcar como firmado".
    for (const [i, f] of ACT.formatos.entries()) {
      if (i > 0) await go(actividadHref(f));
      await hidratada(page);
      await page.locator('button:visible', { hasText: 'Marcar como firmado' }).first().click();
      await page.locator(`[data-programa][data-completadas="${i + 1}"]`).waitFor({ timeout: 15_000 });
      if (i === 0) await shot('trabajador-formato-firmado', { full: false });
    }

    // Actividad bloqueada: la evaluación espera el video de inducción.
    await go(actividadHref(ACT.evaluacion));
    await hidratada(page);
    await shot('trabajador-bloqueada', { full: false });

    // Video de inducción: reproducción real (52 s), intento de adelantar y video completado.
    const videoInduccion = ACT.videos.find((v) => v.curso_id === curso.id);
    await go(actividadHref(videoInduccion));
    await hidratada(page);
    await page.getByRole('button', { name: 'Reproducir' }).last().click();
    await page.waitForTimeout(22_000);
    await shot('trabajador-video');
    await page.evaluate(() => {
      const v = document.querySelector('video');
      v.currentTime = Math.min(v.duration - 1, v.currentTime + 20);
    });
    await page.getByText('Para avanzar, mira el video sin adelantar.', { exact: true }).waitFor({ timeout: 5_000 });
    await shot('trabajador-video-adelantar', { full: false });
    await page.waitForTimeout(1_500);
    await page.reload({ waitUntil: 'networkidle' });
    await hidratada(page);
    await page.getByRole('button', { name: 'Reproducir' }).last().click();
    await page.getByText('Video completado', { exact: true }).waitFor({ timeout: 120_000 });
    await page.waitForTimeout(1_200);
    await shot('trabajador-video-completo');

    // Los otros dos videos (socializaciones) se marcan por SQL; su asistencia se marca sola.
    const [laura] = await trabajadoresDonde('cedula=eq.1020300777');
    await marcarVideos(
      laura.id,
      cursosVideo.filter((c) => c.id !== curso.id),
    );
    await go(actividadHref(ACT.asistencia));
    await hidratada(page);
    await shot('trabajador-asistencia', { full: false });

    // Evaluación.
    await go(actividadHref(ACT.evaluacion));
    await hidratada(page);
    await page.locator('fieldset h2').first().waitFor({ timeout: 30_000 });
    await responderEvaluacion(page, { correctas: true, shot: () => shot('trabajador-evaluacion-pregunta') });
    await page.waitForTimeout(300);
    await shot('trabajador-evaluacion-resumen');
    await enviarEvaluacion(page);
    await page.waitForTimeout(800);
    await shot('trabajador-evaluacion-aprobada', { full: false });

    // Identificación de peligros (se desbloqueó al aprobar).
    await go(actividadHref(ACT.peligros));
    await hidratada(page);
    await page.getByLabel('Área o frente de trabajo').fill('Frente 2, bodega de material');
    await page.getByLabel('Actividad que realizas').fill('Descargue y almacenamiento de cemento');
    await shot('trabajador-peligros-1-lugar');
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await page.waitForTimeout(300);
    for (const n of ['Ruido (maquinaria', 'Polvos (cemento', 'Manipulación manual de cargas', 'Locativo (pisos']) {
      await page.locator('label', { hasText: n }).first().click();
    }
    await page.locator('label', { hasText: 'Ruido (maquinaria' }).first().scrollIntoViewIfNeeded();
    await shot('trabajador-peligros-2-catalogo', { full: false });
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await page.waitForTimeout(300);
    const items = page.locator('section[aria-live] ol > li');
    const niveles = ['Alto', 'Medio', 'Bajo', 'Medio'];
    for (let i = 0; i < (await items.count()); i++)
      await items
        .nth(i)
        .getByText(niveles[i % 4], { exact: true })
        .click();
    await items.first().getByLabel('¿Dónde o cómo se presenta?').fill('Descargue junto a la mezcladora');
    await items.first().getByLabel('¿Qué propones para controlarlo?').fill('Protectores auditivos y turnos rotativos');
    await shot('trabajador-peligros-3-detalle');
    await page.getByRole('button', { name: 'Siguiente', exact: true }).click();
    await page.waitForTimeout(300);
    await page.getByLabel('Observaciones').fill('Falta señalización en la rampa de descargue.');
    await shot('trabajador-peligros-4-resumen');
    await page.getByRole('button', { name: 'Enviar identificación' }).click();
    await page.getByRole('button', { name: 'Sí, enviar' }).click();
    await page.getByText('¡Listo! Guardamos tu identificación', { exact: true }).first().waitFor({ timeout: 20_000 });
    await page.locator('[data-programa][data-completadas="12"]').waitFor({ timeout: 15_000 });
    await page.waitForTimeout(1_500); // toast y confeti
    await shot('trabajador-completo', { full: false });

    // Certificado: entrada final del recorrido.
    await page.locator('a:visible', { hasText: 'Ver mi certificado' }).first().click();
    await page.waitForURL('**/sst/certificado', { timeout: 20_000 });
    await hidratada(page);
    await shot('trabajador-certificado');
    const codigo = (await page.content()).match(/VC-\d{4}-[A-HJ-NP-Z2-9]{8}/)?.[0];
    if (!codigo) throw new Error('No se encontró el código del certificado');
    const pdf = await page.request.get(`/api/sst/certificados/${codigo}/pdf`);
    if (!pdf.ok()) throw new Error(`PDF → ${pdf.status()}`);
    const pdfPath = join(TMP, 'certificado.pdf');
    writeFileSync(pdfPath, await pdf.body());
    const conv = spawnSync('pdftoppm', ['-png', '-r', '110', '-singlefile', pdfPath, join(IMG, 'certificado-pdf')], { stdio: 'inherit' });
    if (conv.status !== 0) throw new Error('pdftoppm falló');
    console.log('  · certificado-pdf.png');
    await go(`/verificar/${codigo}`);
    await shot('trabajador-verificar');
    writeFileSync(join(TMP, 'codigo.txt'), codigo);
    await ctx.close();
  }

  console.log('Recorrido en escritorio (1440 px)…');
  {
    const { ctx, page, go, shot } = await nuevoContexto('escritorio');
    await page.request.post('/api/sst/login', {
      data: { cedula: '1020300777', fechaExpedicion: FECHAS['1020300777'], codigoEmpresa: EMPRESA },
    });
    await go(actividadHref(ACT.formatos[1]));
    await hidratada(page);
    await shot('escritorio-recorrido', { full: false });
    await ctx.close();
  }

  console.log('Evaluación reprobada (móvil)…');
  {
    const [andres] = await trabajadoresDonde('cedula=eq.123456789');
    await marcarVideoCompleto(andres.id);
    const { ctx, page, go, shot } = await nuevoContexto('movil');
    await page.request.post('/api/sst/login', {
      data: { cedula: '123456789', fechaExpedicion: FECHAS['123456789'], codigoEmpresa: EMPRESA },
    });
    await go(actividadHref(ACT.evaluacion));
    await hidratada(page);
    for (let intento = 1; intento <= 3; intento++) {
      await page.locator('fieldset h2').first().waitFor({ timeout: 30_000 });
      await responderEvaluacion(page, { correctas: false });
      await enviarEvaluacion(page);
      if (intento === 1) await shot('trabajador-evaluacion-reprobada', { full: false });
      if (intento < 3) await page.getByRole('button', { name: 'Reintentar' }).click();
    }
    await shot('trabajador-intentos-agotados', { full: false });
    await ctx.close();
  }

  console.log('Panel admin (escritorio 1440 px)…');
  {
    const otp = await crearAdminDemo();
    const { ctx, page, go, shot } = await nuevoContexto('escritorio');

    // Login: la captura usa un correo que no es admin (misma respuesta, sin correo enviado).
    await go('/admin/ingresar');
    await page.getByLabel('Correo electrónico').fill(EMAIL_NO_ADMIN);
    await shot('admin-ingresar', { full: false });
    await page.getByRole('button', { name: 'Enviar enlace' }).click();
    await page.getByText('Revisa tu correo', { exact: true }).waitFor();
    await page.getByLabel('Código (si el correo lo trae)').fill('48213907');
    await shot('admin-codigo', { full: false });
    const login = await page.request.post('/api/admin/login/verificar', { data: { email: ADMIN_DEMO.email, codigo: otp } });
    if (!login.ok()) throw new Error(`login admin → ${login.status()}`);

    // Importar CSV (con errores típicos).
    await go('/admin');
    await page.getByRole('button', { name: 'Importar CSV' }).click();
    const csv = [
      // Diana sin fecha: el panel la marca "Sin fecha" (no puede ingresar).
      'cedula;nombre;cargo;tipo;fecha_expedicion',
      `${PREFIJO_DEMO}01;Ana María Gómez;Auxiliar de obra;Trabajador;14/02/2009`,
      `${PREFIJO_DEMO}02;Luis Fernando Pérez;Electricista;Contratista;2001-08-23`,
      `${PREFIJO_DEMO}03;Diana Marcela Ríos;Almacenista;Trabajador;`,
      `${PREFIJO_DEMO}04;Jhon Jairo Quintero;Oficial de obra;trabajador;30/06/2012`,
      '12.345.AB;Pedro Gutiérrez;Ayudante;Trabajador;01/01/2010',
      `${PREFIJO_DEMO}06;Marta Lucía Ortiz;Topógrafa;Practicante;05/05/2015`,
      `${PREFIJO_DEMO}01;Ana María Gómez;Auxiliar de obra;Trabajador;14/02/2009`,
    ].join('\r\n');
    await page
      .getByLabel('Archivo CSV')
      .setInputFiles({ name: 'trabajadores.csv', mimeType: 'text/csv', buffer: Buffer.from(`﻿${csv}\r\n`) });
    await shot('admin-importar', { full: false });
    await page.getByRole('button', { name: 'Importar', exact: true }).click();
    await page.getByText('Filas con error (no se importaron)', { exact: true }).waitFor({ timeout: 20_000 });
    await shot('admin-importar-resultado', { full: false });
    await page.getByRole('button', { name: 'Cerrar' }).first().click();
    await page.waitForLoadState('networkidle');

    // Datos variados para el panel: dos completan por la API y una queda a medias.
    await completarPorApi(`${PREFIJO_DEMO}01`, {
      errores: 1,
      area: 'Frente 1, estructura',
      actividad: 'Armado de formaleta',
      peligros: [
        ['Trabajo en alturas', 'alto', 'Línea de vida y arnés'],
        ['Ruido (maquinaria', 'medio'],
        ['Mecánico', 'medio'],
      ],
    });
    await completarPorApi(`${PREFIJO_DEMO}02`, {
      area: 'Frente 3, redes eléctricas',
      actividad: 'Instalación de acometidas',
      peligros: [
        ['Riesgo eléctrico', 'alto', 'Bloqueo y etiquetado'],
        ['Trabajo en alturas', 'medio'],
        ['Radiación solar', 'bajo'],
      ],
    });
    const [diana] = await trabajadoresDonde(`cedula=eq.${PREFIJO_DEMO}03`);
    await marcarVideoCompleto(diana.id, 60);

    await go('/admin');
    await shot('admin-resumen');
    await page.getByLabel('Buscar').fill('Peña');
    await page.waitForURL(/buscar=/); // filtra solo, 300 ms después de escribir
    await page.waitForLoadState('networkidle');
    await shot('admin-buscar', { full: false });

    // Alta individual.
    await go('/admin/trabajadores/nuevo');
    await page.getByLabel('Cédula').fill(`${PREFIJO_DEMO}10`);
    await page.getByLabel('Nombre completo').fill('Carlos Andrés Mejía');
    await page.getByLabel('Cargo').fill('Soldador');
    await elegirFecha(page.getByRole('group', { name: 'Fecha de expedición de la cédula' }), '2005-11-03');
    await page.getByText('Contratista', { exact: true }).click();
    await shot('admin-nuevo', { full: false });
    await page.getByRole('button', { name: 'Guardar' }).click();
    await page.waitForURL(/\/admin\/trabajadores\/[0-9a-f-]{36}$/, { timeout: 20_000 });

    // Detalle, reinicio y revocación (Laura); intentos reprobados (Andrés).
    const [laura] = await trabajadoresDonde('cedula=eq.1020300777');
    const [andres] = await trabajadoresDonde('cedula=eq.123456789');
    await go(`/admin/trabajadores/${laura.id}`);
    await shot('admin-detalle');
    await go(`/admin/trabajadores/${andres.id}?tab=evaluaciones`);
    await shot('admin-detalle-reprobado');
    await go(`/admin/trabajadores/${laura.id}?tab=capacitacion`);
    await page.getByRole('button', { name: 'Reiniciar capacitación' }).click();
    await shot('admin-reiniciar', { full: false });
    await page.getByRole('button', { name: 'Sí, reiniciar' }).click();
    await page.waitForTimeout(1_500);
    await go(`/admin/trabajadores/${laura.id}?tab=certificados`);
    await page.getByRole('button', { name: 'Revocar certificado' }).click();
    await page.getByLabel('Motivo').fill('Certificado emitido por error: el trabajador debe repetir la inducción.');
    await shot('admin-revocar', { full: false });
    await page.getByRole('button', { name: 'Revocar', exact: true }).click();
    await page.waitForTimeout(1_500);

    // QR de acceso, consolidado de peligros y exportaciones.
    await go('/admin');
    await page.getByRole('button', { name: 'QR de acceso' }).click();
    await page.waitForTimeout(600);
    await shot('admin-qr', { full: false });
    await page.keyboard.press('Escape');
    await go('/admin/peligros');
    await shot('admin-peligros');
    for (const ruta of ['/api/admin/exportar/cumplimiento.csv', '/api/admin/exportar/peligros.csv']) {
      const r = await page.request.get(ruta);
      const bytes = await r.body();
      if (!r.ok() || bytes[0] !== 0xef || !bytes.toString('utf8').includes(';')) throw new Error(`exportación ${ruta} inválida`);
      writeFileSync(join(TMP, ruta.split('/').pop()), bytes);
    }
    console.log('  · exportaciones CSV OK (BOM y ;)');
    await ctx.close();
  }

  // 4. Verificación pública de un certificado revocado (móvil).
  {
    const codigo = readFileSync(join(TMP, 'codigo.txt'), 'utf8');
    const { ctx, go, shot } = await nuevoContexto('movil');
    await go(`/verificar/${codigo}`);
    await shot('verificar-revocado', { full: false });
    await ctx.close();
  }
} catch (e) {
  fallo = e;
  await ultimaPagina?.screenshot({ path: join(TMP, 'fallo.png'), fullPage: true }).catch(() => null);
} finally {
  await browser.close();
  try {
    await limpiar();
  } catch (e) {
    console.error('✗ La limpieza falló:', e.message);
    fallo ??= e;
  }
}

if (errores.length) console.warn('Errores de página:', errores);
if (fallo) {
  console.error('✗', fallo.message);
  process.exit(1);
}
console.log(`✓ Capturas en docs/img/ (${existsSync(IMG) ? 'listo' : 'sin carpeta'}).`);
