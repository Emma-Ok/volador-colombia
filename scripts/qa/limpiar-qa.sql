-- Limpieza ÚNICA de la base de QA antes de las pruebas con usuarios reales de Volador.
-- NO es una migración: borra datos. No correr en dev ni en producción.
--
-- Ensayo:   pnpm exec supabase db query --remote -f scripts/qa/limpiar-qa.sql     (termina en ROLLBACK)
-- Aplicar:  lo mismo, con una copia que cambie el `rollback;` final por `commit;`
--
-- Protecciones:
-- - Solo actúa sobre la empresa de QA (por id) mientras su código siga siendo DEMO. En otra base, o si ya se aplicó, no
--   hace nada: repetirla con usuarios reales registrados no los borra.
-- - Si hay archivos en Storage, se detiene: borrar sus filas por SQL dejaría los archivos huérfanos. Se borran antes con
--   la API de Storage.
-- - Al final comprueba que no queden personas y que el contenido tenga las mismas filas; si no, falla y se revierte todo.
--
-- Inmutabilidad: el trigger de `certificados` solo impide UPDATE, así que no estorba. El de `formatos_respuestas` impide
-- también DELETE (un formato firmado es evidencia): se desactiva solo dentro de esta transacción. Es aceptable únicamente
-- en QA, porque aquí las personas son ficticias y sus firmas no prueban nada; en producción nunca.

begin;

create temp table limpieza_conteos (momento text, tabla text, filas bigint) on commit drop;

create function pg_temp.contar(p_momento text) returns void language plpgsql as $$
declare
  v_tabla text;
begin
  for v_tabla in
    select c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by 1
  loop
    execute format('insert into limpieza_conteos select %L, %L, count(*) from public.%I', p_momento, v_tabla, v_tabla);
  end loop;
  insert into limpieza_conteos select p_momento, 'storage.objects', count(*) from storage.objects;
end $$;

select pg_temp.contar('antes');

do $$
declare
  c_empresa constant uuid := '689e2f88-a13b-48dc-acbf-f9afc249bb77';
  -- Admins que se conservan: dos de Eliana y dos de Emmanuel (por id: los correos no van al repositorio).
  c_admins constant uuid[] := array[
    'ec81318b-2224-4af6-8f90-71949317c9c1', '24a18f88-c179-4650-b4a7-98244d04c391',
    '435bedc9-1b9d-485e-8724-38d338f21a82', 'a2f531e6-9512-4405-86ef-9174f6aeaf3d']::uuid[];
  c_autor constant uuid := 'ec81318b-2224-4af6-8f90-71949317c9c1';
  -- Datos reales de la empresa (salen en certificados y formatos).
  c_nit constant text := '900.495.326-4';
  c_responsable constant text := 'Eliana Bustamante Aguilar · Lic. SST 2022060030600';
  c_representante constant text := 'Wilson Escobar Castañeda';
  c_proyecto constant text := 'Proyecto Cobrasco';
  v_personas uuid[];
  v_diferencias text;
  v_tabla text;
begin
  perform 1 from public.empresas where id = c_empresa and codigo_acceso = 'DEMO' for update;
  if not found then
    raise notice 'Nada que hacer: no es la base de QA o la limpieza ya se aplicó.';
    return;
  end if;
  if exists (select 1 from storage.objects) then
    raise exception 'Hay archivos en Storage: bórralos primero con la API de Storage.';
  end if;

  select coalesce(array_agg(id), '{}') into v_personas from public.trabajadores where empresa_id = c_empresa;

  -- 1. Lo que cuelga de las personas, de las hojas hacia arriba.
  alter table public.formatos_respuestas disable trigger formatos_respuestas_inmutable;
  delete from public.formatos_respuestas where trabajador_id = any (v_personas);
  alter table public.formatos_respuestas enable trigger formatos_respuestas_inmutable;

  if to_regclass('public.reportes_condicion') is not null then -- migración 0029
    execute 'delete from public.reportes_condicion where trabajador_id = any ($1)' using v_personas;
  end if;
  delete from public.certificados where trabajador_id = any (v_personas);
  delete from public.respuestas where intento_id in (select id from public.intentos where trabajador_id = any (v_personas));
  delete from public.intentos where trabajador_id = any (v_personas);
  delete from public.identificaciones_peligros where trabajador_id = any (v_personas);
  delete from public.progreso_video where trabajador_id = any (v_personas);
  delete from public.progreso_actividad where trabajador_id = any (v_personas);
  delete from public.notificaciones where empresa_id = c_empresa;
  delete from public.login_eventos; -- ingresos de prueba; QA solo tiene esta empresa

  -- 2. Personas (en cascada: sesiones, inscripciones, asignaciones, requisitos y archivos) y contratistas de prueba.
  delete from public.trabajadores where id = any (v_personas);
  delete from public.empresas_contratistas where empresa_id = c_empresa;

  -- 3. Admins: si uno sobrante tuviera auditoría, la FK detiene todo en vez de perderla.
  delete from public.admins where not (id = any (c_admins));
  update public.admins set rol = 'sst', activo = true where id = any (c_admins) and (rol <> 'sst' or not activo);

  -- 4. La empresa pasa a ser Volador.
  update public.empresas
     set nombre = 'Volador Colombia S.A.S.', codigo_acceso = 'VOLADOR',
         nit = c_nit, responsable_sst = c_responsable, representante_legal = c_representante
   where id = c_empresa;
  update public.programas set proyecto = c_proyecto
   where empresa_id = c_empresa and proyecto = 'Proyecto Demo';
  update public.actividades set descripcion = replace(descripcion, 'Constructora Demo SAS', 'Volador Colombia')
   where descripcion like '%Constructora Demo SAS%';

  insert into public.audit_log (admin_id, empresa_id, accion, entidad, entidad_id, detalle)
  values (c_autor, c_empresa, 'qa_limpieza', 'empresas', c_empresa, jsonb_build_object(
    'motivo', 'Preparar QA para pruebas con usuarios reales',
    'script', 'scripts/qa/limpiar-qa.sql',
    'personas_borradas', cardinality(v_personas)::text,
    'antes', 'DEMO', 'despues', 'VOLADOR'));

  -- 5. Comprobaciones.
  perform pg_temp.contar('verificacion');
  select string_agg(a.tabla, ', ') into v_diferencias
  from limpieza_conteos a join limpieza_conteos d on d.tabla = a.tabla and d.momento = 'verificacion'
  where a.momento = 'antes' and a.filas <> d.filas
    and a.tabla in ('empresas', 'cursos', 'videos', 'evaluacion_versiones', 'preguntas', 'opciones', 'programas', 'secciones',
                    'actividades', 'formatos', 'peligros_catalogo', 'notificacion_reglas', 'reporte_categorias', 'empresa_ajustes');
  if v_diferencias is not null then
    raise exception 'La limpieza cambió contenido que debía conservar: %', v_diferencias;
  end if;
  foreach v_tabla in array array['trabajadores', 'intentos', 'certificados', 'formatos_respuestas', 'sesiones', 'programa_inscripciones'] loop
    if (select filas from limpieza_conteos where momento = 'verificacion' and tabla = v_tabla) <> 0 then
      raise exception 'Quedaron filas en %', v_tabla;
    end if;
  end loop;
  delete from limpieza_conteos where momento = 'verificacion';
end $$;

select pg_temp.contar('despues');

select a.tabla, a.filas as antes, d.filas as despues
from limpieza_conteos a
join limpieza_conteos d on d.tabla = a.tabla and d.momento = 'despues'
where a.momento = 'antes'
order by a.tabla;

rollback;
