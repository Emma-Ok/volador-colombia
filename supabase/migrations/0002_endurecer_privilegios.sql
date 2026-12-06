-- 0002 · Correcciones de `get_advisors` (security) y mínimo privilegio.
--
-- 1. `public.rls_auto_enable()` (función del event trigger `ensure_rls`, creada con el proyecto) es
--    SECURITY DEFINER y quedaba ejecutable por `anon`/`authenticated` vía `/rest/v1/rpc/rls_auto_enable`
--    (lints 0028 y 0029). El event trigger sigue funcionando: Postgres no exige EXECUTE para dispararlo.
-- 2. Los privilegios por defecto daban a `service_role` también TRUNCATE, REFERENCES y TRIGGER. El backend solo
--    necesita leer y escribir filas.
--
-- `rls_enabled_no_policy` (INFO) es intencional: RLS sin políticas = nada visible para anon/authenticated.

revoke execute on function public.rls_auto_enable() from public, anon, authenticated;

revoke truncate, references, trigger on all tables in schema public from service_role;
revoke all on all tables in schema public from anon, authenticated;
grant select, insert, update, delete on all tables in schema public to service_role;
