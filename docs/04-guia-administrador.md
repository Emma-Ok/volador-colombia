# Guía del responsable SST (panel de administración)

> El panel está en `/admin` (por ejemplo, `http://localhost:4321/admin` en desarrollo). Solo ves los
> trabajadores de **tu empresa**. Todo lo que haces queda registrado en una bitácora.

## 1. Ingresar con el enlace del correo

No hay contraseña. Cada vez recibes un correo nuevo.

1. Abre `/admin`. Escribe el correo con el que te registraron y toca **Enviar enlace**.

   ![Ingreso al panel: campo de correo](img/admin-ingresar.png)

2. La pantalla dice "Te enviamos un correo. Ábrelo y toca el enlace, o escribe el código si lo trae".
3. Abre el correo (revisa también no deseado) **en el mismo computador** y toca el enlace: entras directo al panel.
   Si el correo trae un código de números, también puedes escribirlo y tocar **Ingresar**.

   ![Paso del correo: enlace o código](img/admin-codigo.png)

Ten en cuenta:

- Por seguridad, la pantalla dice lo mismo aunque el correo no esté autorizado.
- Cada enlace sirve **una sola vez** y vence en **1 hora**. Si dice "El enlace venció o ya se usó", toca **Pedir un
  nuevo enlace** y abre el correo más reciente.
- Tras 5 correos pedidos o 5 intentos fallidos, debes esperar **15 minutos**.
- La sesión dura **8 horas**. Para salir, toca **Salir**.
- ¿Tu correo no está autorizado? Lo da de alta el equipo técnico con `pnpm admin:crear` (ver el README).

> **Rol de consulta.** Quien entra con ese rol ve el panel y descarga los certificados y los CSV, pero no cambia nada:
> no le aparecen los botones de registrar, importar, editar, reiniciar, retirar ni revocar, y el servidor rechaza esas
> acciones. Los datos de salud y los soportes de los contratistas son solo del responsable SST.

## 2. Leer el resumen de cumplimiento

La pantalla principal muestra arriba cuatro cifras (Personas, Cumplimiento, Completados y Vencidos) y, debajo, cuatro
pestañas: **Personas** (la lista), **Capacitación** (programas activos, en progreso, sin iniciar, certificados y la tabla
por tipo), **Vencimientos** (certificados y plazos) y **Descargas**. La pestaña abierta queda en la dirección de la página.
Las cifras cuentan a **trabajadores y contratistas**; cada persona se mide con el programa de su tipo:

| Tarjeta | Qué significa |
| --- | --- |
| Personas | Total registradas en tu empresa (trabajadores + contratistas). |
| Cumplimiento | % de personas con su programa completo y certificado válido. |
| Completados | Tienen certificado válido (no revocado y, en contratistas, sin vencer). |
| En progreso | Empezaron pero no han terminado (o les revocaron el certificado, o se les venció). |
| Sin iniciar | No han empezado. |
| Certificados | Emitidos; si hay revocados, lo indica. |

En la pestaña Capacitación, la tabla **Por tipo** repite esos conteos separados en Trabajador y Contratista (la suma es la de las
tarjetas).

![Resumen de cumplimiento y tabla de trabajadores](img/admin-resumen.png)

En la tabla ves, por persona: nombre y cédula, **tipo**, **empresa** (la empresa contratista; "—" para un
trabajador), **fecha de registro**, estado, **actividades completadas (N/total de su programa)**, % del video,
mejor puntaje, si reportó peligros y la fecha del certificado. Al tocar un contratista se abre su ficha de
contratista (soportes y certificado de ingreso).

**Buscar y filtrar:** escribe nombre o cédula en el buscador, elige **Estado** y/o **Tipo** o marca **Formatos
pendientes**: la lista se actualiza sola y debajo ves cuántas personas hay. **Limpiar filtros** los quita. Los filtros
quedan en la dirección de la página: puedes copiarla y compartirla con otro administrador. La tabla muestra 20 por página.
La lista trae a las personas activas; con **Mostrar** ves a las **Retiradas** o las cuentas **De prueba**.

![Búsqueda por apellido](img/admin-buscar.png)

## 3. Registrar trabajadores

