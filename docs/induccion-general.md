# Inducción de trabajadores y contratistas (general)

Guía corta. Migraciones `0040` y `0041` (programa, certificado y evaluación) y `0042` (firma escrita en los formatos).
Dev y QA desde el 2026-12-18.

## Qué es

Un programa **independiente** (audiencia `induccion`, la tercera junto a `trabajador` y `contratista`) que toman las
dos clases de persona: un módulo con **video → evaluación (5 preguntas) → identificación de peligros con preguntas
abiertas**; la asistencia se registra sola. No toca el programa de trabajadores ni el de contratistas, ni sus
certificados. Se creó en **borrador**: nada está publicado ni asignado.

## Dónde la ve la persona

Vive en el **sidebar del recorrido** (`/sst` o `/contratistas`), como una sección más con su avance: en trabajadores,
después de **Formatos** y antes de **Módulos**; en contratistas, de primera. Solo aparece si la
inducción está **publicada** y la persona está **inscrita**; mientras sea borrador no se ve. Su recorrido propio está
en `/induccion` (sin sesión lleva a ingresar y vuelve), con sus avisos y su certificado.

## Cómo se publica (lo hace el responsable SST)

1. **Contenido → Programas** → «Inducción de trabajadores y contratistas» (borrador v1). Revisa el video, la
   evaluación (5 preguntas de 20 puntos; aprueba con 80, es decir 4 de 5; 20 intentos) y las preguntas de peligros.
2. **Publicar**. El gestor no deja publicar si falta una obligatoria, el video no está listo o la evaluación no tiene
   preguntas; muestra el resumen de cambios antes de confirmar. Queda en `audit_log` con tu cuenta.
3. **Asignar a activos**: inscribe en la versión publicada a todas las personas activas (trabajadores y contratistas)
   que aún no la tienen. No cambia a nadie más y repetirlo no duplica. Responde «Inscritas N personas».

Quien ya empezó una versión termina con la suya; una versión nueva se asigna con el mismo botón.

## En el panel

- **Resumen**: asignadas, completadas y pendientes de la inducción (con «Ver pendientes»). Cuenta solo a la gente
  vigente (activa y no de prueba).
- **Interruptor «Incluir personas de prueba»** (lista de personas y resumen; solo rol `sst`): suma también a las
  activas marcadas como de prueba. Apagado, no cuentan.
- **Filtro «Inducción de trabajadores y contratistas»** en la lista: Asignada, Sin asignar, Pendiente, Completada.
- **Ficha de la persona**: estado, pasos, intentos de la evaluación, certificado y, solo para rol `sst`, el texto de
  sus respuestas de peligros y los datos con los que las envió.
- **CSV de peligros**: «Descargar respuestas de peligros de la inducción» (`/api/admin/induccion/peligros.csv`; solo
  rol `sst`, queda en `audit_log`).

## Certificado IND

Al completar el módulo se emite el certificado con código **`IND-0001`, `IND-0002`…**: un consecutivo **sin huecos**
(se asigna en la misma transacción; si algo falla no se gasta el número). Mismo PDF con QR y misma verificación
pública (`/verificar/<código>`); la intensidad horaria sale del programa publicado. Los certificados `VC-…` siguen
siendo válidos y no cambian.

## Avisos al panel

- **`induccion_completada`** («Inducción general completada: {nombre}»): al emitirse un `IND-`; lleva a la sección de
  la ficha. Regla creada **encendida** (se apaga en `/admin/configuracion/notificaciones`). Reemplaza al aviso genérico
  `certificado_emitido` para esta inducción.
- **`reporte_riesgo_nuevo`**: al enviar la persona sus respuestas de peligros (también en la inducción).
- La persona recibe sus propios avisos de plazo y recordatorio de pendientes en `/induccion/avisos`.

## Firma escrita en los formatos (0042)

Quien no logra firmar en el recuadro toca «¿No puedes firmar? Escribe tu nombre»: escribe su nombre como está
registrado (sin importar tildes, mayúsculas ni espacios dobles) y marca la aceptación. El servidor compara el nombre
(nunca confía en el cliente) y guarda tipo, nombre, fecha y hora, IP (hash) y user agent. El PDF dibuja el nombre con
la fuente manuscrita Caveat (licencia OFL, empaquetada en el repo) y la leyenda «Firmado electrónicamente por … · CC …
· fecha y hora». La ficha del panel indica si fue «Firma trazada» o «Firma escrita». Lo ya firmado no cambia.
