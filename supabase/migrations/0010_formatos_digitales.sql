-- 0010 · Formatos digitales: el trabajador diligencia y firma en la app (TH-FOR-011 y SST-FOR-057).
--
-- `formatos`: encabezado oficial (proceso, código, versión, fecha) + `esquema` jsonb {secciones: [{id, titulo,
-- campos: [{id, etiqueta, tipo, obligatorio, opciones, sensible, prellenarDesde, …}]}], firma: {etiqueta}}. El
-- backend valida el esquema al leerlo y las respuestas contra él.
-- `actividades.formato_id`: la actividad se completa sola al enviar el formato (la descarga en blanco no cuenta).
-- `formatos_respuestas`: una por trabajador y formato, INMUTABLE (trigger: ni update ni delete). Guarda los datos,
-- la firma (PNG) y el PDF en el bucket privado `formatos`, el hash SHA-256 del PDF, el hash de la IP y el user agent.
-- `trabajadores.modalidad_vinculacion`: se guarda la primera vez que el trabajador la diligencia y prellena el otro
-- formato. `admins.rol`: solo `sst` ve las respuestas con datos sensibles (SST-FOR-057); cada consulta va a
-- audit_log.
--
-- Seguridad igual que 0001–0009: RLS sin políticas, privilegios solo para service_role.

create table public.formatos (
  id            uuid primary key default gen_random_uuid(),
  empresa_id    uuid not null references public.empresas (id) on delete restrict,
  codigo        text not null check (codigo ~ '^[A-Z]{2,4}-FOR-[0-9]{3}$'),
  titulo        text not null check (btrim(titulo) <> ''),
  proceso       text not null check (btrim(proceso) <> ''),
  version       text not null check (btrim(version) <> ''),
  fecha_version text not null check (btrim(fecha_version) <> ''),
  esquema       jsonb not null check (jsonb_typeof(esquema) = 'object' and jsonb_typeof(esquema -> 'secciones') = 'array'),
  activo        boolean not null default true,
  created_at    timestamptz not null default now(),
  unique (empresa_id, codigo)
);
alter table public.formatos enable row level security;

alter table public.actividades
  add column formato_id uuid references public.formatos (id) on delete restrict,
  add constraint actividades_formato_solo_formato check (formato_id is null or tipo = 'formato');
create index actividades_formato_id_idx on public.actividades (formato_id);

create table public.formatos_respuestas (
  id            uuid primary key default gen_random_uuid(),
  trabajador_id uuid not null references public.trabajadores (id) on delete restrict,
  formato_id    uuid not null references public.formatos (id) on delete restrict,
  datos         jsonb not null check (jsonb_typeof(datos) = 'object'),
  firma_path    text not null check (btrim(firma_path) <> ''),
  pdf_path      text not null check (btrim(pdf_path) <> ''),
  enviado_at    timestamptz not null default now(),
  ip_hash       text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  user_agent    text check (char_length(user_agent) <= 500),
  hash_sha256   text not null check (hash_sha256 ~ '^[0-9a-f]{64}$'),
  unique (trabajador_id, formato_id)
);
create index formatos_respuestas_formato_id_idx on public.formatos_respuestas (formato_id);
alter table public.formatos_respuestas enable row level security;

-- Inmutable después de enviado: ni se edita ni se borra.
create function public.formatos_respuestas_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'formatos_respuestas: un formato enviado no se modifica ni se borra'
    using errcode = 'check_violation';
end;
$$;
revoke execute on function public.formatos_respuestas_inmutable() from public, anon, authenticated;
create trigger formatos_respuestas_inmutable
  before update or delete on public.formatos_respuestas
  for each row execute function public.formatos_respuestas_inmutable();

alter table public.trabajadores
  add column modalidad_vinculacion text check (modalidad_vinculacion in
    ('directo', 'en_mision', 'contratista', 'subcontratista', 'visitante', 'proveedor', 'otro'));

-- Los admins existentes son responsables SST; `consulta` ve el cumplimiento pero no los datos sensibles.
alter table public.admins add column rol text not null default 'sst' check (rol in ('sst', 'consulta'));

