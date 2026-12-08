#!/usr/bin/env node
// Demo de QA: empresa ficticia DEMO con 3 trabajadores y 2 contratistas ficticios y el mismo programa de inducción del seed de dev
// (12 actividades, cursos y 20 preguntas de ejemplo). Ningún dato real.
//
//   pnpm qa:demo sql > supabase/seed-qa.sql   # regenera el seed de QA a partir de supabase/seed.sql
//   pnpm qa:demo reiniciar                    # deja la demo como recién sembrada (BD de QA: backend/.dev.vars.qa)
//   pnpm qa:demo reiniciar -- --ambiente dev  # lo mismo contra la BD de dev (backend/.dev.vars)
//
// `reiniciar` solo toca la empresa DEMO: borra avance, intentos, peligros, certificados (y sus PDF), sesiones y
// los trabajadores que los testers hayan creado, y restaura los 3 trabajadores y los 2 contratistas ficticios. Requiere que el seed de
// QA ya esté aplicado. Lee SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY del archivo del ambiente (nunca se imprimen).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

export const EMPRESA_DEMO = {
  codigo: 'DEMO',
  nombre: 'Constructora Demo SAS',
  nit: '000.000.000-0',
  responsable: 'Responsable SST Demo',
  representante: 'Representante Legal Demo',
  proyecto: 'Proyecto Demo',
};

/**
 * Cédulas ficticias (rango 1000000001–3, no asignadas a personas reales en la demo) con fechas de expedición
 * también ficticias (segundo factor del login; documentadas en docs/02-como-probarlo.md).
 */
export const TRABAJADORES_DEMO = [
  { cedula: '1000000001', nombre: 'Ana Demo Pérez', cargo: 'Auxiliar de obra', tipo: 'Trabajador', fecha_expedicion: '2012-01-10' },
  {
    cedula: '1000000002',
    nombre: 'Bruno Demo Gómez',
    cargo: 'Oficial de construcción',
    tipo: 'Trabajador',
    fecha_expedicion: '2014-05-20',
  },
  { cedula: '1000000003', nombre: 'Carla Demo Ruiz', cargo: 'Electricista', tipo: 'Trabajador', fecha_expedicion: '2016-09-30' },
];

/** Empresa contratista y contratistas ficticios (0012): reemplazan a los del seed de dev. */
export const EMPRESA_CONTRATISTA_DEMO = { nombre: 'Contratista Demo SAS', nit: '000.000.001-0' };
export const CONTRATISTAS_DEMO = [
  { cedula: '1000000004', nombre: 'Diego Demo Mena', cargo: 'Perforador', tipo: 'Contratista', fecha_expedicion: '2011-04-18' },
  { cedula: '1000000005', nombre: 'Elena Demo Lozano', cargo: 'Ayudante de sondeo', tipo: 'Contratista', fecha_expedicion: '2013-09-02' },
];

const sqlTexto = (v) => `'${v.replaceAll("'", "''")}'`;

