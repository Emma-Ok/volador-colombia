# Pendientes de seguridad · gestor de contenido y videos

Hallazgos de la revisión de seguridad de `main...feat/gestor-contenido` que **no** se corrigieron en la fase 2.
Corregidos: Media 1 y Baja 5 (migraciones 0023 y 0024), Media 2, Bajas 3, 4 y 8 (ver `docs/progreso-fases.md`).

| # | Severidad | Hallazgo | Dónde | Propuesta |
|---|-----------|----------|-------|-----------|
| 6 | Baja | Un Video ID registrado a mano queda `listo` con la duración que escribe el admin, sin verificarla en Stream. Una duración menor a la real deja completar el módulo antes de verlo. | `backend/src/services/contenidoService.ts` (`registrarManual`) | Con Stream configurado, leer la duración de Stream y rechazar el registro si no coincide (o marcarlo `procesando` hasta confirmarla). |
| 7 | Baja | `direct_upload` de Stream se pide sin `allowedOrigins`, sin `expiry` corto y sin `requireSignedURLs`; tampoco hay límite de subidas por admin. | `backend/src/adaptadores/stream/cloudflareStream.ts` (`crearSubida`) | Enviar `allowedOrigins` (el dominio del portal), `expiry` de 30–60 min y `requireSignedURLs` si se exige reproducción firmada; límite por admin y hora en `audit_log`. |
| 9 | Baja (resuelto: la lista usa la respuesta de Stream de los últimos 30 s, `adaptadores/cache/stream.ts`) | `GET /api/admin/contenido/videos` consultaba Stream por cada video no listo en cada carga de la lista (latencia y cuota de la API de Cloudflare). | `contenidoService.ts` (`videosDe` → `sincronizarVideo`) | Sincronizar solo los videos con `updated_at` de más de N segundos o limitar a los K más recientes; el botón "Actualizar estado" queda para el resto. |
| 11 | Info | `cursos.video_id` → `videos.id` no tiene FK compuesta con la empresa: la base no impide asignar un video de otra empresa (hoy lo impide el servicio con `videos.find(id, empresaId)`). | migración 0018 | Migración nueva: `unique (id, empresa_id)` en `videos` y FK compuesta `(video_id, empresa_id)` en `cursos`. |
| 12 | Info | La asignación de video es inmediata (no versionada): el avance de quien ya vio parte del video anterior se conserva sobre el nuevo. | `asignarVideo` | Documentarlo en la guía del responsable SST o reiniciar `progreso_video` no completado del curso al cambiar de video (con auditoría). |
| 13 | Info | La CSP permite `connect-src https://*.cloudflarestream.com` y `upload.videodelivery.net` sin fijar el host de la URL de subida que devuelve el backend. | `frontend` (CSP) y `VideosPanel` | Validar en el navegador que `uploadUrl` sea `https://upload.videodelivery.net/…` antes de subir. |

Fuera de alcance de esta lista: 10 (las migraciones 0016–0019 no son idempotentes; ya están aplicadas y no se editan).
