-- Requisito previo de la migración 0002 en una base que no traiga `public.rls_auto_enable()`.
-- No es una migración y `supabase db push` no lo ejecuta: dev y QA ya tienen la función y no lo necesitan.
--
-- La 0002 da por hechos `public.rls_auto_enable()` y el event trigger `ensure_rls` (activa RLS en cada tabla nueva de
-- `public`), que dev y QA tienen desde que se crearon (`revoke execute on function public.rls_auto_enable() …`). Si un
-- proyecto nuevo no los trae, la 0002 falla: corre antes este archivo.
-- Copia fiel de la definición del proyecto de dev (pg_get_functiondef). Idempotente: solo crea lo que falta.
do $arranque$
begin
  if to_regprocedure('public.rls_auto_enable()') is null then
    execute $fn$
      create function public.rls_auto_enable()
       returns event_trigger
       language plpgsql
       security definer
       set search_path to 'pg_catalog'
      as $body$
      declare
        cmd record;
        tbl name;
      begin
        for cmd in
          select *
          from pg_event_trigger_ddl_commands()
          where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
            and object_type in ('table','partitioned table')
        loop
           if cmd.schema_name is not null and cmd.schema_name in ('public') and cmd.schema_name not in ('pg_catalog','information_schema') and cmd.schema_name not like 'pg_toast%' and cmd.schema_name not like 'pg_temp%' then
            begin
              select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
              execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
              raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
            exception
              when others then
                raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
            end;
           else
              raise log 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
           end if;
        end loop;
      end;
      $body$
    $fn$;
  end if;

  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    create event trigger ensure_rls on ddl_command_end
      when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      execute function public.rls_auto_enable();
  end if;
end
$arranque$;