/** Seed de QA: el de dev con la empresa, los trabajadores y el proyecto ficticios. */
function generarSql() {
  let sql = readFileSync(join(raiz, 'supabase', 'seed.sql'), 'utf8');
  const reemplazar = (de, a) => {
    if (!sql.includes(de)) throw new Error(`seed.sql cambió: no se encontró «${de.slice(0, 60)}»`);
    sql = sql.replaceAll(de, a);
  };
  reemplazar(
    "values ('Volador Colombia SAS', '900.123.456-7', 'VOLADOR', 'Carolina Muñoz Peña', 'Jorge Iván Rodríguez')",
    `values (${[EMPRESA_DEMO.nombre, EMPRESA_DEMO.nit, EMPRESA_DEMO.codigo, EMPRESA_DEMO.responsable, EMPRESA_DEMO.representante].map(sqlTexto).join(', ')})`,
  );
  const filas = TRABAJADORES_DEMO.map(
    (t) => `    (${[t.cedula, t.nombre, t.cargo, t.tipo, t.fecha_expedicion].map(sqlTexto).join(', ')})`,
  ).join(',\n');
  sql = sql.replace(/  values\n    \('123456789'.*?\n    \('1020300777'.*?\)\n/s, `  values\n${filas}\n`);
  if (sql.includes('1020300777')) throw new Error('seed.sql cambió: no se reemplazaron los trabajadores de dev');
  const filasContratistas = CONTRATISTAS_DEMO.map(
    (t) => `    (${[t.cedula, t.nombre, t.cargo, t.fecha_expedicion].map(sqlTexto).join(', ')})`,
  ).join(',\n');
  sql = sql.replace(/  values\n    \('7012345678'.*?\n    \('7098765432'.*?\)\n/s, `  values\n${filasContratistas}\n`);
  if (sql.includes('7012345678')) throw new Error('seed.sql cambió: no se reemplazaron los contratistas de dev');
  reemplazar("'Perforaciones del Pacífico SAS'", sqlTexto(EMPRESA_CONTRATISTA_DEMO.nombre));
  reemplazar("'901.555.222-3'", sqlTexto(EMPRESA_CONTRATISTA_DEMO.nit));
  reemplazar("codigo_acceso = 'VOLADOR'", `codigo_acceso = '${EMPRESA_DEMO.codigo}'`);
  reemplazar("'Proyecto Cobrasco'", sqlTexto(EMPRESA_DEMO.proyecto));
  reemplazar('del SG-SST de Volador Colombia.', `del SG-SST de ${EMPRESA_DEMO.nombre}.`);
  sql = sql
    .replace(/-- Dos trabajadores: .*\n-- el PDF\).*\n/, '-- Trabajadores ficticios de la demo.\n')
    .replace('la empresa VOLADOR ya existía', 'la empresa ya existía')
    .replace(/^-- Datos de prueba \(solo entorno dev\).*\n-- No es una migración.*\n/, '')
    .replace(/-- ── Administrador de prueba[\s\S]*$/, '');
  return [
    '-- Seed de la DEMO de QA (generado con `pnpm qa:demo sql > supabase/seed-qa.sql` desde supabase/seed.sql).',
    '-- Empresa DEMO, 3 trabajadores y 2 contratistas ficticios; sin datos reales. Idempotente. Se aplica en la BD de QA después de',
    '-- las migraciones (SQL Editor de Supabase). Admin de QA: `pnpm admin:crear -- --ambiente qa --empresa DEMO --email <correo>`.',
    '-- No editar a mano: cambia supabase/seed.sql o scripts/qa-demo.mjs y regenera.',
    '',
    sql.trim(),
    '',
  ].join('\n');
}

function leerVars(ambiente) {
  const archivo = ambiente === 'dev' ? '.dev.vars' : `.dev.vars.${ambiente}`;
  let texto;
  try {
    texto = readFileSync(join(raiz, 'backend', archivo), 'utf8');
  } catch {
    throw new Error(`No existe backend/${archivo} (copia backend/.dev.vars.qa.example)`);
  }
  const vars = {};
  for (const linea of texto.split(/\r?\n/)) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(linea);
    if (m) vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
  return vars;
}

async function reiniciar(ambiente) {
  const vars = leerVars(ambiente);
  const SB = String(vars.SUPABASE_URL ?? '').replace(/\/+$/, '');
  const KEY = vars.SUPABASE_SERVICE_ROLE_KEY;
  if (!SB || !KEY) throw new Error('Faltan SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY');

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

  const [empresa] = await rest(`empresas?select=id&codigo_acceso=eq.${EMPRESA_DEMO.codigo}`);
  if (!empresa) throw new Error('No existe la empresa DEMO: aplica primero supabase/seed-qa.sql');
  const trabajadores = await rest(`trabajadores?select=id,cedula&empresa_id=eq.${empresa.id}`);
  const ids = trabajadores.map((t) => t.id);

  if (ids.length) {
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
    // Trabajadores que crearon los testers (no son de la demo).
    const demo = new Set([...TRABAJADORES_DEMO, ...CONTRATISTAS_DEMO].map((t) => t.cedula));
    const extra = trabajadores.filter((t) => !demo.has(t.cedula)).map((t) => t.id);
    if (extra.length) await rest(`trabajadores?id=${enLista(extra)}`, { method: 'DELETE' });
  }
  await rest('trabajadores?on_conflict=empresa_id,cedula', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: TRABAJADORES_DEMO.map((t) => ({ empresa_id: empresa.id, ...t })),
  });
  const [contratista] = await rest(
    `empresas_contratistas?select=id&empresa_id=eq.${empresa.id}&nit=eq.${encodeURIComponent(EMPRESA_CONTRATISTA_DEMO.nit)}`,
  );
  await rest('trabajadores?on_conflict=empresa_id,cedula', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates',
    body: CONTRATISTAS_DEMO.map((t) => ({ empresa_id: empresa.id, empresa_contratista_id: contratista?.id ?? null, ...t })),
  });
  console.log(
    `✓ Demo reiniciada (${ambiente}): ${TRABAJADORES_DEMO.length} trabajadores y ${CONTRATISTAS_DEMO.length} contratistas ficticios en cero.`,
  );
}

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { ambiente: { type: 'string', default: 'qa' } },
});
const [comando] = positionals;
if (!/^[a-z]+$/.test(values.ambiente)) throw new Error('--ambiente solo admite letras minúsculas (qa, dev)');

if (comando === 'sql') process.stdout.write(generarSql());
else if (comando === 'reiniciar') await reiniciar(values.ambiente);
else {
  console.error('Uso: pnpm qa:demo sql | reiniciar [-- --ambiente qa|dev]');
  process.exit(1);
}
