-- 0036 · Documentos del contratista: certificado de afiliación ARL y concepto de aptitud médica laboral.
--
-- 1. Requisitos `arl_afiliacion` y `aptitud_medica`. La lista de valores de un CHECK no se puede ampliar: se reemplaza
--    por la misma lista con los nuevos. No se borra ninguna tabla, columna ni fila.
-- 2. `contratista_archivos.metadatos` (datos del soporte) y `contratista_requisitos.sensible` (dato de salud).
-- 3. "Seguridad social / ARL" pasa a llamarse "Seguridad social"; sus soportes siguen en ese requisito.
-- 4. Los dos documentos, obligatorios, en las versiones del programa de contratistas en uso: el borrador, la publicada y
--    las que tienen personas inscritas. Es una exigencia para todos, también para quien ya empezó con otra versión.
-- 5. Aviso en la bandeja de los contratistas que ya tenían sus documentos aprobados. Los certificados no se tocan.
--
-- Los archivos de aptitud médica van al mismo bucket privado `contratistas`, bajo el prefijo `sensibles/`.
-- Sale junto con el Worker: el anterior no reconoce los requisitos ni el aviso nuevos.

-- ── 1. Valores permitidos ────────────────────────────────────────────────────────────────────────────────────
alter table public.actividades drop constraint if exists actividades_documento_requisito;
alter table public.actividades add constraint actividades_documento_requisito check (
  tipo <> 'documento'
  or config ->> 'requisito' in ('cedula', 'seguridad_social', 'arl_afiliacion', 'aptitud_medica', 'entrega_epp',
                                'induccion_empresa', 'vacunas')
);

alter table public.contratista_requisitos drop constraint if exists contratista_requisitos_requisito_check;
alter table public.contratista_requisitos add constraint contratista_requisitos_requisito_check check (requisito in (
  'cedula', 'seguridad_social', 'arl_afiliacion', 'aptitud_medica', 'entrega_epp', 'induccion_empresa',
  'vacuna_tetano', 'vacuna_hepatitis_b', 'vacuna_fiebre_amarilla'));

alter table public.contratista_archivos drop constraint if exists contratista_archivos_requisito_check;
alter table public.contratista_archivos add constraint contratista_archivos_requisito_check check (requisito in (
  'cedula', 'seguridad_social', 'arl_afiliacion', 'aptitud_medica', 'entrega_epp', 'induccion_empresa',
  'vacuna_tetano', 'vacuna_hepatitis_b', 'vacuna_fiebre_amarilla'));

-- Incluye `asistencia_refuerzo` (0034).
alter table public.notificaciones drop constraint if exists notificaciones_evento_check;
alter table public.notificaciones add constraint notificaciones_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido', 'formato_firmado',
  'inscripcion_estancada', 'reporte_condicion_nuevo', 'certificado_por_vencer', 'certificado_vencido',
  'certificado_sin_imagen', 'asistencia_refuerzo', 'aptitud_medica_restriccion'));

alter table public.avisos_trabajador drop constraint if exists avisos_trabajador_evento_check;
alter table public.avisos_trabajador add constraint avisos_trabajador_evento_check check (evento in (
  'recordatorio_pendientes', 'certificado_por_vencer', 'certificado_vencido', 'plazo_por_vencer', 'plazo_vencido',
  'documentos_nuevos'));

-- ── 2. Datos del soporte y marca de dato sensible ────────────────────────────────────────────────────────────
alter table public.contratista_archivos add column if not exists metadatos jsonb not null default '{}'::jsonb;
alter table public.contratista_requisitos add column if not exists sensible boolean not null default false;

comment on column public.contratista_archivos.metadatos is
  'ARL: clase_riesgo (1-5) y fecha_expedicion. Aptitud médica: fecha_examen, tipo_examen, concepto y autorizacion {version, fecha}. Dato de salud: solo lo abre el rol sst.';
