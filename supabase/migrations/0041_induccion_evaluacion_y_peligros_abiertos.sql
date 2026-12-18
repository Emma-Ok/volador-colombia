-- 0041 · Inducción de trabajadores y contratistas: evaluación real y peligros con preguntas abiertas.
--
-- 1. `identificaciones_peligros.respuestas` (las 3 respuestas abiertas) y `datos_persona` (snapshot de los datos
--    precargados al enviar). Nulos en las identificaciones del catálogo GTC 45 (v3): nada existente cambia.
-- 2. `peligros_modo` ('abierta') en la actividad del borrador de la audiencia `induccion`. Sin la clave, el modo es
--    'catalogo' (todo lo existente). No toca versiones publicadas.
-- 3. Las 5 preguntas de la evaluación del borrador de la inducción (20 puntos c/u; aprueba con 80 = 4 de 5; 20
--    intentos, el tope del motor; orden fijo, opciones barajadas por persona en el backend). Solo si el borrador de
--    la evaluación aún no tiene preguntas: repetir la migración no duplica ni pisa ediciones.
-- No publica nada ni asigna a nadie.

alter table public.identificaciones_peligros
  add column if not exists respuestas    jsonb check (respuestas is null or jsonb_typeof(respuestas) = 'object'),
  add column if not exists datos_persona jsonb check (datos_persona is null or jsonb_typeof(datos_persona) = 'object');

do $$
declare
  c_titulo constant text := 'Tu trabajo tiene riesgos.';
  v_empresa uuid;
  v_curso uuid;
  v_version uuid;
  v_pregunta uuid;
  v_p jsonb;
  v_o jsonb;
  v_i integer;
  v_j integer;
  c_preguntas constant jsonb := $json$[
    {"enunciado": "¿Cuál es la diferencia correcta entre peligro y riesgo?", "opciones": [
      {"texto": "El peligro es el daño ocurrido; el riesgo es la situación que lo causó.", "correcta": false},
      {"texto": "El peligro es la situación que puede hacerte daño; el riesgo es qué tan probable es que ese daño ocurra.", "correcta": true},
      {"texto": "Son sinónimos: ambos se refieren a situaciones inseguras.", "correcta": false},
      {"texto": "El peligro aplica solo a condiciones físicas; el riesgo, a condiciones psicosociales.", "correcta": false}]},
    {"enunciado": "¿Por qué el trabajador con más años de experiencia puede tener mayor probabilidad de accidentarse?", "opciones": [
      {"texto": "Porque con el tiempo pierde habilidades técnicas.", "correcta": false},
      {"texto": "Porque la empresa deja de capacitarlo.", "correcta": false},
      {"texto": "Porque la exposición repetida sin consecuencias genera una percepción falsa de seguridad que baja la guardia progresivamente.", "correcta": true},
      {"texto": "Porque los equipos que usa son más antiguos.", "correcta": false}]},
    {"enunciado": "¿Cuál descripción de un peligro es realmente útil para la gestión del riesgo?", "opciones": [
      {"texto": "«Hay riesgo de caída en el área.»", "correcta": false},
      {"texto": "«El piso se moja al cierre en despacho; con más afán y tráfico, hay mayor riesgo de resbalón para operarios y visitantes.»", "correcta": true},
      {"texto": "«Las condiciones no son óptimas en algunas zonas.»", "correcta": false},
      {"texto": "«Existe un peligro biomecánico en mi puesto.»", "correcta": false}]},
    {"enunciado": "¿Qué es un casi accidente y por qué es importante reportarlo?", "opciones": [
      {"texto": "Un accidente menor sin atención médica.", "correcta": false},
      {"texto": "Una situación que pudo salir gravemente mal aunque nadie se lesionó; reportarlo puede evitar consecuencias irreversibles.", "correcta": true},
      {"texto": "Un término administrativo que solo aplica al equipo de SST.", "correcta": false},
      {"texto": "Un accidente leve sin incapacidad.", "correcta": false}]},
    {"enunciado": "¿Qué categoría de peligros incluye la presión constante, el maltrato, las jornadas excesivas y el agotamiento emocional sostenido?", "opciones": [
      {"texto": "Biomecánicos.", "correcta": false},
      {"texto": "Físicos.", "correcta": false},
      {"texto": "Psicosociales.", "correcta": true},
      {"texto": "Condiciones de seguridad.", "correcta": false}]}
  ]$json$;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;

  select p.id into v_curso from (
    select c.id from public.cursos c
    join public.actividades a on a.curso_id = c.id
    join public.secciones s on s.id = a.seccion_id
    join public.programas pr on pr.id = s.programa_id
    where c.empresa_id = v_empresa and c.titulo = c_titulo and pr.audiencia = 'induccion'
    limit 1
  ) p;
  if v_curso is null then return; end if;

  select v.id into v_version from public.evaluacion_versiones v where v.curso_id = v_curso and v.estado = 'borrador';
  if v_version is null then return; end if;
  if exists (select 1 from public.preguntas q where q.version_id = v_version) then return; end if;

  update public.evaluacion_versiones
     set preguntas_por_intento = 5, nota_minima = 80, modo_nota = 'puntaje', max_intentos = 20, orden_fijo = true,
         updated_at = now()
   where id = v_version;

  v_i := 0;
  for v_p in select * from jsonb_array_elements(c_preguntas) loop
    v_i := v_i + 1;
    insert into public.preguntas (curso_id, version_id, orden, enunciado, tipo, califica, puntos, es_prueba)
    values (v_curso, v_version, v_i, v_p ->> 'enunciado', 'unica', true, 20, false)
    returning id into v_pregunta;
    v_j := 0;
    for v_o in select * from jsonb_array_elements(v_p -> 'opciones') loop
      v_j := v_j + 1;
      insert into public.opciones (pregunta_id, texto, es_correcta, orden)
      values (v_pregunta, v_o ->> 'texto', (v_o ->> 'correcta')::boolean, v_j);
    end loop;
  end loop;
