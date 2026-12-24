# Documentación de Volador Colombia

| Documento | Para quién | Qué encuentras |
| --- | --- | --- |
| [01 · Qué se construyó](01-que-se-construyo.md) | Dueño del proyecto | Resumen, qué hace cada fase, diagramas y lo que queda pendiente. |
| [02 · Cómo probarlo](02-como-probarlo.md) | Desarrollo / pruebas | Arrancar en local, usuarios de prueba, guion de prueba completo, demo con túnel y problemas comunes. |
| [Despliegue QA](deploy-qa.md) | Desarrollo / pruebas | URLs del ambiente QA, secretos (solo nombres), comandos para volver a desplegar, prueba de humo y admin de prueba. |
| [03 · Correo y dominios](03-correo-y-dominios.md) | Desarrollo / despliegue | Dominios de producción y QA, SMTP de Auth con Resend y checklist de Supabase por ambiente. |
| [Plantillas de correo](plantillas-correo/README.md) | Desarrollo / despliegue | Textos en español de los correos del panel (Magic Link y Confirm signup), para pegar en el dashboard de Supabase. |
| [03 · Guía del trabajador](03-guia-trabajador.md) | Trabajadores | Cómo hacer la capacitación desde el celular, paso a paso. |
| [04 · Guía del responsable SST](04-guia-administrador.md) | Responsable SST | Uso del panel `/admin`: cumplimiento, registro, seguimiento, certificados y exportaciones. |
| [Evaluaciones](evaluaciones.md) | Responsable SST / desarrollo | Tipos de pregunta, preguntas por grupos, nota sin las preguntas para revisar, intentos y reinicio automático. |
| [Inducción general](induccion-general.md) | Responsable SST / desarrollo | Qué es, publicación, «Asignar a activos», personas de prueba, CSV de peligros, certificado IND, avisos y firma escrita. |
| [Notificaciones del panel](notificaciones.md) | Responsable SST / desarrollo | Campana, bandeja y configuración de reglas por evento; modelo de datos, API, permisos y fase 2. |
| [Reportes de actos y condiciones inseguras](reportes-condicion.md) | Responsable SST / desarrollo | Cómo se reporta, gestión en el panel, categorías, canal y QR; modelo de datos, API y permisos. |
| [Logo, firmas y cargos](logo-y-firmas.md) | Responsable SST / desarrollo | Qué llevan los certificados nuevos, vista previa, avisos cuando falta una imagen, datos y API. |
| [Retirar personas](retirar-personas.md) | Responsable SST / desarrollo | Retirar, reactivar y marcar cuentas de prueba: qué deja de contar, datos y API. |
| [Recordatorios y reinducción](recordatorios-vencimiento.md) | Responsable SST / desarrollo | Plazos, avisos, vencimiento y ciclos; tarea diaria, API y despliegue conjunto de la migración y el Worker. |
| [Rendimiento y caché](rendimiento-cache.md) | Desarrollo | Cómo medir la API, dónde corre el Worker, qué se guarda en memoria (y qué nunca) y caché del navegador. |

Las capturas están en [`img/`](img/). Se regeneran con `pnpm docs:capturas` (con la app corriendo) y los enlaces
se revisan con `pnpm docs:verificar`.
