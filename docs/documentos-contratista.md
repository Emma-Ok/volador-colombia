# Documentos del contratista: ARL y aptitud médica (migración 0036)

La sección de documentos pide, en este orden: Cédula · Seguridad social · Certificado de afiliación ARL · Concepto de
aptitud médica laboral · Entrega de EPP · Inducción de tu empresa · Esquema de vacunación.

"Seguridad social" es el antiguo "Seguridad social / ARL": lo que ya se había subido sigue ahí.

## Qué pide cada documento nuevo

| Documento | Datos | Vence |
| --- | --- | --- |
| Certificado de afiliación ARL | Clase de riesgo (I a V) y fecha de expedición | 30 días después de la expedición |
| Concepto de aptitud médica laboral | Fecha y tipo de examen, concepto del médico y autorización (Ley 1581) | 365 días después del examen |

Los dos son obligatorios y no admiten "No poseo este documento". La vigencia y esa opción se cambian en
**Contenido → Programas**. Un documento que ya llega vencido no se recibe.

## Quién ve el dato de salud

- Solo el responsable SST abre el archivo y el concepto (botón **Ver concepto**). Cada vista o descarga deja una fila
  `ver_documento_sensible` en `audit_log`, con el requisito y sin el contenido.
- El rol consulta ve solo el estado. Si intenta abrirlo recibe 403, y queda el intento (`contratista_denegado`).
- La ficha, la lista, el CSV y las notificaciones nunca traen el concepto.
- El archivo va en el bucket privado `contratistas`, bajo `sensibles/`. Con el soporte se guarda la fecha y la versión del
  texto que la persona autorizó (`AUTORIZACION_SALUD`): si cambia el texto, hay que cambiar la versión.

Con concepto **Aplazado** o **No apto** el documento no se puede aprobar y los responsables SST reciben una notificación
que solo dice "requiere revisión".

## Contratistas que ya estaban aprobados

La exigencia aplica a todos, también a quien empezó con una versión anterior del programa. Quien ya tenía todo aprobado
recibe un aviso en su bandeja y aparece con documentos pendientes. Los certificados emitidos no cambian; para renovarlos
hacen falta los dos documentos.

## Despliegue

La migración 0036 y el Worker de la API salen juntos: la versión anterior no reconoce los documentos nuevos.