end $$;

-- Modo de la identificación de peligros de la inducción (borrador): preguntas abiertas, sin catálogo GTC 45.
update public.actividades a
   set config = a.config || '{"peligros_modo": "abierta"}'::jsonb
  from public.secciones s, public.programas p
 where s.id = a.seccion_id and p.id = s.programa_id
   and p.audiencia = 'induccion' and p.estado = 'borrador'
   and a.tipo = 'modulo' and coalesce((a.config ->> 'peligros')::boolean, false)
   and not (a.config ? 'peligros_modo');

grant select, insert, update, delete on all tables in schema public to service_role;

-- ── Panel: resumen y filtro de la inducción ──────────────────────────────────────────────────────────────────
-- Asignadas = personas vigentes inscritas en su ciclo actual; completadas = con certificado IND vigente (no
-- revocado, no archivado, sin vencer) de ese ciclo. Solo cuenta a la inducción: v3 y contratistas no se mezclan.
-- `p_incluir_prueba` (interruptor «Incluir personas de prueba», solo rol sst): suma también a las activas de prueba.
drop function if exists public.admin_resumen_induccion(uuid);
create or replace function public.admin_resumen_induccion(p_empresa_id uuid, p_incluir_prueba boolean default false)
returns table (asignadas bigint, completadas bigint, pendientes bigint)
language sql
stable
set search_path = ''
as $$
  with ins as (
    select i.trabajador_id, i.programa_id, t.ciclo
    from public.programa_inscripciones i
    join public.trabajadores t on t.id = i.trabajador_id and t.empresa_id = p_empresa_id
      and (t.vigente or (coalesce(p_incluir_prueba, false) and t.estado = 'activo'))
    where i.audiencia = 'induccion' and i.ciclo = t.ciclo
  ),
  comp as (
    select distinct i.trabajador_id
    from ins i
    join public.certificados c on c.trabajador_id = i.trabajador_id and c.programa_id = i.programa_id and c.ciclo = i.ciclo
    where not c.revocado and c.archivado_at is null
      and (c.vence_el is null or c.vence_el >= (now() at time zone 'America/Bogota')::date)
  )
  select (select count(*) from ins), (select count(*) from comp), (select count(*) from ins) - (select count(*) from comp)
