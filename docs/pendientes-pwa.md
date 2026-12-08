# PWA — pendientes que necesitan la base de datos o el backend

Durante la PWA (rama `feat/pwa-offline`) estuvo prohibido tocar la base de datos (migraciones, Supabase MCP,
`supabase/`). Lo que lo necesita queda aquí, con el motivo y lo que se hizo mientras tanto.

## 1. Clave de idempotencia en los envíos JSON del recorrido
- **Qué:** aceptar `Idempotency-Key` (como las subidas de la 0022) en `POST …/formatos/:id/enviar`,
  `…/cursos/:id/peligros`, `…/intentos/:id/respuestas` y `…/actividades/:id/completar`.
- **Por qué hace falta la BD:** guardar la clave con su respuesta (columna `clave_idempotencia` única por
  trabajador en `formatos_respuestas`, `identificaciones_peligros` e `intentos`, o una tabla
  `idempotencia (trabajador_id, clave, respuesta jsonb)`), igual que `contratista_archivos.clave_idempotencia`.
- **Mientras tanto:** la cola ya genera un UUID por envío y lo conserva en cada reintento; no se duplica porque
  el servidor tiene una regla propia por envío (409 `formato_enviado`, `peligros_registrados`,
  `intento_cerrado`), que la cola trata como "ya enviado". Lo que se pierde: en un reintento de algo que sí llegó,
  el cliente no recibe la respuesta original (p. ej. la calificación); la página la muestra al recargar.

## 2. "No poseo este documento" sin conexión
- **Qué:** encolar `POST /api/contratistas/documentos/:requisito/no-posee`.
- **Por qué no se hizo:** no es idempotente (cada llamada crea una novedad); para reintentarlo sin duplicar
  necesita la misma clave del punto 1 (columna en `contratista_requisitos` o la tabla de idempotencia).
- **Mientras tanto:** sin red muestra el error de siempre y se puede repetir al volver la señal.

