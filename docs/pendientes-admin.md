# Pendientes del acceso al panel (rama `feat/acceso-admin`)

## 1. Contratistas en la lista principal del panel — **resuelto** (migración `0025_panel_personas.sql`)

La vista principal (`/admin`), sus tarjetas y el CSV de cumplimiento miden a **todas las personas** de la empresa,
trabajadores y contratistas, cada una con el programa de su audiencia (la versión en la que se inscribió o, si aún
no, la publicada). Por persona: nombre, documento, tipo, empresa (la contratista; "—" para un trabajador, porque la
BD solo la permite con tipo Contratista, check de 0012), fecha de registro y avance. Búsqueda por nombre o
documento, filtros (estado, tipo, formatos pendientes) y paginación.

- Funciones nuevas: `admin_estado_personas`, `admin_listar_personas` y `admin_resumen_personas` (una fila por
  tipo). Devuelven la empresa contratista, `registrado_at` y la marca de "sin fecha de expedición": el backend ya
  no hace la segunda lectura a `trabajadores`.
- Completado = certificado del programa de la persona vigente: no revocado, no archivado y sin vencer (`vence_el`
  de los certificados de ingreso). La misma regla está en `estadoTrabajador` (backend).
- Mismo modelo de seguridad que las anteriores: SECURITY INVOKER, `stable`, `search_path = ''` y EXECUTE solo
  para `service_role`.

### Cómo entra

- **No se aplicó a ninguna base** (ni dev ni remota) y no se usó el MCP: entra con `supabase db push` en el
  despliegue a QA, **antes** de desplegar `volador-api` (el código nuevo llama a las funciones nuevas).
- `backend/src/adaptadores/supabase/database.types.ts` lleva las tres funciones **escritas a mano** con la forma
  del generador. Tras el `db push`, regenerar los tipos y confirmar que no cambie nada.
- `supabase db lint` no se corrió (la CLI de Supabase no está instalada en este entorno): el SQL se revisó a mano.

## 2. Pendiente: borrar las funciones anteriores

`admin_estado_trabajadores`, `admin_listar_trabajadores` y `admin_resumen` (0016 / 0005) se dejaron intactas
para que el Worker desplegado siga funcionando entre el `db push` y el deploy (Postgres no deja cambiar las columnas
que devuelve una función con `create or replace`). Cuando `volador-api` nuevo esté en QA y producción, una
migración posterior puede borrarlas (`drop function …`), con su aprobación explícita.

## 3. Pendiente: capturas de la guía

`docs/04-guia-administrador.md` ya describe la pantalla nueva, pero `docs/img/admin-resumen.png` y
`docs/img/admin-buscar.png` muestran la anterior (sin las columnas Tipo, Empresa y Registro ni la tabla "Por tipo").
Retomar solo esas dos con `pnpm docs:capturas` (necesita sesión de admin en dev).

## 4. Sin pendientes de BD para el resto

- El 403 para un trabajador (`solo_admin`) lo decide `requireAdmin` con las sesiones que ya existen.
- El botón "Panel SST" usa `GET /api/sst/cuenta`, que ya existía.