$$;

-- Lista del panel con el filtro «Programa»: misma función de la 0033 y un parámetro más (`p_induccion`:
-- asignada | sin_asignar | pendiente | completada). Reemplaza la firma anterior (el filtro no cabe en ella).
drop function if exists public.admin_listar_personas_ciclo(uuid, uuid, uuid, text, text, text, integer, integer, boolean, text);
drop function if exists public.admin_listar_personas_ciclo(uuid, uuid, uuid, text, text, text, integer, integer, boolean, text, text);
create or replace function public.admin_listar_personas_ciclo(
  p_empresa_id             uuid,
  p_programa_trabajadores  uuid,
  p_programa_contratistas  uuid,
  p_buscar                 text default null,
  p_estado                 text default null,
  p_tipo                   text default null,
  p_limite                 integer default null,
  p_offset                 integer default 0,
  p_formatos_pendientes    boolean default false,
  p_situacion              text default null,
  p_induccion              text default null,
  p_incluir_prueba         boolean default false
)
returns table (
  trabajador_id           uuid,
  cedula                  text,
  nombre                  text,
  cargo                   text,
  tipo                    text,
  empresa_contratista     text,
  registrado_at           timestamptz,
  sin_fecha_expedicion    boolean,
  programa_id             uuid,
  actividades_completadas integer,
  actividades_total       integer,
  porcentaje_video        numeric,
  video_completado        boolean,
  intentos_usados         integer,
  mejor_puntaje           integer,
  total_preguntas         integer,
  peligros                boolean,
  certificado_codigo      text,
  certificado_fecha       text,
  certificado_revocado    boolean,
  estado                  text,
  ciclo                   integer,
  certificado_vence_el    date,
  por_vencer              boolean,
  situacion               text,
  fecha_retiro            date,
  motivo_retiro           text,
  es_prueba               boolean,
  total                   bigint
)
language sql
stable
set search_path = ''
as $$
  with plazos as (
    select p.trabajador_id, p.estado
    from public.plazo_personas(p_empresa_id, (now() at time zone 'America/Bogota')::date) p
    where p_estado in ('plazo_por_vencer', 'plazo_vencido')
  ),
  induccion as (
    -- Estado de la inducción de cada persona en su ciclo actual (solo si se filtra por ella).
    select t.id as trabajador_id,
           exists (select 1 from public.programa_inscripciones i
                   where i.trabajador_id = t.id and i.audiencia = 'induccion' and i.ciclo = t.ciclo) as asignada,
           exists (select 1 from public.certificados c
                   join public.programas px on px.id = c.programa_id and px.audiencia = 'induccion'
                   where c.trabajador_id = t.id and c.ciclo = t.ciclo and not c.revocado and c.archivado_at is null
                     and (c.vence_el is null or c.vence_el >= (now() at time zone 'America/Bogota')::date)) as completada
    from public.trabajadores t
    where t.empresa_id = p_empresa_id and p_induccion is not null
  )
  select e.*, t.estado, t.fecha_retiro, t.motivo_retiro, t.es_prueba, count(*) over () as total
  from public.admin_personas_ciclo(p_empresa_id, p_programa_trabajadores, p_programa_contratistas) e
  join public.trabajadores t on t.id = e.trabajador_id
  left join plazos pz on pz.trabajador_id = e.trabajador_id
  left join induccion ind on ind.trabajador_id = e.trabajador_id
  where case p_situacion
          when 'retirados' then t.estado = 'retirado'
          when 'prueba' then t.es_prueba
          else (t.vigente or (coalesce(p_incluir_prueba, false) and t.estado = 'activo'))
        end
    and (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
    and (p_estado is null or (case p_estado
          when 'por_vencer' then e.por_vencer
          when 'plazo_por_vencer' then pz.estado is not distinct from 'por_vencer'
          when 'plazo_vencido' then pz.estado is not distinct from 'vencido'
          else e.estado = p_estado
        end))
    and (p_tipo is null or e.tipo = p_tipo)
    and (p_induccion is null or (case p_induccion
          when 'asignada' then coalesce(ind.asignada, false)
          when 'sin_asignar' then not coalesce(ind.asignada, false)
          when 'completada' then coalesce(ind.completada, false)
          when 'pendiente' then coalesce(ind.asignada, false) and not coalesce(ind.completada, false)
          else true
        end))
    and (not coalesce(p_formatos_pendientes, false) or exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = e.programa_id
        and a.formato_id is not null
        and not exists (
          select 1 from public.formatos_respuestas r
          where r.trabajador_id = e.trabajador_id and r.formato_id = a.formato_id and r.ciclo >= t.ciclo_formatos
        )
    ))
  order by lower(e.nombre), e.cedula
  limit p_limite
  offset coalesce(p_offset, 0)
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'admin_resumen_induccion(uuid, boolean)',
    'admin_listar_personas_ciclo(uuid, uuid, uuid, text, text, text, integer, integer, boolean, text, text, boolean)'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;

