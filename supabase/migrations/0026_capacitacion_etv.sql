-- 0026 · Capacitación "Prevención de enfermedades transmitidas por vectores" (ETV) en los dos programas.
--
-- Un módulo nuevo (video de Cloudflare Stream + evaluación) con el mismo modelo que los de 0008, 0015 y 0020:
-- 1. Curso por empresa (`cursos`, por título), con el video registrado en `videos` (estado `listo`, origen
--    `manual`, como 0020) y asignado en `cursos.video_id`. Duración 406 s: suma de los segmentos del manifiesto
--    HLS de Stream leída el 2026-12-09 (6 min 46 s). El reproductor propio no deja adelantar (`useVideoProgress`)
--    y el servidor exige el 95 % visto (`porcentaje_minimo`), igual que los demás módulos.
-- 2. Evaluación versionada (0016–0017, 0023–0024): borrador → 10 preguntas de opción única de 10 puntos (100) →
--    publicada. Aprueba con 80 puntos (`modo_nota = 'puntaje'`), 10 preguntas por intento, 3 intentos y el orden
--    de las preguntas fijo (las opciones se barajan). Las claves (`es_correcta`) solo las lee el backend.
-- 3. Programas: la versión publicada NO se edita. Por cada audiencia (`trabajador` y `contratista`) se crea un
--    borrador copia de la publicada (`contenido_borrador_programa`), se agrega el módulo al final y se publica
--    (`contenido_publicar_programa`): la anterior queda archivada y quien ya está inscrito en ella la termina con
--    su avance y su certificado intactos (`programa_inscripciones`); los nuevos entran a la versión con ETV.
--    Ubicación: al final de la última sección si ya es de módulos (trabajadores: "Módulos"); si no (contratistas:
--    "Documentos"), en una sección nueva "Capacitaciones" al final.
--
-- Por empresa: toda empresa con un programa publicado de alguna de las dos audiencias. Idempotente: el curso se
-- busca por título, el video por `(empresa_id, stream_uid)`, la evaluación solo se crea si el curso no tiene
-- versiones y un programa publicado que ya tiene el módulo no se toca. Si una audiencia tiene un borrador abierto
-- en el gestor de contenido, la migración se detiene en vez de publicar cambios ajenos: hay que publicarlo o
-- descartarlo antes. Sin un admin no hay fila en `audit_log` (`admin_id` es obligatorio): el cambio queda en el
-- historial de migraciones. Sin cambios de esquema ni de privilegios. `supabase/seed.sql` repite este bloque para
-- una base nueva (allí las empresas y programas se crean después de las migraciones).

