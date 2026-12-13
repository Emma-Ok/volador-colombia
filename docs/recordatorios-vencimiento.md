# Recordatorios, vencimiento y reinducción anual

Migración `0032_ciclos_recordatorios_vencimiento` (dev desde el 2026-12-11; QA pendiente).

> **QA: la migración y el Worker de la API salen juntos.** Ver [Despliegue](#despliegue-en-qa).

## Para el responsable SST

Todo se configura en **Plazos** (`/admin/configuracion/plazos`, solo rol `sst`):

| Plazo | Por defecto | Qué hace |
| --- | --- | --- |
| Primer recordatorio | 7 días | Días sin avanzar antes de avisar |
| Repetir cada | 7 días | Mientras la persona siga sin avanzar |
| Vigencia | 12 meses | Solo para los certificados nuevos |
| Avisar antes de vencer | 30 días | A la persona y a los responsables SST |
| Volver a firmar los formatos | Sí | En la reinducción; los módulos se repiten siempre |

- Los avisos salen a las **7:00 a. m. (Bogotá)**: en el portal de la persona (**Mis avisos**) y en la campana del panel. No
  hay correos: quien no entra al portal no ve su aviso.
- El texto y los destinatarios de la campana se cambian en
  [Configuración de notificaciones](notificaciones.md). Apagar una regla calla la campana, no el aviso a la persona.
- **Resumen:** tarjetas **Por vencer** y **Vencidos**; abren la lista filtrada. Quien está por vencer sigue contando como
  completado; un vencido, no. El CSV de cumplimiento lleva el estado "Vencido" y la columna "Vence el".
- **Al vencer** (el día siguiente al último de vigencia), el trabajador empieza la reinducción con el programa publicado. El
  certificado anterior no cambia: sigue en su ficha ("Certificados anteriores") y su QR lo muestra como vencido.
- **Contratistas:** reciben recordatorios y avisos de vencimiento, pero no reinducción: la renovación la revisa SST.
- Los certificados emitidos antes de esta versión vencen 12 meses después de su emisión.
- Las personas retiradas y las cuentas de prueba no reciben avisos ni reinducción.

## Plazo para completar la capacitación (migración 0033)

En la misma página de **Plazos**, la tarjeta **Plazo para completar la capacitación**:

| Campo | Por defecto | Qué hace |
| --- | --- | --- |
| Días para completar | vacío (sin plazo) | Días desde que la persona entra por primera vez a su recorrido (1–365) |
| Avisar antes | 3 días | Cuándo empieza el aviso "por vencer" (1–30, menor que el plazo) |

- La **fecha límite se fija al inscribirse** (primera entrada al recorrido, o al abrir una reinducción): el último día cuenta
  hasta las 23:59 de Bogotá. Cambiar los días no mueve las fechas que ya existen. Quien nunca ha entrado no tiene fecha.
- Tras guardar, si hay personas que ya empezaron, no han terminado y no tienen fecha, aparece **Aplicar plazo a las N
  personas pendientes sin fecha** (hoy + días). Queda en `audit_log` (`aplicar_plazo_pendientes`).
- **Ficha de la persona** (trabajador o contratista): fecha límite, estado y **Ampliar plazo** (solo `sst`, fecha posterior a
  hoy; `audit_log` `ampliar_plazo` con antes y después).
- **Resumen:** tarjetas **Plazo por vencer** y **Plazo vencido** (distintas de las del certificado), que abren la lista
  filtrada.
- **La persona** ve un banner arriba de su recorrido y, la primera vez de cada día, una ventana con "Continuar
  capacitación". La tarea diaria deja un aviso en **Mis avisos** al entrar en "por vencer" y otro al vencer (uno de cada
  uno por inscripción). Nada se bloquea: puede terminar después de la fecha.
- No reciben avisos ni cuentan como vencidos: quienes ya terminaron, los retirados y las cuentas de prueba.
- La campana del panel no avisa del plazo: la regla `inscripcion_estancada` mide días sin avanzar (y se repite), no
  una fecha límite. Los vencidos se ven en el resumen, la lista y la ficha.