-- ── Plazo de la inducción: mismos avisos que los demás programas ─────────────────────────────────────────────
-- `plazo_personas` (0033) solo mira el programa de la audiencia de la persona. La inducción va en una función
-- aparte para no duplicar filas en la lista del panel ni en los conteos de v3 y contratistas; la tarea diaria
-- (`tareas_plazos`) junta las dos. La clave del aviso sigue siendo `<evento>:<audiencia>:<ciclo>`.
create or replace function public.plazo_induccion(p_empresa_id uuid, p_hoy date)
returns table (trabajador_id uuid, audiencia text, ciclo integer, fecha_limite date, completado boolean, estado text, dias_restantes integer)
language sql
stable
set search_path = ''
as $$
  with aviso as (
    select coalesce((select a.aviso_dias_antes from public.empresa_ajustes a where a.empresa_id = p_empresa_id), 3) as dias
  )
  select t.id, i.audiencia, i.ciclo, i.fecha_limite, c.completado,
    case
      when c.completado then 'completado'
      when i.fecha_limite is null then 'sin_plazo'
      when p_hoy > i.fecha_limite then 'vencido'
      when i.fecha_limite - p_hoy <= aviso.dias then 'por_vencer'
      else 'en_tiempo'
    end,
    i.fecha_limite - p_hoy
  from public.trabajadores t
  join public.programa_inscripciones i on i.trabajador_id = t.id and i.ciclo = t.ciclo and i.audiencia = 'induccion'
  cross join aviso
  cross join lateral (
    select not exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = i.programa_id and a.obligatoria
        and not exists (
          select 1 from public.progreso_actividad pa
          where pa.trabajador_id = t.id and pa.actividad_id = a.id and pa.ciclo = t.ciclo and pa.estado = 'completada'
        )
    ) as completado
  ) c
  where t.empresa_id = p_empresa_id
$$;

create or replace function public.tareas_plazos(p_empresa_id uuid, p_hoy date)
returns table (trabajador_id uuid, nombre text, sede text, tipo text, audiencia text, ciclo integer, programa text,
               fecha_limite date, dias_restantes integer, vencido boolean)
language sql
stable
set search_path = ''
as $$
  select t.id, t.nombre, t.sede, t.tipo, p.audiencia, p.ciclo, concat_ws(' · ', pr.nombre, pr.proyecto),
         p.fecha_limite, p.dias_restantes, p.estado = 'vencido'
  from (
    select * from public.plazo_personas(p_empresa_id, p_hoy)
    union all
    select * from public.plazo_induccion(p_empresa_id, p_hoy)
  ) p
  join public.trabajadores t on t.id = p.trabajador_id and t.vigente
  join public.programa_inscripciones i on i.trabajador_id = p.trabajador_id and i.audiencia = p.audiencia and i.ciclo = p.ciclo
  join public.programas pr on pr.id = i.programa_id
  where p.estado in ('por_vencer', 'vencido')
    and not exists (
      select 1 from public.avisos_trabajador a
      where a.trabajador_id = t.id
        and a.clave = case when p.estado = 'vencido' then 'plazo_vencido:' else 'plazo_por_vencer:' end
                      || p.audiencia || ':' || p.ciclo
    )
  order by t.id
