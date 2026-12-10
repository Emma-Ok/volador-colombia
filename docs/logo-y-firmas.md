# Logo, firmas y cargos de los certificados

Pantalla del panel: `/admin/configuracion/empresa` (pestaña **Logo y firmas**). Solo la ve el rol `sst`; el rol
`consulta` recibe 403 y no ve la pestaña.

## Para el responsable SST

1. Elige el logo y las firmas: PNG o JPG de hasta 500 KB. Para las firmas, recorta al trazo y, si puedes, usa PNG con
   fondo transparente. El navegador reduce las imágenes grandes a 1200 px.
2. Escribe el **cargo** de cada firmante (hasta 80 caracteres). Va bajo su nombre, con la letra que haga falta para que
   quepa. El nombre, el NIT y la licencia no se editan aquí.
3. **Ver vista previa** abre un certificado de muestra con una persona ficticia y la marca "VISTA PREVIA". No guarda nada.
4. **Guardar cambios** guarda todo junto.

Qué cambia y qué no:

- Los cambios aplican a los certificados **nuevos**. Los emitidos conservan su logo, sus firmas y sus cargos, incluso si
  su PDF se vuelve a generar.
- El logo también sale en los formatos que se firmen desde ese momento. Sin logo cargado, se usa el del formato original.
- Mientras falte una imagen, la pantalla muestra un aviso fijo. Si un certificado sale incompleto, llega además una
  notificación de prioridad **alta** a todos los responsables SST; no depende de las reglas y no se puede apagar.

| Qué pasó | Qué queda |
| --- | --- |
| La imagen no estaba cargada al emitir | Ese certificado se queda sin ella. Los siguientes salen completos cuando la cargues. |
| Estaba cargada, pero no se pudo leer | El PDF incompleto no se guarda: la próxima descarga lo intenta de nuevo. |

## Datos (migración 0030)

- `empresas`: `logo_path`, `firma_sst_path`, `firma_representante_path`, `responsable_sst_cargo` y
  `representante_legal_cargo`. Las columnas `logo_url`, `firma_sst_url` y `firma_representante_url` quedan sin uso.
- Bucket privado `empresa-marca`: `<empresa_id>/<imagen>-<aleatorio>.<png|jpg>`. Cada cambio sube un archivo nuevo y
  **los anteriores no se borran**: los certificados emitidos los siguen usando. No limpiar este bucket a mano.
- `certificados.datos` guarda `imagenes` (las rutas) y los dos cargos. Los certificados anteriores a la 0030 no tienen
  esas claves y se regeneran sin imágenes.
- `notificaciones.evento` admite `certificado_sin_imagen`, sin fila en `notificacion_reglas`.

## API (`/api/admin/empresa`, rol `sst`)

| Ruta | Qué hace |
| --- | --- |
| `GET /` | Nombre, NIT, firmantes y estado de cada imagen (`cargada`, `sin_cargar`, `no_disponible`). |
| `PUT /` | Guarda lo que cambia: `{imagenes?, cargoResponsableSst?, cargoRepresentanteLegal?}`. Imagen en base64; `null` la quita. |
| `POST /vista-previa` | El mismo cuerpo. Devuelve el PDF de muestra. |
| `GET /imagenes/:tipo` | La imagen actual (`logo`, `firma_sst`, `firma_representante`). |

En `audit_log`: `empresa_marca_actualizada` (antes y después con rutas y cargos, más el SHA-256 de cada archivo) y
`empresa_firma_consultada` (cada vez que se abre una firma). Nunca se guarda la imagen en la auditoría.

El servidor revisa el tipo real, el peso, las medidas (2000 px) y que el PNG esté íntegro, y prueba la imagen en un PDF
antes de guardarla. El PNG se revisa **antes** de abrirlo porque pdf-lib no termina nunca con uno cortado.

Código: `backend/src/aplicacion/adminEmpresa.ts` y `marca.ts`, `backend/src/dominio/marca.ts`,
`shared/src/empresa.ts` y `empresaReglas.ts`, `frontend/src/modules/admin/components/empresa/`.
