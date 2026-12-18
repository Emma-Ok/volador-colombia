# Documentos descargables (SG-SST)

Los formatos oficiales viven en `public/docs/sst/` con nombres en minúsculas, sin espacios ni tildes, y su
extensión real (`.docx`, `.xlsx`, `.pdf`). Se sirven en `/docs/sst/<archivo>` y los referencia
`src/modules/sst/data/cobrasco.data.ts` (campos `downloadUrl`, `fileType`, `fileSizeBytes` y `downloadFileName`).

| Código      | Archivo                                                         |
| ----------- | --------------------------------------------------------------- |
| TH-FOR-011  | `sst/th-for-011-autorizacion-tratamiento-datos-uso-imagen.docx` |
| SST-FOR-093 | `sst/sst-for-093-evaluacion-induccion-reinduccion.docx`         |
| SST-FOR-011 | `sst/sst-for-011-matriz-perfil-sociodemografico.xlsx`           |
| SST-FOR-057 | `sst/sst-for-057-reporte-condiciones-salud.docx`                |

La guía `sst/capacitacion-ipvrdc.pdf` se publica en la biblioteca de capacitaciones (`trainings.data.ts`).

Al reemplazar un archivo, actualiza su `fileSizeBytes` en los datos (la prueba `tests/e2e/formats.spec.ts` lo
compara con el archivo). Si agregas un formato nuevo, súbelo aquí y declara la actividad en el archivo de datos;
no edites componentes.
