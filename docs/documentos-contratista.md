# Documentos del contratista: ARL, aptitud médica y vacunas (migraciones 0036 a 0038)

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

## Vacunas por dosis

Se piden **tétano** (3 dosis: la segunda a los 28 días y la tercera a los 180) y **fiebre amarilla** (1 dosis). La
hepatitis B se retiró en la 0038: lo que ya estaba guardado se conserva, pero no se muestra ni cuenta.

El responsable SST aprueba o rechaza **cada dosis**. El estado de la vacuna lo calcula el servidor al leer
(`calcularVacuna`, en `shared/src/contratistas/vacunas.ts`):

| Estado de la vacuna | Cuándo | ¿Cumple? |
| --- | --- | --- |
| Esquema completo | Todas las dosis aprobadas | Sí |
| Al día | Lo cargado está aprobado y a las demás aún no les toca | Sí |
| Por revisar | Hay una dosis cargada sin revisar | No |
| Atrasada | Pasó la fecha de una dosis más el margen (30 días) | No |
| Con dosis rechazada | Hay una dosis rechazada sin volver a cargar | No |
| Pendiente | Falta la primera dosis | No |

- Una dosis que aún no toca muestra "desde" qué fecha corresponde. Se puede cargar antes.
- Intervalo corto, fechas fuera de orden o futuras: advertencia para el responsable SST, sin bloquear.
- Rechazar exige un motivo. La persona recibe un aviso en el portal y vuelve a cargar solo esa dosis.
- Una dosis atrasada genera un solo aviso (tarea diaria) y sale en los vencimientos del panel como "Vacuna atrasada". Sin correo.
- Un certificado de ingreso ya emitido no cambia aunque después se atrase una dosis.
- Las dosis, los días y el margen se cambian en **Configuración → Plazos**. Si la versión del programa fija el número de
  dosis (**Contenido → Programas**), manda ese número.
- Las vacunas son dato de salud, como el concepto médico: el rol consulta ve solo el estado de cada dosis. Cada carné
  que abre el responsable SST deja una fila `ver_documento_sensible`; cada revisión, una `revisar_dosis_vacuna`.
- Aprobar o rechazar la vacuna completa (la ruta anterior) responde 410.

## Contratistas que ya estaban aprobados

La exigencia aplica a todos, también a quien empezó con una versión anterior del programa. Quien ya tenía todo aprobado
recibe un aviso en su bandeja y aparece con documentos pendientes. Los certificados emitidos no cambian; para renovarlos
hacen falta los dos documentos.

## Despliegue

La migración 0036 y el Worker de la API salen juntos: la versión anterior no reconoce los documentos nuevos. Lo mismo
vale para las 0037 y 0038: el Worker anterior no marca las vacunas como dato sensible y la base rechazaría las cargas.
