#!/usr/bin/env node
// Verifica la documentación (docs/*.md y README.md):
//   1. Que todo enlace relativo e imagen exista en disco (y avisa de imágenes de docs/img sin usar).
//   2. Que cada bloque ```mermaid tenga sintaxis válida: lo parsea y lo dibuja la librería oficial de Mermaid
//      dentro del contenedor efímero de Playwright (`docker run --rm`; en este WSL Chromium no arranca en el equipo).
//
//   pnpm docs:verificar               # enlaces + Mermaid
//   pnpm docs:verificar --sin-mermaid # solo enlaces (sin Docker)
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const docs = join(raiz, 'docs');
const archivos = [
  join(raiz, 'README.md'),
  ...readdirSync(docs)
    .filter((f) => f.endsWith('.md'))
    .map((f) => join(docs, f)),
];

function bloquesMermaid() {
  const bloques = [];
  for (const archivo of archivos) {
    const texto = readFileSync(archivo, 'utf8');
    for (const m of texto.matchAll(/```mermaid\n([\s\S]*?)```/g)) {
      bloques.push({ archivo: relative(raiz, archivo), linea: texto.slice(0, m.index).split('\n').length, codigo: m[1] });
    }
  }
  return bloques;
}

// ── Dentro del contenedor: validar Mermaid ─────────────────────────────────────────────────────────────────────
if (args.includes('--mermaid-dentro')) {
  const require = createRequire(join(raiz, 'frontend', 'package.json'));
  const { chromium } = require('@playwright/test');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<!doctype html><html><body></body></html>');
  await page.addScriptTag({ path: '/tmp/mermaid/node_modules/mermaid/dist/mermaid.min.js' });
  let fallos = 0;
  for (const [i, b] of bloquesMermaid().entries()) {
    const r = await page.evaluate(
      async ({ codigo, id }) => {
        try {
          window.mermaid.initialize({ startOnLoad: false });
          await window.mermaid.parse(codigo);
          const { svg } = await window.mermaid.render(id, codigo);
          return { ok: svg.includes('<svg') };
        } catch (e) {
          return { ok: false, error: String(e?.message ?? e) };
        }
      },
      { codigo: b.codigo, id: `m${i}` },
    );
    console.log(`${r.ok ? '✓' : '✗'} Mermaid ${b.archivo}:${b.linea}${r.error ? ` → ${r.error}` : ''}`);
    if (!r.ok) fallos++;
  }
  await browser.close();
  process.exit(fallos ? 1 : 0);
}

// ── En el equipo: enlaces e imágenes ───────────────────────────────────────────────────────────────────────────
let errores = 0;
const usadas = new Set();
for (const archivo of archivos) {
  const texto = readFileSync(archivo, 'utf8').replace(/```[\s\S]*?```/g, ''); // sin bloques de código
  for (const m of texto.matchAll(/!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const destino = m[1];
    if (/^(https?:|mailto:|#)/.test(destino)) continue;
    const ruta = resolve(dirname(archivo), decodeURIComponent(destino.split('#')[0]));
    if (ruta.startsWith(join(docs, 'img'))) usadas.add(ruta);
    if (!existsSync(ruta)) {
      console.log(`✗ ${relative(raiz, archivo)}: no existe ${destino}`);
      errores++;
    }
  }
}
const imagenes = existsSync(join(docs, 'img')) ? readdirSync(join(docs, 'img')).map((f) => join(docs, 'img', f)) : [];
for (const img of imagenes) if (!usadas.has(img)) console.log(`! Imagen sin usar: ${relative(raiz, img)}`);
console.log(`${errores ? '✗' : '✓'} Enlaces: ${archivos.length} archivos, ${usadas.size} imágenes referenciadas, ${errores} rotos.`);

let mermaidOk = true;
if (!args.includes('--sin-mermaid')) {
  const n = bloquesMermaid().length;
  console.log(`Validando ${n} diagramas Mermaid en el contenedor de Playwright…`);
  const { devDependencies } = JSON.parse(readFileSync(join(raiz, 'frontend', 'package.json'), 'utf8'));
  const version = String(devDependencies['@playwright/test']).replace(/^[^\d]*/, '');
  const user = typeof process.getuid === 'function' ? ['--user', `${process.getuid()}:${process.getgid?.() ?? 0}`] : [];
  const inner =
    'npm i --silent --no-audit --no-fund --prefix /tmp/mermaid mermaid@11 >/dev/null && node scripts/verificar-docs.mjs --mermaid-dentro';
  const r = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      '--init',
      '--ipc=host',
      ...user,
      '-e',
      'HOME=/tmp',
      '-v',
      `${raiz}:/work`,
      '-w',
      '/work',
      `mcr.microsoft.com/playwright:v${version}-noble`,
      'sh',
      '-c',
      inner,
    ],
    { stdio: 'inherit' },
  );
  mermaidOk = r.status === 0;
}
process.exit(errores || !mermaidOk ? 1 : 0);