## Datos

- **Ciclo:** `trabajadores.ciclo` (1 = primera inducción). Avance, intentos, peligros, formatos, inscripciones,
  asignaciones y certificados llevan su `ciclo`, y sus claves únicas lo incluyen. Nada se borra al abrir uno nuevo.
- `trabajadores.ciclo_formatos`: desde qué ciclo valen los formatos (queda atrás si no se vuelven a firmar).
- `certificado_vencimientos`: vencimiento de los certificados del trabajador, **fuera** del certificado (inmutable). El de
  ingreso del contratista sigue en `certificados.vence_el`.
- `empresa_ajustes`: repetición, vigencia, aviso e interruptor. Los días sin avance son el parámetro `dias` de la regla
  `inscripcion_estancada`: es el mismo dato en las dos pantallas.
- `avisos_trabajador` (única por persona y `clave`) y `notificaciones.clave` (única por admin) evitan duplicados.

## Tarea diaria

Cron `0 12 * * *` (UTC) en `backend/wrangler.jsonc`, producción y QA → `scheduled` → `aplicacion/tareasDiarias.ts`:
avisos de vencimiento, reinducciones y recordatorios, por empresa. Se puede repetir el mismo día sin duplicar. Si una
empresa falla, las demás siguen. Deja un log `tareas_diarias` con los conteos, sin datos personales.

Entre la medianoche y las 7:00 a. m. un certificado ya figura vencido, pero la reinducción aún no está abierta.

Probarla en dev (con `volador-dev` arriba; escribe avisos reales en la base de dev):

```sh
docker exec volador-dev node -e "fetch('http://localhost:8787/cdn-cgi/handler/scheduled').then(r=>console.log(r.status))"
```

## API

| Ruta | Quién | Qué hace |
| --- | --- | --- |
| `GET` / `PUT /api/admin/plazos` | Solo `sst` (403) | Plazos; `audit_log` `plazos_actualizados` con antes y después |
| `GET /api/{sst,contratistas}/avisos` | La persona | Sus últimos 50 avisos y cuántos faltan por leer |
| `POST …/avisos/:id/leer`, `POST …/avisos/leer-todos` | La persona | Cuerpo `{}`; un aviso ajeno → 404 |
| `GET` / `PUT /api/admin/plazos/capacitacion` | Solo `sst` (403) | Plazo de la capacitación; `plazo_capacitacion_actualizado` |
| `POST /api/admin/plazos/capacitacion/aplicar` | Solo `sst` (403) | Cuerpo `{}`; fija la fecha a las pendientes sin fecha |
| `GET /api/admin/plazos/capacitacion/resumen` | Cualquier admin | `{ porVencer, vencidos }` |
| `GET` / `POST /api/admin/trabajadores/:id/plazo` | GET cualquier admin; POST solo `sst` | `{ fechaLimite }` posterior a hoy |
| `GET /api/{sst,contratistas}/plazo` | La persona | Su plazo (banner) |

## Despliegue en QA

La 0032 cambia las claves únicas que usa el Worker al guardar. Con una pieza sin la otra, **guardar el avance falla**:
el Worker anterior no funciona con la 0032, y el nuevo no funciona sin ella.

1. Elige un momento sin personas en el recorrido. Si al publicar la rama se despliega solo, aplica la migración antes.
2. `pnpm -r check && pnpm -r build && pnpm test`.
3. `pnpm exec supabase db push --remote --dry-run`: debe listar solo lo esperado.
4. `pnpm exec supabase db push --remote` y, **enseguida**, `pnpm deploy:qa` (API y después portal).
5. Prueba de humo de [Despliegue QA](deploy-qa.md), más: abrir una actividad y ver que el avance se guarda, y entrar a
   **Plazos** en el panel.
6. Al día siguiente, revisa el log `tareas_diarias`. **La primera corrida avisa a todas las personas que ya llevan 7 días
   o más sin avanzar.** Para otro plazo, cámbialo antes de las 7:00 a. m.

No uses `wrangler rollback` después de aplicar la 0032: el Worker anterior no puede guardar. Corrige hacia adelante.