$$;

revoke all on function public.plazo_induccion(uuid, date) from public, anon, authenticated;
grant execute on function public.plazo_induccion(uuid, date) to service_role;
revoke all on function public.tareas_plazos(uuid, date) from public, anon, authenticated;
grant execute on function public.tareas_plazos(uuid, date) to service_role;

-- ── Recordatorios de pendientes: también la inducción ────────────────────────────────────────────────────────
-- Misma regla que `tareas_recordatorios` (0032: `p_dias` o más sin avanzar, se repite cada `p_cada` días y un avance
-- reinicia la cuenta), pero para quien está inscrito en la inducción en su ciclo actual y no la completó. Función
-- aparte (la firma de la anterior no cambia: el Worker que está en QA la sigue llamando igual). Solo el aviso a la
-- persona y la campana del panel: ningún correo nuevo. Cada programa lleva su propia clave de aviso, así un
-- recordatorio del programa principal no tapa el de la inducción ni al revés.
create or replace function public.tareas_recordatorios_induccion(p_empresa_id uuid, p_hoy date, p_dias integer, p_cada integer)
returns table (trabajador_id uuid, nombre text, sede text, tipo text, programa text, dias integer)
language sql
stable
set search_path = ''
as $$
  with personas as (
    select t.id, t.nombre, t.sede, t.tipo, t.ciclo, i.programa_id,
      greatest(
        t.created_at,
        i.created_at,
        (select max(x.updated_at) from public.progreso_actividad x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.updated_at) from public.progreso_video x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(greatest(x.iniciado_at, x.finalizado_at)) from public.intentos x
         where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.created_at) from public.identificaciones_peligros x where x.trabajador_id = t.id and x.ciclo = t.ciclo)
      ) as ultimo_avance
    from public.trabajadores t
    join public.programa_inscripciones i on i.trabajador_id = t.id and i.ciclo = t.ciclo and i.audiencia = 'induccion'
    where t.empresa_id = p_empresa_id and t.vigente
  )
  select x.id, x.nombre, x.sede, x.tipo, concat_ws(' · ', p.nombre, p.proyecto),
         p_hoy - (x.ultimo_avance at time zone 'America/Bogota')::date
  from personas x
  join public.programas p on p.id = x.programa_id
  where p_hoy - (x.ultimo_avance at time zone 'America/Bogota')::date >= p_dias
    and exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = x.programa_id and a.obligatoria
        and not exists (
          select 1 from public.progreso_actividad pa
          where pa.trabajador_id = x.id and pa.actividad_id = a.id and pa.ciclo = x.ciclo and pa.estado = 'completada'
        )
    )
    and not exists (
      select 1 from public.avisos_trabajador v
      where v.trabajador_id = x.id and v.evento = 'recordatorio_pendientes' and v.clave like 'recordatorio_pendientes:induccion:%'
        and v.creado_en > x.ultimo_avance and v.dia > p_hoy - p_cada
    )
  order by x.id
$$;

