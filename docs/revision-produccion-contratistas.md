# Revisión de producción antes de desplegar contratistas (hallazgo 8)

Desde la migración `0012_audiencias_contratistas`, una persona con `tipo = 'Contratista'` pasa a la audiencia de
contratistas: el recorrido `/sst` le responde 403, la pestaña Trabajadores del panel la excluye y la pestaña
Contratistas solo muestra certificados del programa de contratistas. Si en producción ya hay personas marcadas como
Contratista que avanzaron o se certificaron en el programa de trabajadores, ese avance y ese certificado dejarían de
verse en el panel y en su recorrido. El código no lo corrige (decisión pendiente). Esta consulta dice si el caso
existe.

## Cuándo y cómo correrla

- **Antes** de aplicar la `0012` en producción, en el SQL Editor del proyecto de producción (solo lectura).
- Usa solo tablas de las migraciones `0001`–`0003`, así sirve sea cual sea la última migración aplicada.
- La cédula sale enmascarada (`****1234`): no copies cédulas completas a tickets ni a chats.

```sql
-- Contratistas con avance o certificado del programa de trabajadores (antes de 0012 todo es de ese programa).
select e.codigo_acceso as empresa,
       '****' || right(t.cedula, 4) as cedula,
       t.nombre,
       count(distinct pv.curso_id) filter (where pv.completado_at is not null) as videos_completos,
       count(distinct i.curso_id) filter (where i.aprobado and not coalesce(i.archivado, false)) as evaluaciones_aprobadas,
       count(distinct c.id) as certificados,
       count(distinct c.id) filter (where not c.revocado) as certificados_no_revocados
from public.trabajadores t
join public.empresas e on e.id = t.empresa_id
left join public.progreso_video pv on pv.trabajador_id = t.id
left join public.intentos i on i.trabajador_id = t.id
left join public.certificados c on c.trabajador_id = t.id
where t.tipo = 'Contratista'
group by e.codigo_acceso, t.id, t.cedula, t.nombre
having count(pv.trabajador_id) filter (where pv.completado_at is not null) > 0
    or count(i.trabajador_id) filter (where i.aprobado) > 0
    or count(c.id) > 0
order by e.codigo_acceso, t.nombre;
```

Si `intentos.archivado` todavía no existe en producción, cambia `not coalesce(i.archivado, false)` por `true`.

Si la `0012` **ya** está aplicada, el avance en el recorrido de contratistas también aparecería. Limita los
certificados a los del programa de trabajadores (y a los antiguos por curso, sin programa):

```sql
select e.codigo_acceso as empresa, '****' || right(t.cedula, 4) as cedula, t.nombre, c.codigo, c.revocado
from public.trabajadores t
join public.empresas e on e.id = t.empresa_id
join public.certificados c on c.trabajador_id = t.id
left join public.programas p on p.id = c.programa_id
where t.tipo = 'Contratista' and (c.programa_id is null or p.audiencia = 'trabajador')
order by e.codigo_acceso, t.nombre;
```

## Cómo leer el resultado

- **Sin filas:** el hallazgo 8 no aplica; se puede desplegar.
- **Con filas:** antes de desplegar, decidir con el responsable SST, persona por persona:
  - si de verdad es contratista: queda en el recorrido de contratistas, y su certificado anterior sigue verificable
    por su código QR;
  - si es trabajador: corregir su tipo a `Trabajador` en el panel, y conserva su avance y su certificado.

Revisión del 2026-12-07 en dev (`wvihauylpbipsoggqueu`): 1 fila: una persona contratista de prueba, con el avance de su
propio programa de contratistas (la `0012` ya está aplicada en dev), no del de trabajadores.
