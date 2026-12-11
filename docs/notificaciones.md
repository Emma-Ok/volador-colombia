# Notificaciones del panel (fase 1)

Avisos para los administradores cuando pasa algo en el recorrido. El responsable SST los configura desde el panel, sin
tocar código. Migración `0028_notificaciones` (dev y QA desde el 2026-12-09).

## Para el responsable SST

- **Campana** (encabezado del panel): muestra cuántas notificaciones sin leer tienes. Se actualiza cada 60 segundos
  y al volver a la pestaña. Al abrirla ves las 10 últimas; tocar una la marca como leída y te lleva a la persona.
  "Marcar todas como leídas" y "Ver todas" están en el mismo desplegable.
- **`/admin/notificaciones`**: todas tus notificaciones, con filtros (todas o no leídas, y prioridad) y páginas de 20.
- **`/admin/configuracion/notificaciones`** (solo rol `sst`; el de consulta recibe 403): una tarjeta por evento con
  - interruptor de activa;
  - prioridad (alta, media, baja);
  - título y mensaje con **variables** entre llaves; los chips debajo de cada campo insertan la variable donde está
    el cursor y solo aparecen las que admite ese evento;
  - vista previa con datos de ejemplo;
  - destinatarios: todos los responsables SST activos, o administradores específicos (también de consulta);
  - días (solo "inscripción estancada").

  Cada tarjeta se guarda por separado y pide confirmación. Los cambios aplican a las notificaciones siguientes; las
  ya enviadas no cambian (se guardan con el texto ya armado).

| Evento | Cuándo se crea | Variables | Prioridad por defecto |
| --- | --- | --- | --- |
| Reporte de peligros nuevo | El trabajador registra su identificación de peligros | `{nombre}` `{sede}` `{curso}` | Alta |
| Evaluación reprobada sin intentos | Reprueba el último intento permitido (debe volver a ver el video) | `{nombre}` `{sede}` `{curso}` | Alta |
| Certificado emitido | Se emite el certificado del programa (solo la primera vez) | `{nombre}` `{sede}` `{programa}` | Baja |
| Formato firmado | Envía un formato digital que lleva firma | `{nombre}` `{sede}` `{formato}` | Media |
| Reporte de acto o condición insegura | Un trabajador o contratista envía un [reporte](reportes-condicion.md) (migración 0029) | `{consecutivo}` `{tipo}` `{categoria}` `{lugar}` `{nombre}` | Alta |
| Inscripción estancada | Cada día a las 7:00 a. m., a quien lleva varios días sin avanzar ([plazos](recordatorios-vencimiento.md)) | `{nombre}` `{sede}` `{programa}` `{dias}` | Media |
| Certificado por vencer | Con la anticipación configurada, una vez por certificado (migración 0032) | `{nombre}` `{sede}` `{programa}` `{vence}` | Media |
| Certificado vencido | El día siguiente al último de vigencia, una vez por certificado (migración 0032) | `{nombre}` `{sede}` `{programa}` `{vence}` | Alta |

Las notificaciones **nunca** incluyen datos de salud, respuestas de formatos ni de evaluaciones, cédula ni fecha de
expedición: solo nombre, sede, curso, programa o formato (en los reportes: consecutivo, tipo, categoría y lugar) y un
enlace interno del panel. Si la persona no tiene sede, el
texto dice "sin sede registrada".

**Certificado incompleto.** Si un certificado sale sin el logo o alguna firma, llega un aviso de prioridad alta a todos los
responsables SST. No tiene regla: no se puede apagar ([Logo, firmas y cargos](logo-y-firmas.md)).

## Modelo de datos

- `notificacion_reglas`: una por empresa y evento (`unique (empresa_id, evento)`), con `activa`, `prioridad`,
  `titulo_plantilla` (≤ 120), `mensaje_plantilla` (≤ 500), `parametros` (`{"dias": 1–90}` para la inscripción
  estancada), `destinatarios` (`todos_sst` | `especificos`) y `admins_destino` (1–50 si son específicos).
- `notificaciones`: una fila por destinatario con título y mensaje **ya renderizados**, `enlace` (solo rutas
  `/admin/...`), `entidad_tipo`/`entidad_id`, `leida_en` y `creada_en`. Índice `(admin_id, leida_en)`.
- Eventos y prioridades: `text` con `check`, como el resto del esquema (no tipos enum de Postgres).
- Reglas por defecto: `notificacion_reglas_por_defecto(empresa)` (idempotente). La migración la aplica a las empresas
  existentes y el trigger `empresas_notificacion_reglas` a las que se creen después.
- RLS activo y sin políticas; solo `service_role` tiene permisos (el frontend nunca habla con Supabase).

## Código

- `shared/src/notificacionesReglas.ts` (`@volador/shared/notificaciones-reglas`, sin zod, también en el navegador):
  eventos, variables por evento, `renderizarPlantilla`, `erroresPlantilla`, límites y datos de ejemplo.
- `shared/src/notificaciones.ts`: esquemas zod de regla, notificación, lista, filtros y actualización (rechaza
  variables que el evento no admite y destinatarios o parámetros incoherentes).
- Backend: `aplicacion/notificaciones.ts` (caso de uso), `dominio/notificaciones.ts` (destinatarios, valores,
  enlace), `puertos/notificaciones.ts` y `adaptadores/supabase/notificaciones.ts`.
- `notificar(evento, contexto)` **nunca rompe la acción original**: si algo falla, deja el log
  `notificacion_fallida` (sin datos personales) y sigue. Se llama desde peligros, evaluación (último intento
  reprobado), certificados (solo al crear), formatos (con firma) y reportes de condición (solo al crear).
- Frontend: `modules/admin/components/notificaciones/`, `services/useCampana.ts`,
  `services/useReglaNotificacion.ts` y las páginas `pages/admin/notificaciones.astro` y
  `pages/admin/configuracion/notificaciones.astro`.

## API (`/api/admin/notificaciones`, exige sesión del panel)

| Método y ruta | Quién | Qué hace |
| --- | --- | --- |
| `GET /` `?noLeidas=1&prioridad=alta&pagina=1&porPagina=20` | Cualquier admin | Sus notificaciones (`items`, `total`, `noLeidas`) |
| `GET /conteo` | Cualquier admin | `{ noLeidas }` |
| `POST /:id/leer` | Cualquier admin | Marca una suya (la de otro admin → 404) |
| `POST /leer-todas` | Cualquier admin | Marca todas las suyas |
| `GET /reglas` | Solo `sst` (403 `solo_responsable_sst`) | Reglas de su empresa y admins que pueden recibirlas |
| `PUT /reglas` `{ reglas: [...] }` | Solo `sst` | Actualiza reglas; `audit_log` `notificacion_regla_actualizada` con antes y después |

Errores: variable no permitida → 400; destinatario que no es admin activo de la empresa → 400
`destinatario_invalido`.

## Fase 2 (pendiente)

- Aviso por correo, si se pide (hoy solo campana y bandeja).