-- El recordatorio del programa principal ignora los avisos de la inducción (misma función de la 0032, una condición más).
create or replace function public.tareas_recordatorios(p_empresa_id uuid, p_hoy date, p_dias integer, p_cada integer)
returns table (trabajador_id uuid, nombre text, sede text, tipo text, programa text, dias integer)
language sql
stable
set search_path = ''
as $$
  with publicados as (
    select
      (select p.id from public.programas p
       where p.empresa_id = p_empresa_id and p.audiencia = 'trabajador' and p.estado = 'publicado') as trabajadores,
      (select p.id from public.programas p
       where p.empresa_id = p_empresa_id and p.audiencia = 'contratista' and p.estado = 'publicado') as contratistas
  ),
  personas as (
    select t.id, t.nombre, t.sede, t.tipo, t.ciclo, e.programa_id,
      greatest(
        t.created_at,
        (select max(x.created_at) from public.programa_inscripciones x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.updated_at) from public.progreso_actividad x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.updated_at) from public.progreso_video x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(greatest(x.iniciado_at, x.finalizado_at)) from public.intentos x
         where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.created_at) from public.identificaciones_peligros x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.enviado_at) from public.formatos_respuestas x where x.trabajador_id = t.id and x.ciclo = t.ciclo),
        (select max(x.updated_at) from public.contratista_requisitos x where x.trabajador_id = t.id)
      ) as ultimo_avance
    from publicados
    cross join lateral public.admin_personas_ciclo(p_empresa_id, publicados.trabajadores, publicados.contratistas) e
    join public.trabajadores t on t.id = e.trabajador_id and t.vigente
    where e.estado <> 'completado' and e.programa_id is not null
  )
  select x.id, x.nombre, x.sede, x.tipo, concat_ws(' · ', p.nombre, p.proyecto),
         p_hoy - (x.ultimo_avance at time zone 'America/Bogota')::date
  from personas x
  join public.programas p on p.id = x.programa_id
  where p_hoy - (x.ultimo_avance at time zone 'America/Bogota')::date >= p_dias
    and exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = x.programa_id and a.obligatoria
        and not exists (
          select 1 from public.progreso_actividad pa
          where pa.trabajador_id = x.id and pa.actividad_id = a.id and pa.ciclo = x.ciclo and pa.estado = 'completada'
        )
    )
    and not exists (
      select 1 from public.avisos_trabajador v
      where v.trabajador_id = x.id and v.evento = 'recordatorio_pendientes' and v.clave not like 'recordatorio_pendientes:induccion:%'
        and v.creado_en > x.ultimo_avance and v.dia > p_hoy - p_cada
    )
  order by x.id
$$;

revoke all on function public.tareas_recordatorios_induccion(uuid, date, integer, integer) from public, anon, authenticated;
grant execute on function public.tareas_recordatorios_induccion(uuid, date, integer, integer) to service_role;
revoke all on function public.tareas_recordatorios(uuid, date, integer, integer) from public, anon, authenticated;
grant execute on function public.tareas_recordatorios(uuid, date, integer, integer) to service_role;

-- ── Código del certificado IND- ──────────────────────────────────────────────────────────────────────────────
-- La restricción original solo aceptaba `VC-<año>-<8 caracteres>`. El certificado de la inducción lleva un consecutivo
-- sin huecos (`IND-0001`, `certificado_emitir_consecutivo`, 0040) y ese INSERT la violaba. Misma restricción con la
-- forma nueva; los certificados existentes (VC-) siguen cumpliéndola y el trigger de inmutabilidad no cambia.
alter table public.certificados drop constraint if exists certificados_codigo_check;
alter table public.certificados
  add constraint certificados_codigo_check
  check (codigo ~ '^(VC-[0-9]{4}-[A-HJ-NP-Z2-9]{8}|IND-[0-9]{4,9})$');

-- ── Aviso al panel: `induccion_completada` ───────────────────────────────────────────────────────────────────
-- Cuando se emite un certificado IND-, los responsables SST (rol sst) reciben una notificación in-app con un enlace a la
-- sección de inducción de la ficha. Mismo sistema de reglas de la 0028 (se enciende y apaga desde la configuración), sin
-- correo. Se amplían las dos restricciones de evento (la lista de `notificaciones` es la de la 0036) y la regla por
-- defecto se crea encendida en todas las empresas; las que ya la tengan no cambian (`on conflict do nothing`).
alter table public.notificacion_reglas drop constraint if exists notificacion_reglas_evento_check;
alter table public.notificacion_reglas add constraint notificacion_reglas_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido', 'formato_firmado',
  'inscripcion_estancada', 'reporte_condicion_nuevo', 'certificado_por_vencer', 'certificado_vencido',
  'induccion_completada'));
