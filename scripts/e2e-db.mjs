#!/usr/bin/env node
// Ayudas de BD (solo dev) para las e2e con la API (`programa.spec.ts`): las llama la prueba con `node`, dentro del
// mismo contenedor de Playwright. Usa SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY de backend/.dev.vars (jamás se
// imprimen). Nunca contra producción.
//
//   node scripts/e2e-db.mjs reiniciar 123456789 2010-03-15
//       avance en cero (formatos, videos, intentos, peligros, certificados, sesiones), fallos de ingreso de esa
//       cédula borrados (límite por cédula) y, si se da, la fecha de expedición restablecida (segundo factor)
//   node scripts/e2e-db.mjs videos 123456789      # marca completos los videos del programa (acelera la prueba)
//   node scripts/e2e-db.mjs respuestas            # JSON {enunciado: texto de la opción correcta} del curso evaluado
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const EMPRESA = 'VOLADOR';
const [comando, cedula, fecha] = process.argv.slice(2);

function leerDevVars() {
  const vars = {};
  for (const linea of readFileSync(join(raiz, 'backend', '.dev.vars'), 'utf8').split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(linea);
    if (m) vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return vars;
}
const vars = { ...leerDevVars(), ...process.env };
const SB = String(vars.SUPABASE_URL ?? '').replace(/\/+$/, '');
const KEY = vars.SUPABASE_SERVICE_ROLE_KEY;
if (!SB || !KEY) throw new Error('Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY en backend/.dev.vars');

async function sb(ruta, { method = 'GET', body, prefer } = {}) {
  const res = await fetch(`${SB}${ruta}`, {
    method,
    headers: { apikey: KEY, authorization: `Bearer ${KEY}`, 'content-type': 'application/json', ...(prefer ? { prefer } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const texto = await res.text();
  if (!res.ok) throw new Error(`${method} ${ruta.split('?')[0]} → ${res.status} ${texto.slice(0, 200)}`);
  return texto ? JSON.parse(texto) : null;
}
const rest = (ruta, opts) => sb(`/rest/v1/${ruta}`, opts);
const enLista = (ids) => `in.(${ids.map((i) => `"${i}"`).join(',')})`;

const [empresa] = await rest(`empresas?select=id&codigo_acceso=eq.${EMPRESA}`);
if (!empresa) throw new Error(`No existe la empresa ${EMPRESA}`);
const [programa] = await rest(`programas?select=id&empresa_id=eq.${empresa.id}&activo=eq.true&order=created_at&limit=1`);
if (!programa) throw new Error('La empresa no tiene un programa activo (migración 0005)');
const actividades = await rest(`actividades?select=id,tipo,curso_id,config,secciones!inner(programa_id)&secciones.programa_id=eq.${programa.id}`);

async function trabajador() {
  if (!/^\d{5,12}$/.test(cedula ?? '')) throw new Error('Falta la cédula');
  const [t] = await rest(`trabajadores?select=id&empresa_id=eq.${empresa.id}&cedula=eq.${cedula}`);
  if (!t) throw new Error(`No existe el trabajador ${cedula}`);
  return t.id;
}

if (comando === 'reiniciar') {
  const id = await trabajador();
  const certs = await rest(`certificados?select=id,pdf_path&trabajador_id=eq.${id}`);
  const rutas = certs.map((c) => c.pdf_path).filter(Boolean);
  if (rutas.length) await sb('/storage/v1/object/certificados', { method: 'DELETE', body: { prefixes: rutas } });
  if (certs.length) await rest(`certificados?trabajador_id=eq.${id}`, { method: 'DELETE' });
  const intentos = await rest(`intentos?select=id&trabajador_id=eq.${id}`);
  if (intentos.length) {
    await rest(`respuestas?intento_id=${enLista(intentos.map((i) => i.id))}`, { method: 'DELETE' });
    await rest(`intentos?trabajador_id=eq.${id}`, { method: 'DELETE' });
  }
  await rest(`identificaciones_peligros?trabajador_id=eq.${id}`, { method: 'DELETE' }); // ítems en cascada
  await rest(`progreso_video?trabajador_id=eq.${id}`, { method: 'DELETE' });
  await rest(`progreso_actividad?trabajador_id=eq.${id}`, { method: 'DELETE' });
  await rest(`sesiones?trabajador_id=eq.${id}`, { method: 'DELETE' });
  // Fallos de ingreso de esta cédula: el backend los identifica con HMAC-SHA256(service role, "login-cedula:<cédula>").
  const cedulaHash = createHmac('sha256', KEY).update(`login-cedula:${cedula}`).digest('hex');
  await rest(`login_eventos?cedula_hash=eq.${cedulaHash}`, { method: 'DELETE' });
  if (fecha !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) throw new Error('La fecha va como aaaa-mm-dd');
    await rest(`trabajadores?id=eq.${id}`, { method: 'PATCH', body: { fecha_expedicion: fecha } });
  }
  console.log(JSON.stringify({ ok: true }));
} else if (comando === 'videos') {
  const id = await trabajador();
  // Videos sueltos y el paso 1 de cada módulo (0008).
  const cursos = [...new Set(actividades.filter((a) => a.tipo === 'video' || a.tipo === 'modulo').map((a) => a.curso_id))];
  const ahora = new Date().toISOString();
  for (const c of await rest(`cursos?select=id,duracion_seg&id=${enLista(cursos)}`)) {
    await rest('progreso_video?on_conflict=trabajador_id,curso_id', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates',
      body: { trabajador_id: id, curso_id: c.id, segundos_vistos: c.duracion_seg, max_posicion: c.duracion_seg, porcentaje: 100, completado_at: ahora, updated_at: ahora },
    });
  }
  console.log(JSON.stringify({ ok: true, videos: cursos.length }));
} else if (comando === 'respuestas') {
  const evaluacion = actividades.find((a) => a.tipo === 'evaluacion' || (a.tipo === 'modulo' && a.config?.evaluacion === true));
  if (!evaluacion) throw new Error('El programa no tiene evaluación');
  const mapa = {};
  for (const o of await rest(`opciones?select=texto,es_correcta,preguntas!inner(enunciado,curso_id,activa)&preguntas.curso_id=eq.${evaluacion.curso_id}&preguntas.activa=eq.true&es_correcta=eq.true`)) {
    // Varias válidas (multiple_n, grupos, 0009): queda la primera.
    mapa[o.preguntas.enunciado] ??= o.texto;
  }
  console.log(JSON.stringify(mapa));
} else {
  console.error('Uso: node scripts/e2e-db.mjs reiniciar <cedula> [aaaa-mm-dd] · videos <cedula> · respuestas');
  process.exit(2);
}