El trabajador solo puede entrar si está registrado **con su fecha de expedición**. Con su cédula, esa fecha y el
código de la empresa ya puede hacer la capacitación. La fecha está en el reverso de la cédula; pídela al vincularlo.

Quien no tiene fecha aparece con la marca **Sin fecha** en la lista (y un aviso en el resumen): no puede entrar
hasta que la registres en su ficha (**Editar datos**) o por CSV. La fecha no sale en el certificado ni en las
exportaciones.

### Uno a uno

1. Toca **Nuevo trabajador**.
2. Llena **Cédula** (solo números, 5 a 15 dígitos), **Nombre completo**, **Cargo** (opcional), **Fecha de
   expedición de la cédula** (día, mes y año; obligatoria) y **Tipo de vinculación** (Trabajador o Contratista).
3. Toca **Guardar**. Te lleva a su ficha.

![Formulario de nuevo trabajador](img/admin-nuevo.png)

### En bloque con un CSV (Excel)

1. Toca **Importar CSV** y luego **Descargar plantilla**.
2. Ábrela en Excel y llena una fila por trabajador con las columnas `cedula`, `nombre`, `cargo`, `tipo` y
   `fecha_expedicion` (`14/02/2009` o `2009-02-14`). Sin fecha la fila se importa, pero ese trabajador queda
   "Sin fecha" y no puede entrar.
3. Guárdala como **"CSV UTF-8 (delimitado por comas)"**. Sirve separado por `;` o por `,`.
4. En **Archivo CSV** elige el archivo y toca **Importar**.

   ![Ventana de importación con la plantilla](img/admin-importar.png)

5. Lee el resultado: cuántos se **crearon**, cuántos se **actualizaron** y cuáles filas tienen **error**.
   Las filas con error no se importan: corrígelas y vuelve a subir solo esas (o el archivo completo).

   ![Resultado de la importación con filas con error](img/admin-importar-resultado.png)

Si una cédula **ya existe**, se actualizan su nombre, cargo, tipo y fecha (no se duplica ni pierde su avance). Una
fecha vacía no borra la que ya estaba registrada.

**Errores típicos**

| Mensaje | Qué pasó | Cómo arreglarlo |
| --- | --- | --- |
| "Escribe el número de cédula, solo números (5 a 15 dígitos)." | La cédula tiene puntos, letras o espacios. | Deja solo los números. En Excel, formatea la columna como texto. |
| "El tipo debe ser Trabajador o Contratista." | Se escribió otro tipo (ej. "Practicante"). | Usa solo Trabajador o Contratista (mayúsculas no importan). |
| "Cédula repetida (ya está en la fila N)." | La misma cédula aparece dos veces en el archivo. | Deja una sola fila por persona. |
| "Fecha de expedición inválida (usa aaaa-mm-dd o dd/mm/aaaa)…" | La fecha no existe, es futura o tiene otro formato. | Escríbela como `14/02/2009`. En Excel, formatea la columna como texto. |
| "La primera fila debe ser el encabezado cedula,nombre,cargo,tipo…" | Falta o cambió la fila de títulos. | Usa la plantilla. |
| "Está retirada; reactívala desde su ficha." | La cédula es de una persona retirada. | Reactívala primero, o quita la fila. |
| "El archivo supera 1 MB." | Archivo muy grande. | Divide el archivo. Máximo 2000 filas por carga. |
| Tildes raras (Ã³) | El archivo no se guardó en UTF-8. | Guarda como "CSV UTF-8". |

## 4. Compartir el QR de acceso

1. Toca **QR de acceso** (arriba a la derecha).
2. **Descargar PNG** o **Descargar SVG** para imprimirlo, o **Copiar enlace** para enviarlo por WhatsApp.
3. Pégalo en el frente de obra. Al escanearlo, el trabajador solo escribe su cédula y la fecha de expedición y entra
   a su inducción.

Los QR que ya imprimiste con el enlace anterior (`…/sst/capacitacion/ingresar?empresa=…`) siguen funcionando: llevan
al mismo ingreso.

![QR de acceso a la inducción](img/admin-qr.png)

## 5. Seguimiento de un trabajador