do $$
declare
  c_titulo      constant text    := 'Prevención de enfermedades transmitidas por vectores';
  c_descripcion constant text    := 'Proyecto Cobrasco. Verifica la comprensión de las medidas de autocuidado, prevención de picaduras, identificación de criaderos y reporte de riesgos.';
  c_stream_uid  constant text    := 'df2f945a278a543d0fcc8d4f319fd8d0';
  c_duracion    constant integer := 406;
  c_preguntas   constant jsonb   := $etv$[
    {"orden": 1, "puntos": 10, "enunciado": "Si al acostarse no observa mosquitos dentro de la carpa, ¿qué debe hacer?", "opciones": [
      {"texto": "Dormir sin toldillo y usarlo si aparecen mosquitos.", "correcta": false},
      {"texto": "Utilizar siempre el toldillo al dormir, aunque no observe mosquitos.", "correcta": true},
      {"texto": "Usarlo únicamente cuando haya llovido.", "correcta": false},
      {"texto": "Reservarlo para quienes hayan tenido malaria.", "correcta": false}]},
    {"orden": 2, "puntos": 10, "enunciado": "Antes de utilizar el toldillo, ¿qué debe verificar?", "opciones": [
      {"texto": "Que cubra únicamente cabeza y hombros.", "correcta": false},
      {"texto": "Que tenga una abertura para ventilar.", "correcta": false},
      {"texto": "Que esté instalado, aunque tenga agujeros.", "correcta": false},
      {"texto": "Que esté bien instalado, sin roturas ni aberturas por donde entren mosquitos.", "correcta": true}]},
    {"orden": 3, "puntos": 10, "enunciado": "¿Cómo debe utilizar y reaplicar el repelente?", "opciones": [
      {"texto": "Siguiendo las instrucciones y frecuencia de reaplicación de su etiqueta.", "correcta": true},
      {"texto": "Una sola vez al iniciar el turno, sin importar su duración.", "correcta": false},
      {"texto": "Únicamente después de una picadura.", "correcta": false},
      {"texto": "Con igual frecuencia para cualquier producto.", "correcta": false}]},
    {"orden": 4, "puntos": 10, "enunciado": "¿Qué vestuario disminuye la exposición a picaduras?", "opciones": [
      {"texto": "Camiseta sin mangas y pantalón corto.", "correcta": false},
      {"texto": "Manga corta si utiliza repelente.", "correcta": false},
      {"texto": "Camisa de manga larga y pantalón largo, adecuados para la actividad.", "correcta": true},
      {"texto": "Pantalón corto si usa toldillo al dormir.", "correcta": false}]},
    {"orden": 5, "puntos": 10, "enunciado": "Después de una lluvia, ¿qué debe revisar alrededor de su carpa y en su entorno de trabajo?", "opciones": [
      {"texto": "Solo que sus objetos no se hayan mojado.", "correcta": false},
      {"texto": "Charcos, recipientes u otros puntos con agua acumulada, y reportarlos.", "correcta": true},
      {"texto": "Solo lugares donde ya haya mosquitos adultos.", "correcta": false},
      {"texto": "Solo las áreas de la inspección programada.", "correcta": false}]},
    {"orden": 6, "puntos": 10, "enunciado": "Si observa larvas en una piscina, tanque o depósito del proyecto, ¿qué debe hacer?", "opciones": [
      {"texto": "Reportar ubicación y condición a SST o Ambiental para determinar el control.", "correcta": true},
      {"texto": "Agregar por iniciativa propia cualquier producto químico.", "correcta": false},
      {"texto": "Esperar que aparezcan mosquitos adultos para informar.", "correcta": false},
      {"texto": "Vaciar el depósito sin consultar su uso ni al responsable.", "correcta": false}]},
    {"orden": 7, "puntos": 10, "enunciado": "¿Qué condición requiere un reporte preventivo?", "opciones": [
      {"texto": "Tanque cerrado con mantenimiento al día.", "correcta": false},
      {"texto": "Toldillo íntegro y correctamente instalado.", "correcta": false},
      {"texto": "Recipiente vacío y limpio bajo cubierta.", "correcta": false},
      {"texto": "Recipiente descubierto con agua acumulada cerca de las carpas.", "correcta": true}]},
    {"orden": 8, "puntos": 10, "enunciado": "¿Cuándo deben observar el entorno y reportar condiciones que favorezcan mosquitos?", "opciones": [
      {"texto": "Solo en inspecciones programadas de SST.", "correcta": false},
      {"texto": "Únicamente cuando haya un caso de enfermedad.", "correcta": false},
      {"texto": "Habitualmente, incluso sin inspección programada y después de llover.", "correcta": true},
      {"texto": "Solo cuando Ambiental solicite apoyo.", "correcta": false}]},
    {"orden": 9, "puntos": 10, "enunciado": "Si usa toldillo correctamente, ¿qué otras medidas debe mantener?", "opciones": [
      {"texto": "Ninguna, protege durante toda la jornada.", "correcta": false},
      {"texto": "Repelente, ropa protectora y observación y reporte del entorno.", "correcta": true},
      {"texto": "Repelente solo dentro de la carpa.", "correcta": false},
      {"texto": "Solo inspecciones, la ropa protectora ya no es necesaria.", "correcta": false}]},
    {"orden": 10, "puntos": 10, "enunciado": "Al terminar la jornada y permanecer en campamento, ¿qué debe hacer?", "opciones": [
      {"texto": "Suspender medidas porque no está trabajando.", "correcta": false},
      {"texto": "Protegerse solo si observa muchos mosquitos.", "correcta": false},
      {"texto": "Esperar al siguiente turno para retomarlas.", "correcta": false},
      {"texto": "Mantener autocuidado y protección durante su permanencia, incluido el descanso.", "correcta": true}]}
  ]$etv$;
  -- Evaluación: 10 por intento, aprueba con 80 de 100 puntos, 3 intentos, orden fijo.
  c_por_intento constant integer := 10;
  c_nota_minima constant integer := 80;
  c_intentos    constant integer := 3;
  v_empresa   uuid;
  v_curso     uuid;
  v_video     uuid;
  v_version   uuid;
  v_audiencia text;
  v_publicado uuid;
  v_programa  uuid;
  v_seccion   uuid;
  q           jsonb;