alter table public.notificaciones drop constraint if exists notificaciones_evento_check;
alter table public.notificaciones add constraint notificaciones_evento_check check (evento in (
  'reporte_riesgo_nuevo', 'evaluacion_reprobada_max_intentos', 'certificado_emitido', 'formato_firmado',
  'inscripcion_estancada', 'reporte_condicion_nuevo', 'certificado_por_vencer', 'certificado_vencido',
  'certificado_sin_imagen', 'asistencia_refuerzo', 'aptitud_medica_restriccion', 'induccion_completada'));

-- El enlace de la notificación admite un ancla (`/admin/trabajadores/<id>#induccion-titulo`): lleva a la sección de la
-- ficha. Misma regla de la 0028 (solo rutas internas del panel) más un `#fragmento` opcional.
alter table public.notificaciones drop constraint if exists notificaciones_enlace_check;
alter table public.notificaciones add constraint notificaciones_enlace_check
  check (enlace is null or enlace ~ '^/admin(/[A-Za-z0-9/_-]*)?(#[A-Za-z0-9_-]+)?$');

-- Misma función de la 0032 con la regla nueva (no pisa las que ya existen). La llama el trigger de empresas nuevas.
create or replace function public.notificacion_reglas_por_defecto(p_empresa_id uuid)
returns void
language sql
set search_path = ''
as $$
  insert into public.notificacion_reglas (empresa_id, evento, activa, prioridad, titulo_plantilla, mensaje_plantilla, parametros)
  values
    (p_empresa_id, 'reporte_riesgo_nuevo', true, 'alta',
     'Nuevo reporte de peligros: {nombre}',
     '{nombre} ({sede}) registró la identificación de peligros de {curso}. Revísala en el consolidado de peligros.',
     '{}'::jsonb),
    (p_empresa_id, 'evaluacion_reprobada_max_intentos', true, 'alta',
     '{nombre} agotó los intentos de la evaluación',
     '{nombre} ({sede}) reprobó el último intento de la evaluación de {curso}. Debe volver a ver el video antes de repetirla.',
     '{}'::jsonb),
    (p_empresa_id, 'certificado_emitido', true, 'baja',
     'Certificado emitido: {nombre}',
     '{nombre} ({sede}) completó {programa} y recibió su certificado.',
     '{}'::jsonb),
    (p_empresa_id, 'formato_firmado', true, 'media',
     'Formato firmado: {formato}',
     '{nombre} ({sede}) firmó el formato {formato}.',
     '{}'::jsonb),
    (p_empresa_id, 'inscripcion_estancada', true, 'media',
     '{nombre} lleva {dias} días sin avanzar',
     '{nombre} ({sede}) no registra avance en {programa} desde hace {dias} días o más.',
     '{"dias": 7}'::jsonb),
    (p_empresa_id, 'reporte_condicion_nuevo', true, 'alta',
     'Nuevo reporte {consecutivo}: {tipo}',
     '{nombre} reportó {tipo} en {lugar} (categoría: {categoria}). Revísalo y asigna un responsable.',
     '{}'::jsonb),
    (p_empresa_id, 'certificado_por_vencer', true, 'media',
     'Certificado por vencer: {nombre}',
     'El certificado de {nombre} ({sede}) en {programa} vence el {vence}.',
     '{}'::jsonb),
    (p_empresa_id, 'certificado_vencido', true, 'alta',
     'Certificado vencido: {nombre}',
     'El certificado de {nombre} ({sede}) en {programa} venció el {vence}. Debe renovarlo.',
     '{}'::jsonb),
    (p_empresa_id, 'induccion_completada', true, 'baja',
     'Inducción general completada: {nombre}',
     '{nombre} completó la inducción general ({codigo}).',
     '{}'::jsonb)
  on conflict (empresa_id, evento) do nothing;
$$;
select public.notificacion_reglas_por_defecto(e.id) from public.empresas e;

grant select, insert, update, delete on all tables in schema public to service_role;
