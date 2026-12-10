# Plantillas de correo de Supabase Auth

Copia de referencia de los correos del ingreso al panel, en español. Guardar un cambio aquí **no** lo aplica: en cada
proyecto (dev, QA, producción) se pegan a mano en el dashboard, en **Authentication → Emails → Templates**.

| Archivo | Plantilla del dashboard | Asunto | Cuándo se envía |
| --- | --- | --- | --- |
| [magic_link.html](magic_link.html) | Magic Link | Tu código de acceso al panel SST | Ingreso de un admin que ya entró antes |
| [confirmation.html](confirmation.html) | Confirm signup | Confirma tu acceso al panel SST | Primer ingreso de un admin |

Las dos llevan el código `{{ .Token }}` y el enlace `{{ .ConfirmationURL }}`; el panel acepta cualquiera. Dicen que
vencen en 60 minutos: mantén *Email OTP Expiration* en `3600` s. El resto de la configuración está en
[Correo y dominios](../03-correo-y-dominios.md#checklist-de-supabase-por-ambiente).