Toca el nombre de un trabajador en la tabla. Arriba quedan siempre su nombre, tipo, estado y **Editar datos**; lo demás va
en pestañas: Datos, Capacitación, Evaluaciones, Formatos firmados, Certificados e Historial.

En **Capacitación** están las **Actividades de la inducción**: las 12 actividades por
sección, cada una con su estado (completada con fecha y hora, pendiente o bloqueada). Así sabes qué formatos
marcó como firmados, qué videos vio y qué registros de asistencia tiene.

En **Historial**, la línea de tiempo de video, evaluación, peligros y certificado:

- **Video de inducción:** % visto y fecha en que lo completó.
- **Evaluación:** el último intento. Todos, con su puntaje, si aprobó o reprobó y los **archivados** (de antes de un
  reinicio o de cuando agotó los intentos), están en la pestaña **Evaluaciones**.
- **Identificación de peligros:** área y actividad; **Ver peligros** abre cada peligro con su nivel (Bajo, Medio, Alto), la
  descripción y el control que propuso.
- **Certificado:** código, fecha y puntaje; o "Aún no emitido".

![Ficha de un trabajador que completó la inducción: 12 de 12 actividades](img/admin-detalle.png)

Un trabajador que agotó sus intentos se ve así (intentos reprobados y archivados, video en cero):

![Ficha de un trabajador con intentos reprobados](img/admin-detalle-reprobado.png)

**Editar datos** corrige nombre, cédula, cargo, fecha de expedición o tipo. Un certificado ya emitido **no cambia**: guarda los
datos del día en que se emitió.

### Consolidado de peligros

La pestaña **Peligros** agrupa lo que reportan todos los trabajadores por categoría (GTC 45): cuántas veces se
reportó cada peligro, sus niveles y el nivel predominante. Abajo está la lista de reportes. Es un insumo para la
matriz de peligros.

![Consolidado de peligros por categoría](img/admin-peligros.png)

## 6. Reinducción, revocar y verificar

### Reiniciar (reinducción)

Úsalo cuando el trabajador deba repetir la capacitación (cambio de frente, accidente, actualización).

1. En su ficha, pestaña **Capacitación**, toca **Reiniciar capacitación** y confirma con **Sí, reiniciar**.
2. Su video de inducción vuelve a cero y sus intentos se **archivan**. Deberá ver el video y presentar la
   evaluación otra vez (en su lista, el video, su registro de asistencia y la evaluación vuelven a pendiente).
3. Sus **formatos firmados, su identificación de peligros y su certificado se conservan**.

![Confirmación de reinicio](img/admin-reiniciar.png)

### Retirar y reactivar a una persona

Cuando alguien ya no hace parte de la nómina, en su ficha (pestaña **Datos**) toca **Retirar** y escribe el motivo. Deja de ingresar y de
contar en el panel, pero no se borra nada. Para deshacerlo, **Reactivar**. Qué cambia en cada pantalla y cómo marcar
cuentas de prueba: [Retirar personas](retirar-personas.md).

### Revocar un certificado

Úsalo si un certificado se emitió por error o ya no debe ser válido.

1. En la ficha, pestaña **Certificados**, toca **Revocar certificado**.
2. Escribe el **motivo** (mínimo 5 caracteres; queda en la bitácora) y toca **Revocar**.
3. **No se puede deshacer.** La página de verificación mostrará "Certificado revocado" y la fecha.

![Revocar certificado con el motivo](img/admin-revocar.png)

### Logo y firmas del certificado

En la pestaña **Logo y firmas** subes el logo, las dos firmas y el cargo de cada firmante. Solo aplican a los
certificados nuevos. Pasos y detalles: [Logo, firmas y cargos](logo-y-firmas.md).

### Verificar un certificado

Escanea el QR del PDF o abre `/verificar/<código>` (ejemplo: `/verificar/VC-2026-Q8JWE9XK`). Cualquiera puede
hacerlo, sin cuenta. Muestra si es **válido**, **revocado** o **no existe**.

![Verificación de un certificado revocado](img/verificar-revocado.png)

Desde la pestaña **Certificados** de la ficha también puedes **Ver PDF** o **Descargar PDF** (incluso si está revocado).

## 7. Exportar a Excel para auditorías

En la pantalla principal, pestaña **Descargas**:

