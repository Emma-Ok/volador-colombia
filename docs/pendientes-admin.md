# Pendientes del acceso al panel (rama `feat/acceso-admin`)

La rama no toca la base de datos. Esto queda pendiente porque sí la necesita.

## 1. Contratistas en la lista principal del panel

La vista principal (`/admin`) ahora muestra por persona: nombre, documento, contratista, fecha de registro y avance,
con búsqueda por nombre o documento y paginación. La fecha de registro (`trabajadores.created_at`) y la empresa
contratista se leen en el backend para las filas de la página (`TrabajadoresRepository.datosDeLista`), sin cambiar
la base.

Sin embargo, la función SQL `admin_listar_trabajadores` (migración `0016`) solo devuelve `tipo = 'Trabajador'`: los
contratistas tienen su propia pestaña (`/admin/contratistas`). Por eso, en la lista principal la columna
"Contratista" hoy siempre dice "Directo", y el filtro "Tipo = Contratista" no devuelve filas.

Para ver a todas las personas en una sola lista hace falta una migración que:

- quite el filtro `t.tipo = 'Trabajador'` de `admin_listar_trabajadores` (o agregue un parámetro `p_audiencia`);
- mida a cada persona con el programa de su audiencia (el de contratistas para ellos), porque hoy `p_programa_id`
  es el programa de los trabajadores;
- de paso, devuelva `created_at` y el nombre de la empresa contratista, para no hacer la segunda lectura.

Hay que decidir antes si la pestaña "Contratistas" sigue aparte (tiene su semáforo de requisitos) o si la lista
principal la reemplaza.

## 2. Sin pendientes de BD para el resto

- El 403 para un trabajador (`solo_admin`) lo decide `requireAdmin` con las sesiones que ya existen.
- El botón "Panel SST" usa `GET /api/sst/cuenta`, que ya existía.
