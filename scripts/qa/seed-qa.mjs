#!/usr/bin/env node
// Genera supabase/seed-qa.sql a partir de supabase/seed.sql: la empresa real (Volador) con todo su contenido y SIN personas.
//
//   pnpm qa:seed
//
// El seed de QA es para una base nueva, después de las migraciones. Si ya hay personas registradas se detiene sin cambiar
// nada: volvería a poner textos y videos por defecto sobre lo que el responsable SST haya editado.
import { readFileSync, writeFileSync } from 'node:fs';

const ORIGEN = new URL('../../supabase/seed.sql', import.meta.url);
const DESTINO = new URL('../../supabase/seed-qa.sql', import.meta.url);

const EMPRESA_DEV = "values ('Volador Colombia SAS', '900.123.456-7', 'VOLADOR', 'Carolina Muñoz Peña', 'Jorge Iván Rodríguez')";
const EMPRESA_QA =
  "values ('Volador Colombia S.A.S.', '900.495.326-4', 'VOLADOR', 'Eliana Bustamante Aguilar · Lic. SST 2022060030600', 'Wilson Escobar Castañeda')";

/** Partes de seed.sql que crean personas de prueba: [desde, hasta (sin incluirlo), reemplazo]. */
const BLOQUES_DE_PERSONAS = [
  ['-- Dos trabajadores: el principal', '-- ── Evaluación (paso 2)', 'select count(*) as evaluaciones_creadas from version;\n\n'],
  ['-- Perfil laboral de ejemplo:', '-- ── Contratistas (0012)', ''],
  ['  insert into public.empresas_contratistas', 'end;\n$$;', ''],
  [
    'insert into public.trabajadores (empresa_id, cedula, nombre, cargo, tipo, fecha_expedicion, empresa_contratista_id)',
    '-- Programa de contratistas (mismo bloque que la migración 0015',
    '',
  ],
  ['-- ── Estado de los contratistas de prueba (0014)', '-- ── Capacitación ETV en los dos programas', ''],
];

const ENCABEZADO = `-- Semilla de QA: Volador Colombia con su contenido y SIN personas. Generada con \`pnpm qa:seed\` desde supabase/seed.sql.
-- No editar a mano: cambia supabase/seed.sql o scripts/qa/seed-qa.mjs y regenera.
-- Para una base nueva, después de las migraciones. Las personas las registra el responsable SST en el panel; los admins,
-- \`pnpm admin:crear -- --ambiente qa --email <correo>\`.

-- En una base en uso se detiene sin cambiar nada.
do $$
begin
  if exists (select 1 from public.trabajadores) then
    raise exception 'seed-qa: ya hay personas registradas; esta semilla es solo para una base nueva.';
  end if;
end;
$$;
`;

function reemplazar(sql, de, a) {
  if (!sql.includes(de)) throw new Error(`seed.sql cambió: no se encontró «${de.slice(0, 60)}»`);
  return sql.replace(de, () => a);
}

function quitarBloque(sql, [desde, hasta, reemplazo]) {
  const inicio = sql.indexOf(desde);
  const fin = inicio < 0 ? -1 : sql.indexOf(hasta, inicio);
  if (fin < 0) throw new Error(`seed.sql cambió: no se encontró el bloque «${desde.slice(0, 60)}»`);
  return sql.slice(0, inicio) + reemplazo + sql.slice(fin);
}

let sql = reemplazar(readFileSync(ORIGEN, 'utf8'), EMPRESA_DEV, EMPRESA_QA);
for (const bloque of BLOQUES_DE_PERSONAS) sql = quitarBloque(sql, bloque);
sql = sql
  .replace(/^-- Datos de prueba \(solo entorno dev\).*\n-- No es una migración.*\n/, '')
  .replace(/(-- Programa propio \("Ingreso de contratistas"; sus actividades las agrega 0013\)).*\n.*\n/, '$1.\n')
  .replace(/-- ── Administrador de prueba[\s\S]*$/, '');

if (/insert into public\.(trabajadores|empresas_contratistas|intentos|contratista_requisitos|admins)\b|'DEMO'/.test(sql)) {
  throw new Error('La semilla de QA no debe crear personas, admins ni la empresa DEMO: revisa los bloques de seed.sql.');
}
writeFileSync(DESTINO, `${ENCABEZADO}\n${sql.trim()}\n`);
console.log('✓ supabase/seed-qa.sql (Volador, sin personas)');