- **Exportar cumplimiento:** una fila por persona, primero los trabajadores y luego los contratistas, con cédula,
  nombre, cargo, tipo, empresa, fecha de registro, programa, estado, actividades completadas (N/total),
  **una columna por actividad** de cada programa ("Trabajador · …" y "Contratista · …": la fecha en que la
  completó, "En progreso" o "Pendiente"; a cada persona solo se le llenan las de su programa), % de video, intentos usados, mejor puntaje,
  identificación de peligros, código y fecha del certificado, y si está revocado. No incluye la fecha de
  expedición (es solo para el ingreso).
- **Exportar peligros** (también en la pestaña Peligros → **Exportar CSV**): una fila por peligro reportado con
  fecha, trabajador, área, actividad, categoría GTC 45, peligro, descripción, nivel, control sugerido y
  observaciones.

Los archivos son `.csv` separados por `;` y en UTF-8: Excel en español los abre directo, con tildes y columnas.

## 8. Cambiar las preguntas, la nota mínima o los intentos

Hoy no hay pantalla para esto: se hace en la base de datos (Supabase → **SQL Editor**). Si no tienes acceso,
pídeselo al equipo técnico. Los cambios aplican a los **intentos nuevos**; los certificados ya emitidos no
cambian.

### Dónde está cada cosa

| Qué | Tabla | Columna |
| --- | --- | --- |
| Preguntas por intento (hoy 10) | `cursos` | `preguntas_por_intento` |
| Nota mínima (hoy 8) | `cursos` | `nota_minima` |
| Intentos (hoy 3) | `cursos` | `max_intentos` |
| % mínimo del video (hoy 95) | `cursos` | `porcentaje_minimo` |
| Exigir identificación de peligros | `cursos` | `requiere_peligros` |
| Video y su duración en segundos | `cursos` | `video_url`, `duracion_seg` |
| Texto de cada pregunta / si está activa | `preguntas` | `enunciado`, `activa` |
| Opciones y cuál es la correcta | `opciones` | `texto`, `es_correcta` |

### Ver la configuración actual

```sql
select id, titulo, preguntas_por_intento, nota_minima, max_intentos, porcentaje_minimo, requiere_peligros
from public.cursos where activo;
```

### Cambiar la nota mínima y los intentos

```sql
update public.cursos
set nota_minima = 7, max_intentos = 2
where titulo = 'Tu trabajo tiene riesgos.';
```

La nota mínima no debe ser mayor que `preguntas_por_intento`.

### Agregar una pregunta

Cada pregunta necesita **al menos 2 opciones** y **exactamente 1 correcta**; si no, no se usa.

```sql
with c as (select id from public.cursos where titulo = 'Tu trabajo tiene riesgos.'),
p as (
  insert into public.preguntas (curso_id, enunciado, orden)
  select id, '¿Qué debes hacer antes de usar un andamio?', 21 from c
  returning id
)
insert into public.opciones (pregunta_id, texto, es_correcta)
select p.id, o.texto, o.correcta
from p, (values
  ('Verificar que esté completo, nivelado y con la tarjeta de inspección', true),
  ('Subir rápido para no perder tiempo', false),
  ('Pedirle a un compañero que lo revise después', false),
  ('Nada, si otro ya lo usó está bien', false)
) as o(texto, correcta);
```

### Quitar o corregir una pregunta

No borres preguntas: pueden estar en intentos anteriores. **Desactívalas**:

```sql
update public.preguntas set activa = false
where enunciado = '¿Qué debes hacer antes de usar un andamio?';
```

Para corregir un texto, edita `enunciado` o `opciones.texto` con un `update` igual al anterior.

Importante: debe haber **al menos tantas preguntas activas y válidas como `preguntas_por_intento`**. Si no,
los trabajadores ven "La evaluación de esta capacitación aún no está publicada". Para revisarlo:

```sql
select count(*) as preguntas_validas
from public.preguntas p
where p.activa
  and p.curso_id = (select id from public.cursos where titulo = 'Tu trabajo tiene riesgos.')
  and (select count(*) from public.opciones o where o.pregunta_id = p.id) >= 2
  and (select count(*) from public.opciones o where o.pregunta_id = p.id and o.es_correcta) = 1;
```
