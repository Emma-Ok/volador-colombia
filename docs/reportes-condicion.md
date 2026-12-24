# Reportes de actos y condiciones inseguras

Trabajadores y contratistas reportan un riesgo desde el portal, con foto, y el responsable SST le hace seguimiento en el
panel hasta cerrarlo. Reemplaza el Google Form externo, que queda disponible como canal alterno. Migración
`0029_reportes_condicion` (dev desde el 2026-12-10; QA pendiente).

No es la "identificación de peligros" del recorrido de inducción, que se hace una sola vez y tiene su propio consolidado.

## Para quien reporta

1. En `/sst/reportes` toca **Reportar ahora**, o escanea el QR. Si no tiene sesión, ingresa con su cédula y vuelve al
   formulario (el QR ya lleva la empresa).
2. Elige acto o condición insegura y la categoría; escribe el lugar y lo que vio. La sede viene llena y se puede
   corregir. La foto es opcional: tomarla o elegirla (JPG, PNG o WebP, hasta 5 MB; el celular reduce las pesadas).
3. Recibe un número (`RCI-0001`). En **Mis reportes**, debajo del formulario, ve el estado y, al cerrarse, qué se hizo.
   Nunca ve los comentarios internos.

Necesita conexión. Si el envío falla, lo escrito se conserva mientras no cierre la pestaña; la foto hay que volver a
elegirla si recarga. Reintentar no duplica el reporte.

## Para el responsable SST

- **Campana**: cada reporte nuevo avisa y abre su detalle. El texto y los destinatarios se cambian en
  [las reglas de notificación](notificaciones.md).
- **Panel → Reportes** (`/admin/reportes`): contadores y filtros por estado, tipo, categoría, sede, fechas y vencidos.
- **Detalle**: foto, gestión (estado, responsable, fecha de compromiso, acción correctiva, comentario interno) e
  historial con quién cambió qué.
- **Categorías y canal** (`/admin/configuracion/reportes`): crear, renombrar, ordenar y desactivar categorías, y elegir
  si se reporta en el portal o en una dirección externa. Aplica de inmediato.

| Desde | Puede pasar a | Exige |
| --- | --- | --- |
| Abierto | En gestión, Cerrado, Descartado | Cerrar: acción correctiva · Descartar: comentario |
| En gestión | Cerrado, Descartado | Lo mismo |
| Cerrado o Descartado | En gestión (reabrir) | Comentario |

**Vencido**: abierto o en gestión con fecha de compromiso anterior a hoy (hora de Bogotá). El responsable debe ser un
admin activo con rol `sst`. El rol `consulta` ve todo, fotos incluidas, pero no cambia nada.

### Canal y QR

- El QR lleva siempre a `<portal>/sst/reportes/nuevo?empresa=CODIGO`. Con el canal externo, esa página redirige a la
  dirección configurada: **el QR impreso sirve para los dos canales**.
- Lleva el diseño de la marca (degradado y rana, `qrReportesSvg`). El destino va dibujado en el propio código: una
  imagen de QR hecha por fuera no se puede redirigir al portal, hay que generarla aquí.
- Usa el dominio desde donde se abre: descárgalo desde el portal de producción, no desde QA.
- Con el canal externo los reportes no llegan al panel ni a la campana, y "Mis reportes" no se puede abrir.

## Modelo de datos

- `reporte_categorias`: por empresa, con nombre único, `activa` y `orden`. No se borran: se desactivan, y siempre queda
  al menos una activa. Nueve por defecto.
- `reportes_condicion`: consecutivo único, persona, categoría, lugar, sede, descripción, foto y gestión. Un `check`
  impide cerrar sin acción correctiva. El consecutivo sale de una secuencia: puede saltarse números.
- `reporte_eventos`: historial (creación, estado, asignación, gestión y comentarios internos).
- `empresa_ajustes`: canal (`interno` | `externo`) y su URL https, que se conserva al volver al interno.
- Bucket privado `reportes`: 5 MB, solo JPG, PNG y WebP.
- Las empresas nuevas reciben categorías y canal por el trigger `empresas_reportes_por_defecto`. RLS activo y sin
  políticas: solo `service_role`.

## API

| Método y ruta | Quién | Qué hace |
| --- | --- | --- |
| `GET /api/publico/reportes/canal` `?empresa=` | Sin sesión | Canal, URL externa y código de empresa |
| `GET /api/publico/reportes/qr.svg` `?empresa=` | Sin sesión | QR con el dominio de la petición |
| `GET /api/reportes/formulario` · `/mios` | Trabajador o contratista | Categorías activas y sede · sus reportes |
| `POST /api/reportes` | Trabajador o contratista | Crea el reporte; `Idempotency-Key` evita duplicados |
| `POST /api/reportes/:id/foto` | Dueño del reporte | Sube la foto como cuerpo de la petición; una por reporte |
| `GET /api/admin/reportes` · `/:id` | Cualquier admin | Lista con contadores · detalle con historial |
| `PATCH /api/admin/reportes/:id` | Solo `sst` | Gestiona el reporte |
| `POST /api/admin/reportes/:id/foto/enlace` → `GET …/foto?t=` | Cualquier admin | Enlace de 60 s, atado a ese admin |
| `GET /api/admin/reportes/configuracion` | Cualquier admin | Categorías y canal |
| `POST …/categorias` · `PATCH …/categorias/:id` · `PUT …/categorias/orden` · `PUT …/canal` | Solo `sst` | Cambia la configuración |

Errores propios: `transicion_invalida` y `reporte_cambio` (otra persona lo actualizó antes) → 409;
`accion_correctiva_requerida` y `comentario_requerido` → 400; un reporte ajeno → 404; rol de consulta → 403
`solo_responsable_sst`. Todo cambio del panel y cada consulta de foto quedan en `audit_log` (`reporte_*`).

## Código

- `shared/src/reportesReglas.ts` (sin zod: transiciones, límites, vencimiento, filtros) y `shared/src/reportes.ts` (zod).
- Backend: `dominio/reportes.ts`, `aplicacion/reportes.ts` y `adminReportes.ts`, `puertos/reportes.ts`,
  `adaptadores/supabase/reportes.ts`, `http/rutas/reportes.ts` y `adminReportes.ts`.
- Frontend: `modules/sst/components/reportes/` y `pages/sst/reportes/nuevo.astro`;
  `modules/admin/components/reportes/`, `pages/admin/reportes/` y `pages/admin/configuracion/reportes.astro`.
- Pruebas: `frontend/tests/e2e/reporte-nuevo.spec.ts` y `reportes.spec.ts` (simulan el envío: no dejan datos).
