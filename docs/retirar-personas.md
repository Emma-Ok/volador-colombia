# Retirar personas y cuentas de prueba

Para quien ya no hace parte de la nómina (trabajador o contratista). **No se borra nada**: certificados, firmas,
intentos y reportes quedan como historial, y el QR de sus certificados sigue verificándose.

## Para el responsable SST

- **Retirar:** en la ficha, tarjeta **Situación** → **Retirar**, escribe el motivo (3 a 200 caracteres) y confirma.
- **Ver a los retirados:** en **Personas registradas**, filtro **Mostrar: Retiradas** (fecha y motivo en cada fila).
- **Reactivar:** en su ficha → **Reactivar**. Sigue la inducción donde la dejó; el retiro anterior queda en la auditoría.
- **Cuenta de prueba:** interruptor en la misma tarjeta, para cuentas internas. Se ven con **Mostrar: De prueba**.

Una persona retirada que intenta ingresar con sus datos correctos ve "Tu acceso está inactivo, comunícate con SST". Si
tenía la sesión abierta, se le cierra. Su ficha queda de solo lectura. El rol `consulta` ve todo esto sin botones.

| Dónde | Retirada | De prueba |
| --- | --- | --- |
| Ingreso al portal | No | Sí |
| Resumen, lista por defecto y panel de contratistas | No cuenta | No cuenta |
| CSV de cumplimiento y de contratistas, matriz SST-FOR-011 | No sale | No sale |
| Notificaciones del panel | No genera | No genera |
| Reportes de actos y condiciones; consolidado y CSV de peligros | **Sigue contando** | No cuenta |

Importar un CSV o crear a alguien con la cédula de una persona retirada no la reactiva: responde "Está retirada;
reactívala desde su ficha."

## Datos (migración 0031)

- `trabajadores`: `estado` (`activo` | `retirado`), `fecha_retiro`, `motivo_retiro`, `retirado_por`, `es_prueba` y
  `vigente`. En la API el estado se llama `situacion`, para no confundirlo con el avance ("En progreso").
- **`vigente` es la única definición de quién cuenta** (columna generada: activo y no de prueba). Una consulta nueva del
  panel filtra por `vigente`, o por `es_prueba` si los retirados deben seguir contando. No repetir la condición.
- `admin_listar_personas_situacion` es la lista con `p_situacion`. `admin_listar_personas` conserva su firma.

## API (`/api/admin/trabajadores/:id`, rol `sst`; sirve para trabajadores y contratistas)

| Ruta | Cuerpo | Auditoría |
| --- | --- | --- |
| `POST /retirar` | `{motivo}` | `retirar_persona` |
| `POST /reactivar` | `{}` | `reactivar_persona` |
| `PATCH /prueba` | `{esPrueba}` | `marcar_prueba` |

Cada acción guarda antes y después; el intento del rol `consulta` (403) queda como `situacion_denegada`. Editar,
reiniciar, revocar, revisar requisitos o certificar a una persona retirada → 409 `persona_retirada`.

Código: `backend/src/aplicacion/situacion.ts`, `shared/src/situacion.ts` y
`frontend/src/modules/admin/components/SituacionCard.tsx`.
