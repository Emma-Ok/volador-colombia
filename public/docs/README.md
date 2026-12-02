# Documentos descargables (SG-SST)

Coloca aquí los PDF oficiales con el nombre exacto `[codigo].pdf`. Se sirven en `/docs/[codigo].pdf`
y los referencia `src/modules/sst/data/cobrasco.data.ts` (campo `downloadUrl`).

Archivos esperados por la inducción del Proyecto Cobrasco:

- `TH-FOR-011.pdf` — Formato de autorización
- `SST-FOR-093.pdf` — Formato de evaluación
- `SST-FOR-011.pdf` — Matriz de perfil
- `SST-FOR-057.pdf` — Reporte de condiciones de salud

Al subir un PDF, quita `isPlaceholder: true` de su actividad en `cobrasco.data.ts`: así se activa la
vista previa en el panel de detalle (mientras tanto muestra "Formato en preparación").

Si agregas un formato nuevo, súbelo aquí y declara la actividad en el archivo de datos; no edites componentes.