-- ── Panel: filtro "formatos pendientes" (mismas columnas; un parámetro más) ──────────────────────────────────
drop function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer);
create function public.admin_listar_trabajadores(
  p_empresa_id          uuid,
  p_programa_id         uuid,
  p_buscar              text default null,
  p_estado              text default null,
  p_tipo                text default null,
  p_limite              integer default null,
  p_offset              integer default 0,
  p_formatos_pendientes boolean default false
)
returns table (
  trabajador_id           uuid,
  cedula                  text,
  nombre                  text,
  cargo                   text,
  tipo                    text,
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
  total                   bigint
)
language sql
stable
set search_path = ''
as $$
  select e.*, count(*) over () as total
  from public.admin_estado_trabajadores(p_empresa_id, p_programa_id) e
  where (p_buscar is null or position(lower(p_buscar) in lower(e.nombre)) > 0 or position(p_buscar in e.cedula) > 0)
    and (p_estado is null or e.estado = p_estado)
    and (p_tipo is null or e.tipo = p_tipo)
    -- Algún formato digital del programa sin enviar.
    and (not coalesce(p_formatos_pendientes, false) or exists (
      select 1
      from public.actividades a
      join public.secciones s on s.id = a.seccion_id
      where s.programa_id = p_programa_id and a.formato_id is not null
        and not exists (
          select 1 from public.formatos_respuestas r
          where r.trabajador_id = e.trabajador_id and r.formato_id = a.formato_id
        )
    ))
  order by lower(e.nombre), e.cedula
  limit p_limite
  offset coalesce(p_offset, 0)
$$;
revoke execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_listar_trabajadores(uuid, uuid, text, text, text, integer, integer, boolean)
  to service_role;

-- ── Storage: bucket privado de los formatos (PDF y firma PNG) ────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('formatos', 'formatos', false, 5242880, array['application/pdf', 'image/png'])
on conflict (id) do nothing;

-- ── TH-FOR-011 y SST-FOR-057 de VOLADOR (dev; seed.sql repite el bloque) ────────────────────────────────────
do $$
declare
  v_empresa uuid;
  v_th011   uuid;
  v_sst057  uuid;
