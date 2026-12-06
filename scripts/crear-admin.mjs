#!/usr/bin/env node
// Da de alta (o reactiva) un admin del panel `/admin` para una empresa.
//
//   pnpm admin:crear                                   # ADMIN_SEED_EMAIL de backend/.dev.vars, empresa VOLADOR
//   pnpm admin:crear -- --email sst@empresa.co --empresa ACME --nombre "Laura Gómez"
//   pnpm admin:crear -- --ambiente qa --empresa DEMO --email <correo>   # BD de QA (backend/.dev.vars.qa)
//
// Lee SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY de backend/.dev.vars (o del entorno) y escribe en `public.admins`
// por la API REST con la service role (la tabla no tiene grants para anon/authenticated). Idempotente: si el
// correo ya existe, lo reasigna a la empresa y lo activa. El ingreso es por código al correo (Supabase Auth).
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

function leerDevVars(ambiente) {
  try {
    const archivo = ambiente ? `.dev.vars.${ambiente}` : '.dev.vars';
    const texto = readFileSync(join(raiz, 'backend', archivo), 'utf8');
    const vars = {};
    for (const linea of texto.split(/\r?\n/)) {
      const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(linea);
      if (m) vars[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
    }
    return vars;
  } catch {
    return {};
  }
}

const { values } = parseArgs({
  options: {
    email: { type: 'string' },
    empresa: { type: 'string', default: 'VOLADOR' },
    nombre: { type: 'string' },
    // `qa` → backend/.dev.vars.qa (credenciales de la BD de QA). Sin él, backend/.dev.vars (dev).
    ambiente: { type: 'string' },
  },
});
if (values.ambiente !== undefined && !/^[a-z]+$/.test(values.ambiente)) {
  console.error('✗ --ambiente solo admite letras minúsculas (p. ej. qa).');
  process.exit(1);
}
const vars = { ...leerDevVars(values.ambiente), ...process.env };

const email = (values.email ?? vars.ADMIN_SEED_EMAIL ?? '').trim().toLowerCase();
const codigoEmpresa = values.empresa.trim().toUpperCase();
const url = vars.SUPABASE_URL;
const key = vars.SUPABASE_SERVICE_ROLE_KEY;

function salir(mensaje) {
  console.error(`✗ ${mensaje}`);
  process.exit(1);
}

if (!url || !key) salir('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (backend/.dev.vars).');
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  salir('Indica el correo con --email o ADMIN_SEED_EMAIL en backend/.dev.vars.');
}

const headers = { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' };

async function rest(ruta, init = {}) {
  const res = await fetch(`${url.replace(/\/+$/, '')}/rest/v1/${ruta}`, { ...init, headers: { ...headers, ...init.headers } });
  const cuerpo = await res.text();
  if (!res.ok) salir(`Supabase respondió ${res.status}: ${cuerpo}`);
  return cuerpo ? JSON.parse(cuerpo) : null;
}

const empresas = await rest(`empresas?codigo_acceso=eq.${encodeURIComponent(codigoEmpresa)}&select=id,nombre`);
const empresa = empresas[0];
if (!empresa) salir(`No existe la empresa con código ${codigoEmpresa}.`);

const fila = { email, empresa_id: empresa.id, activo: true, ...(values.nombre ? { nombre: values.nombre.trim() } : {}) };
const [admin] = await rest('admins?on_conflict=email', {
  method: 'POST',
  headers: { prefer: 'resolution=merge-duplicates,return=representation' },
  body: JSON.stringify(fila),
});

console.log(`✓ Admin ${admin.email} activo en ${empresa.nombre} (${codigoEmpresa}).`);
console.log('  Ingreso: /admin/ingresar → correo con un enlace de un solo uso (o el código, si la plantilla lo trae).');