begin
  for v_empresa in
    select distinct p.empresa_id from public.programas p
    where p.estado = 'publicado' and p.audiencia in ('trabajador', 'contratista')
  loop
    -- 1. Curso + video de Stream.
    select c.id into v_curso from public.cursos c where c.empresa_id = v_empresa and c.titulo = c_titulo;
    if v_curso is null then
      insert into public.cursos (empresa_id, titulo, subtitulo, video_url, duracion_seg, porcentaje_minimo, activo, requiere_peligros)
      values (v_empresa, c_titulo, 'Proyecto Cobrasco', null, null, 95, true, false)
      returning id into v_curso;
    end if;

    insert into public.videos (empresa_id, titulo, stream_uid, estado, duracion_seg, porcentaje_minimo, origen)
    values (v_empresa, c_titulo, c_stream_uid, 'listo', c_duracion, 95, 'manual')
    on conflict (empresa_id, stream_uid) do update
      set estado = 'listo', duracion_seg = coalesce(public.videos.duracion_seg, excluded.duracion_seg), updated_at = now()
      where public.videos.estado <> 'listo';
    select v.id into v_video from public.videos v where v.empresa_id = v_empresa and v.stream_uid = c_stream_uid;
    update public.cursos set video_id = v_video where id = v_curso and video_id is distinct from v_video;

    -- 2. Evaluación (solo si el curso aún no tiene versiones): borrador, preguntas y publicación.
    if not exists (select 1 from public.evaluacion_versiones v where v.curso_id = v_curso) then
      v_version := public.contenido_borrador_evaluacion(v_curso, null);
      update public.evaluacion_versiones
      set preguntas_por_intento = c_por_intento, nota_minima = c_nota_minima, modo_nota = 'puntaje',
          max_intentos = c_intentos, orden_fijo = true, updated_at = now()
      where id = v_version;
      for q in select value from jsonb_array_elements(c_preguntas) order by (value ->> 'orden')::integer loop
        perform public.contenido_crear_pregunta(
          v_version,
          v_curso,
          jsonb_build_object('tipo', 'unica', 'enunciado', q ->> 'enunciado', 'ayuda', null, 'seleccionar', null,
                             'grupos', null, 'califica', true, 'puntos', (q ->> 'puntos')::integer),
          (select jsonb_agg(jsonb_build_object('texto', o ->> 'texto', 'es_correcta', (o ->> 'correcta')::boolean,
                                               'grupo', null, 'fija', false) order by n)
           from jsonb_array_elements(q -> 'opciones') with ordinality as x (o, n))
        );
      end loop;
      perform public.contenido_publicar_evaluacion(v_version, null);
    end if;

    -- 3. Nueva versión de cada programa con el módulo al final.
    foreach v_audiencia in array array['trabajador', 'contratista'] loop
      select p.id into v_publicado from public.programas p
      where p.empresa_id = v_empresa and p.audiencia = v_audiencia and p.estado = 'publicado';
      if v_publicado is null then continue; end if;
      if exists (
        select 1 from public.actividades a join public.secciones s on s.id = a.seccion_id
        where s.programa_id = v_publicado and a.curso_id = v_curso
      ) then continue; end if;
      if exists (
        select 1 from public.programas p
        where p.empresa_id = v_empresa and p.audiencia = v_audiencia and p.estado = 'borrador'
      ) then
        raise exception 'ETV: el programa de % tiene un borrador abierto en el gestor de contenido; publícalo o descártalo y vuelve a aplicar la migración', v_audiencia;
      end if;

      v_programa := public.contenido_borrador_programa(v_empresa, v_audiencia, null);

      -- Última sección: si ya tiene módulos, el ETV va al final de ella; si no, en una sección nueva al final.
      select s.id into v_seccion from public.secciones s
      where s.programa_id = v_programa
        and s.orden = (select max(x.orden) from public.secciones x where x.programa_id = v_programa)
        and exists (select 1 from public.actividades a where a.seccion_id = s.id and a.tipo = 'modulo');
      if v_seccion is null then
        insert into public.secciones (programa_id, nombre, descripcion, orden)
        select v_programa, 'Capacitaciones', 'Video y evaluación de cada capacitación. La asistencia se registra sola.',
               coalesce(max(s.orden), 0) + 1
        from public.secciones s where s.programa_id = v_programa
        returning id into v_seccion;
      end if;

      insert into public.actividades (seccion_id, titulo, descripcion, tipo, orden, obligatoria, curso_id, config)
      select v_seccion, c_titulo, c_descripcion, 'modulo', coalesce(max(a.orden), 0) + 1, true, v_curso,
             jsonb_build_object('evaluacion', true, 'peligros', false)
      from public.actividades a where a.seccion_id = v_seccion;

      perform public.contenido_publicar_programa(v_programa, null);
    end loop;
  end loop;
end;
$$;