begin
  select e.id into v_empresa from public.empresas e where e.codigo_acceso = 'VOLADOR';
  if v_empresa is null then return; end if;
  if exists (select 1 from public.formatos f where f.empresa_id = v_empresa) then return; end if;

  insert into public.formatos (empresa_id, codigo, titulo, proceso, version, fecha_version, esquema)
  values (v_empresa, 'TH-FOR-011', 'Autorización para el tratamiento de datos personales y uso de imagen',
          'PROCESO DE TALENTO HUMANO', '2', '17-05-2026', $th011${"secciones": [{"id": "autorizacion", "titulo": "Autorización", "descripcion": "Lee el texto completo de la autorización.", "campos": [{"id": "texto_autorizacion", "etiqueta": "Autorización para el tratamiento de datos personales y uso de imagen", "tipo": "texto_legal", "obligatorio": false, "texto": "En cumplimiento de la Ley 1581 de 2012, el Decreto 1074 de 2015 y demás normas concordantes sobre protección de datos personales, VOLADOR COLOMBIA S.A.S. informa al titular de los datos personales lo siguiente:\n## 1. AUTORIZACIÓN DEL TITULAR\nAutorizo de manera previa, expresa, libre, voluntaria, informada e inequívoca a VOLADOR COLOMBIA S.A.S. para que realice directamente o a través de terceros encargados el tratamiento de mis datos personales, incluyendo la recolección, almacenamiento, uso, circulación, transmisión, transferencia, actualización, conservación y supresión de la información suministrada.\nLa presente autorización aplica para el ingreso, permanencia, ejecución de actividades, control operacional, cumplimiento contractual, gestión administrativa y actividades relacionadas con Seguridad y Salud en el Trabajo en los proyectos y operaciones desarrollados por VOLADOR COLOMBIA S.A.S.\nLa Política de Tratamiento y Protección de Datos Personales de VOLADOR COLOMBIA S.A.S. está disponible en https://voladorcolombia.co/ y puede ser consultada en las oficinas de la Compañía.\n## 2. FINALIDADES DEL TRATAMIENTO\nLos datos personales serán utilizados para las siguientes finalidades:\n- Desarrollar procesos de selección, evaluación, contratación, vinculación laboral, comercial o contractual.\n- Validar requisitos de ingreso a proyectos, campamentos, instalaciones y áreas operativas.\n- Gestionar afiliaciones y verificaciones al Sistema de Seguridad Social Integral.\n- Ejecutar procesos administrativos, laborales, contractuales y contables.\n- Gestionar pagos, nómina, facturación, certificaciones y obligaciones contractuales.\n- Administrar información requerida para el Sistema de Gestión de Seguridad y Salud en el Trabajo (SG-SST).\n- Gestionar exámenes médicos ocupacionales, vigilancia epidemiológica, restricciones médicas y reportes ante la ARL.\n- Gestionar procesos de capacitación, inducción, entrenamiento y reinducción.\n- Controlar el acceso y permanencia en instalaciones, proyectos, campamentos y áreas operativas.\n- Gestionar permisos de ingreso, control de visitantes y validación documental.\n- Atender emergencias médicas, evacuaciones, rescates y demás situaciones de emergencia.\n- Contactar familiares o personas autorizadas en caso de emergencia.\n- Implementar controles de seguridad física, tecnológica y electrónica.\n- Gestionar investigaciones de incidentes, accidentes, actos y condiciones inseguras.\n- Dar cumplimiento a obligaciones legales, contractuales y regulatorias aplicables.\n- Gestionar archivo físico y digital de documentación.\n- Realizar comunicaciones institucionales, administrativas, operacionales y de SST.\n- Garantizar la trazabilidad documental y operativa dentro de los proyectos desarrollados por la organización.\n- Implementar sistemas de videovigilancia y monitoreo mediante cámaras de seguridad para control de acceso, seguridad física, prevención de incidentes, protección de bienes, control operacional y atención de emergencias dentro de las instalaciones, campamentos y proyectos de la organización.\n## 3. TRATAMIENTO DE DATOS SENSIBLES\nDe conformidad con el artículo 5 de la Ley 1581 de 2012, VOLADOR COLOMBIA S.A.S. podrá realizar tratamiento de datos sensibles relacionados con:\n- Condiciones de salud.\n- Exámenes médicos ocupacionales.\n- Restricciones médicas y conceptos ocupacionales.\n- Tipo de sangre.\n- Información requerida por la ARL.\n- Información sociodemográfica requerida para programas de promoción y prevención.\n- Registro fotográfico y audiovisual para identificación, control de acceso, evidencias operacionales y actividades de SST.\n- Información de beneficiarios menores de edad para afiliaciones al Sistema de Seguridad Social.\nUsted no está obligado a suministrar datos sensibles. Sin embargo, cuando la entrega de cierta información sea un requisito legal o de Seguridad y Salud en el Trabajo (SG-SST), su no suministro podrá limitar el ingreso a las instalaciones o la ejecución de actividades, por razones ajenas a la voluntad de la Compañía.\n## 4. AUTORIZACIÓN DE USO DE IMAGEN Y MATERIAL AUDIOVISUAL\nAutorizo a VOLADOR COLOMBIA S.A.S. para captar, almacenar, reproducir, utilizar, conservar y circular mi imagen personal mediante fotografías, grabaciones de video, sistemas de videovigilancia (CCTV) y/o cualquier otro material audiovisual obtenido durante el desarrollo de actividades, proyectos, visitas, capacitaciones, inspecciones, operaciones, reuniones, campañas, socializaciones y demás actividades relacionadas con la empresa.\nLa presente autorización comprende las siguientes finalidades:\n- Evidencias documentales y registros del SG-SST.\n- Informes internos y externos.\n- Capacitaciones y campañas de prevención.\n- Presentaciones corporativas e institucionales.\n- Gestión documental y archivo histórico.\n- Publicaciones institucionales, informativas, operacionales y corporativas.\n- Material educativo y socialización de proyectos.\n- Publicaciones en medios físicos, digitales, página web y redes corporativas de la organización.\n- Implementar controles de seguridad física, control operacional, control de acceso, prevención de incidentes, investigaciones internas, protección de bienes y atención de emergencias mediante sistemas de videovigilancia (CCTV) instalados en campamentos, oficinas, accesos, áreas operativas y demás instalaciones de la organización.\nVOLADOR COLOMBIA S.A.S. se compromete a no utilizar las imágenes en contextos que afecten la dignidad, intimidad, honra o buen nombre del titular.\nLa presente autorización no genera contraprestación económica alguna y podrá aplicarse en Colombia o en el exterior únicamente para las finalidades autorizadas.\n## 5. DERECHOS DEL TITULAR\nComo titular de los datos personales tengo derecho a:\n- Conocer, actualizar y rectificar mis datos personales.\n- Solicitar prueba de la autorización otorgada.\n- Ser informado sobre el uso dado a mis datos.\n- Presentar consultas y reclamos relacionados con el tratamiento de la información.\n- Solicitar la supresión de mis datos cuando sea procedente.\n- Revocar la autorización otorgada cuando no exista deber legal o contractual que lo impida.\n- Acceder gratuitamente a mis datos personales tratados por la empresa.\n## 6. CANALES DE ATENCIÓN\nPara consultas, solicitudes o reclamos relacionados con protección de datos personales, el titular podrá comunicarse a través de:\n- Correo electrónico: infovolador1@gmail.com\n- Dirección: Calle 3 Sur No. 43A-52 Oficina 1103 – Medellín"}]}, {"id": "titular", "titulo": "Datos del titular", "campos": [{"id": "nombre", "etiqueta": "Nombres y apellidos", "tipo": "texto", "obligatorio": true, "prellenarDesde": "nombre"}, {"id": "documento", "etiqueta": "Número de documento", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cedula"}, {"id": "en_calidad_de", "etiqueta": "En calidad de", "tipo": "seleccion", "obligatorio": true, "prellenarDesde": "modalidad_vinculacion", "opciones": [{"valor": "directo", "etiqueta": "Empleado directo"}, {"valor": "en_mision", "etiqueta": "Empleado en misión"}, {"valor": "contratista", "etiqueta": "Contratista"}, {"valor": "subcontratista", "etiqueta": "Subcontratista"}, {"valor": "visitante", "etiqueta": "Visitante"}, {"valor": "proveedor", "etiqueta": "Proveedor"}, {"valor": "otro", "etiqueta": "Otro", "pideCual": true}]}, {"id": "ciudad", "etiqueta": "Se firma en la ciudad de", "tipo": "texto", "obligatorio": true}, {"id": "fecha", "etiqueta": "Fecha", "tipo": "fecha", "obligatorio": true, "prellenarDesde": "fecha_hoy"}]}, {"id": "declaracion", "titulo": "7. Declaración del titular", "campos": [{"id": "acepto", "etiqueta": "Declaración", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "acepto", "etiqueta": "Declaro que he sido informado(a) de manera clara, suficiente y previa acerca de las finalidades y condiciones del tratamiento de mis datos personales y uso de imagen, y que otorgo esta autorización de manera libre, voluntaria e informada."}]}]}], "firma": {"etiqueta": "8. Firma del titular"}}$th011$::jsonb)
  returning id into v_th011;
  insert into public.formatos (empresa_id, codigo, titulo, proceso, version, fecha_version, esquema)
  values (v_empresa, 'SST-FOR-057', 'Reporte de condiciones de salud',
          'SISTEMA DE GESTIÓN EN SEGURIDAD Y SALUD EN EL TRABAJO', '4', '22-10-2025', $sst057${"secciones": [{"id": "consentimiento", "titulo": "Tratamiento de datos de salud", "campos": [{"id": "texto_consentimiento", "etiqueta": "Información sobre el tratamiento de sus datos", "tipo": "texto_legal", "obligatorio": false, "texto": "VOLADOR COLOMBIA S.A.S., preocupada por el bienestar y el cumplimiento normativo, informa que los datos consignados en este formato, incluyendo la información de salud (considerada DATO SENSIBLE), serán tratados conforme a nuestra Política de Tratamiento y Protección de Datos Personales.\nFINALIDAD: La información será utilizada ÚNICA Y EXCLUSIVAMENTE para fines de prevención de riesgos laborales, planificación de Programas de Vigilancia Epidemiológica (PVE) y cumplimiento del Sistema de Gestión de Seguridad y Salud en el Trabajo.\nCONSENTIMIENTO: Manifiesto que fui informado de mi derecho a NO contestar las preguntas de carácter sensible y que la información suministrada se utiliza para mi propia protección y bienestar en las áreas de trabajo."}]}, {"id": "datos_generales", "titulo": "Datos generales", "campos": [{"id": "nombre", "etiqueta": "Nombres y apellidos completos", "tipo": "texto", "obligatorio": true, "prellenarDesde": "nombre"}, {"id": "fecha", "etiqueta": "Fecha", "tipo": "fecha", "obligatorio": true, "prellenarDesde": "fecha_hoy"}, {"id": "cedula", "etiqueta": "Cédula", "tipo": "texto", "obligatorio": true, "prellenarDesde": "cedula"}, {"id": "genero", "etiqueta": "Género", "tipo": "seleccion", "obligatorio": true, "opciones": [{"valor": "m", "etiqueta": "M"}, {"valor": "f", "etiqueta": "F"}, {"valor": "otro", "etiqueta": "Otro"}]}, {"id": "edad", "etiqueta": "Edad actual", "tipo": "numero", "obligatorio": true, "min": 14, "max": 100}, {"id": "municipio", "etiqueta": "Municipio de residencia", "tipo": "texto", "obligatorio": true}, {"id": "rh", "etiqueta": "Tipo de sangre (RH)", "tipo": "texto", "obligatorio": true, "sensible": true}, {"id": "eps", "etiqueta": "EPS", "tipo": "texto", "obligatorio": true}, {"id": "arl", "etiqueta": "ARL", "tipo": "texto", "obligatorio": true}, {"id": "poliza", "etiqueta": "Nombre de póliza y/o seguro (si tiene)", "tipo": "texto", "obligatorio": false}, {"id": "telefono", "etiqueta": "Teléfono de contacto (personal)", "tipo": "texto", "obligatorio": true}, {"id": "emergencia", "etiqueta": "Nombre y teléfono en caso de emergencia", "tipo": "texto", "obligatorio": true}, {"id": "modalidad", "etiqueta": "Modalidad de vinculación", "tipo": "seleccion", "obligatorio": true, "prellenarDesde": "modalidad_vinculacion", "opciones": [{"valor": "directo", "etiqueta": "Directo"}, {"valor": "en_mision", "etiqueta": "En misión"}, {"valor": "contratista", "etiqueta": "Contratista"}, {"valor": "visitante", "etiqueta": "Visitante"}]}]}, {"id": "antecedentes", "titulo": "Antecedentes y condición médica", "descripcion": "Marque la opción que aplica. Si responde SÍ, explique (diagnóstico, fecha y/o tratamiento).", "campos": [{"id": "cardiovascular", "etiqueta": "¿Ha sido diagnosticado o se encuentra en tratamiento por Hipertensión Arterial, Hiperlipidemia, Arritmias, Enfermedades Coronarias u otra patología?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "diabetes", "etiqueta": "¿Ha sido diagnosticado con Diabetes Mellitus (Azúcar alta)?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Explique (diagnóstico, fecha y/o tratamiento)"}, {"id": "columna", "etiqueta": "¿Presenta Hernia discal, Lumbalgia crónica o ha sido operado de columna vertebral?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "articulaciones", "etiqueta": "¿Presenta lesiones o limitaciones de movimiento en Hombros, Rodillas o Muñecas (Ej. Túnel Carpiano)?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "respiratorio", "etiqueta": "¿Ha sido diagnosticado con Asma, Bronquitis Crónica, Silicosis o EPOC?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "neurologico", "etiqueta": "¿Sufre de Vértigo, Mareos frecuentes o Convulsiones/Epilepsia?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "alergias", "etiqueta": "¿Es alérgico (a) algún medicamento, alimento, sustancia o picadura de insectos?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "¿Cuál (es)? Describa la alergia"}, {"id": "medicamentos", "etiqueta": "¿Consume actualmente algún medicamento?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "¿Cuál (es)? Indique cuál(es) y el motivo de su consumo"}, {"id": "tropicales", "etiqueta": "¿Ha sido diagnosticado con Malaria, Dengue o Fiebre Amarilla en los últimos 2 años?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "cirugias", "etiqueta": "¿Ha sido sometido a alguna intervención quirúrgica o hospitalización por cualquier causa en los últimos 12 meses?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál (indique el diagnóstico, fecha y/o tratamiento)"}, {"id": "vacunacion", "etiqueta": "¿Cuenta con el esquema de vacunación completo para la zona de Quibdó (Ej. Fiebre Amarilla, Tétanos, Hepatitis B)?", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Cuál"}]}, {"id": "habitos", "titulo": "Hábitos", "campos": [{"id": "fuma", "etiqueta": "¿Fuma actualmente?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "alcohol", "etiqueta": "¿Consume bebidas alcohólicas con una frecuencia mayor a una vez por semana?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "psicoactivas", "etiqueta": "¿Consume sustancias psicoactivas?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "actividad_fisica", "etiqueta": "¿Realiza algún tipo de actividad física (ej. deporte, caminata) al menos 3 veces a la semana?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "sueno", "etiqueta": "¿Duerme al menos 7 horas diarias en promedio?", "tipo": "si_no", "obligatorio": true, "sensible": true}, {"id": "curso_alturas", "etiqueta": "¿Cuenta con Curso de Alturas Vigente requerido para su labor?", "tipo": "seleccion", "obligatorio": true, "opciones": [{"valor": "si", "etiqueta": "Sí"}, {"valor": "no", "etiqueta": "No"}, {"valor": "no_aplica", "etiqueta": "No aplica"}]}]}, {"id": "musculo_esqueleticos", "titulo": "Síntomas músculo-esqueléticos", "descripcion": "¿Presenta actualmente dolor, lesión, enfermedad o alguna limitación en las siguientes partes del cuerpo?", "campos": [{"id": "cuello", "etiqueta": "Cuello", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "hombro_derecho", "etiqueta": "Hombro derecho", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "hombro_izquierdo", "etiqueta": "Hombro izquierdo", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "espalda_baja", "etiqueta": "Espalda baja / Cintura", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "brazo_derecho", "etiqueta": "Brazo derecho", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "brazo_izquierdo", "etiqueta": "Brazo izquierdo", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "rodilla_izquierda", "etiqueta": "Rodilla izquierda", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "rodilla_derecha", "etiqueta": "Rodilla derecha", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "tobillo_derecho", "etiqueta": "Tobillo derecho", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}, {"id": "tobillo_izquierdo", "etiqueta": "Tobillo izquierdo", "tipo": "si_no_cual", "obligatorio": true, "sensible": true, "etiquetaCual": "Describa el diagnóstico, desde cuándo lo presenta, tratamiento o restricciones (si aplica)"}]}, {"id": "declaracion", "titulo": "Declaración", "campos": [{"id": "declaro", "etiqueta": "Declaración", "tipo": "casillas", "obligatorio": true, "opciones": [{"valor": "acepto", "etiqueta": "Declaro que la información suministrada en este formato es veraz y completa. Entiendo que la falsedad en la información puede afectar la planificación y la efectividad de las medidas de protección y prevención de riesgos laborales que VOLADOR COLOMBIA S.A.S. implementa para mi seguridad y salud en el trabajo."}]}]}], "firma": {"etiqueta": "Firma"}}$sst057$::jsonb)
  returning id into v_sst057;

  -- Las actividades del programa activo pasan a diligenciarse y firmarse en la app (la descarga en blanco sigue).
  update public.actividades a set formato_id = case a.codigo when 'TH-FOR-011' then v_th011 else v_sst057 end
  from public.secciones s, public.programas p
  where s.id = a.seccion_id and p.id = s.programa_id and p.empresa_id = v_empresa and p.activo
    and a.tipo = 'formato' and a.codigo in ('TH-FOR-011', 'SST-FOR-057');
end;
$$;

-- ── Seguridad (igual que 0001–0009) ──────────────────────────────────────────────────────────────────────────
revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