comment on column public.contratista_requisitos.sensible is
  'Dato de salud (Ley 1581): archivo y concepto solo para el rol sst, con auditoría. Obligatorio en aptitud_medica.';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'contratista_requisitos_sensible' and conrelid = 'public.contratista_requisitos'::regclass
  ) then
    alter table public.contratista_requisitos add constraint contratista_requisitos_sensible
      check (requisito <> 'aptitud_medica' or sensible);
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'contratista_archivos_metadatos' and conrelid = 'public.contratista_archivos'::regclass
  ) then
    -- `coalesce`: un dato que falta da null, y un CHECK con null se daría por bueno.
    alter table public.contratista_archivos add constraint contratista_archivos_metadatos check (
      jsonb_typeof(metadatos) = 'object'
      and (
        requisito <> 'arl_afiliacion'
        or coalesce(
          metadatos -> 'clase_riesgo' in ('1'::jsonb, '2'::jsonb, '3'::jsonb, '4'::jsonb, '5'::jsonb)
          and metadatos ->> 'fecha_expedicion' ~ '^\d{4}-\d{2}-\d{2}$', false)
      )
      and (
        requisito <> 'aptitud_medica'
        or coalesce(
          metadatos ->> 'fecha_examen' ~ '^\d{4}-\d{2}-\d{2}$'
          and metadatos ->> 'tipo_examen' in ('ingreso', 'periodico', 'post_incapacidad', 'retiro')
          and metadatos ->> 'concepto' in ('apto', 'apto_con_recomendaciones', 'aplazado', 'no_apto')
          and metadatos #>> '{autorizacion,version}' <> ''
          and metadatos #>> '{autorizacion,fecha}' <> '', false)
      )
    );
  end if;
end;
$$;

-- ── 3 y 4. Etiqueta y documentos nuevos en las versiones en uso ──────────────────────────────────────────────
do $$
declare
  v_programa record;
  v_nuevo    record;
  v_seccion  uuid;
  v_orden    integer;
  v_clave    uuid;
begin
  for v_programa in
    select p.id, p.empresa_id
    from public.programas p
    where p.audiencia = 'contratista'
      and (p.estado in ('borrador', 'publicado')
           or exists (select 1 from public.programa_inscripciones i where i.programa_id = p.id))
    order by p.empresa_id, p.version
  loop
    -- Solo el título original: uno que el responsable SST haya cambiado se respeta.
    update public.actividades a
    set titulo = 'Seguridad social'
    from public.secciones s
    where s.id = a.seccion_id and s.programa_id = v_programa.id
      and a.tipo = 'documento' and a.config ->> 'requisito' = 'seguridad_social'
      and a.titulo = 'Seguridad social / ARL';

    for v_nuevo in
      select * from (values
        (1, 'arl_afiliacion', 'seguridad_social', 'Certificado de afiliación ARL',
         'Certificado de tu ARL con la clase de riesgo y la fecha de expedición.', 30),
        (2, 'aptitud_medica', 'arl_afiliacion', 'Concepto de aptitud médica laboral',
         'Solo el certificado de aptitud que te entregó el médico, sin historia clínica ni exámenes.', 365)
      ) as n (paso, requisito, despues_de, titulo, descripcion, vigencia_dias)
      order by paso
    loop
      continue when exists (
        select 1 from public.actividades a join public.secciones s on s.id = a.seccion_id
        where s.programa_id = v_programa.id and a.tipo = 'documento' and a.config ->> 'requisito' = v_nuevo.requisito
      );

      -- Detrás del documento que le precede; si la versión no lo tiene, al final de la sección de documentos.
      v_seccion := null;
      select a.seccion_id, a.orden into v_seccion, v_orden
      from public.actividades a join public.secciones s on s.id = a.seccion_id
      where s.programa_id = v_programa.id and a.tipo = 'documento'
      order by (a.config ->> 'requisito' = v_nuevo.despues_de) desc, s.orden desc, a.orden desc
      limit 1;
      continue when v_seccion is null;

      -- unique (seccion_id, orden) no es diferible: se abre el hueco pasando por órdenes libres.
      update public.actividades set orden = orden + 10000 where seccion_id = v_seccion and orden > v_orden;
      update public.actividades set orden = orden - 9999 where seccion_id = v_seccion and orden > 10000;

      -- La misma clave en todas las versiones de la empresa: es la misma actividad.
      select a.clave into v_clave
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      join public.programas p on p.id = s.programa_id
      where p.empresa_id = v_programa.empresa_id and p.audiencia = 'contratista'
        and a.tipo = 'documento' and a.config ->> 'requisito' = v_nuevo.requisito
      limit 1;

      insert into public.actividades (seccion_id, tipo, titulo, descripcion, orden, obligatoria, config, clave)
      values (
        v_seccion, 'documento', v_nuevo.titulo, v_nuevo.descripcion, v_orden + 1, true,
        jsonb_build_object('requisito', v_nuevo.requisito, 'vigencia_dias', v_nuevo.vigencia_dias, 'permite_no_posee', false),
        coalesce(v_clave, gen_random_uuid())
      )
      on conflict do nothing;
    end loop;
  end loop;
end;
$$;

-- ── 5. Aviso a quien ya tenía todo aprobado ──────────────────────────────────────────────────────────────────
with personas as (
  select t.id, t.empresa_id,
    coalesce(
      (select i.programa_id from public.programa_inscripciones i
       where i.trabajador_id = t.id and i.audiencia = 'contratista' order by i.ciclo desc limit 1),
      (select p.id from public.programas p
       where p.empresa_id = t.empresa_id and p.audiencia = 'contratista' and p.estado = 'publicado')
    ) as programa_id
  from public.trabajadores t
  where t.tipo = 'Contratista' and t.vigente
),
hoy as (select (now() at time zone 'America/Bogota')::date as dia),
-- Lo que se pedía antes de esta migración (el esquema de vacunación son varios requisitos).
exigidos as (
  select pe.id as trabajador_id, r.requisito
  from personas pe
  join public.secciones s on s.programa_id = pe.programa_id
  join public.actividades a on a.seccion_id = s.id and a.tipo = 'documento'
  cross join lateral (
    select a.config ->> 'requisito' as requisito where a.config ->> 'requisito' <> 'vacunas'
    union all
    select jsonb_object_keys(
      case when jsonb_typeof(a.config -> 'dosis') = 'object' then a.config -> 'dosis'
           else '{"vacuna_tetano": 3, "vacuna_hepatitis_b": 3, "vacuna_fiebre_amarilla": 1}'::jsonb end
    ) where a.config ->> 'requisito' = 'vacunas'
  ) r
  where r.requisito not in ('arl_afiliacion', 'aptitud_medica')
),
aprobados as (
  select e.trabajador_id
  from exigidos e
  left join public.contratista_requisitos c on c.trabajador_id = e.trabajador_id and c.requisito = e.requisito
  group by e.trabajador_id
  having bool_and(coalesce(
    (c.estado = 'aprobado' and (c.fecha_vigencia is null or c.fecha_vigencia >= (select dia from hoy)))
    or (c.estado = 'no_posee' and c.novedad_aceptada_at is not null), false))
  union
  select c.trabajador_id
  from public.certificados c
  join public.programas p on p.id = c.programa_id and p.audiencia = 'contratista'
  where not c.revocado and c.archivado_at is null and c.vence_el >= (select dia from hoy)
)
insert into public.avisos_trabajador (empresa_id, trabajador_id, evento, clave, dia, titulo, mensaje, enlace)
select pe.empresa_id, pe.id, 'documentos_nuevos', 'documentos_nuevos:0036', (select dia from hoy),
  'Tienes documentos pendientes',
  'Ahora también debes subir el certificado de afiliación ARL y el concepto de aptitud médica laboral. Lo que ya te aprobaron sigue igual.',
  '/contratistas'
from personas pe
join aprobados a on a.trabajador_id = pe.id
on conflict (trabajador_id, clave) do nothing;

-- ── Seguridad (igual que las anteriores) ─────────────────────────────────────────────────────────────────────
grant select, insert, update, delete on all tables in schema public to service_role;
