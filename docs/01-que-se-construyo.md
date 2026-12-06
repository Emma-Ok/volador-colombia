# Qué se construyó

> Para el dueño del proyecto. Sin términos técnicos innecesarios.

## En 5 líneas

1. Es una app web para que cada trabajador haga su **inducción obligatoria de SST desde el celular**: 12
   actividades en un solo recorrido, con su avance siempre a la vista.
2. El trabajador entra con su **cédula** y la **fecha de expedición** (sin contraseña), firma los formatos, ve los videos (la app comprueba que
   los vio completos) y los registros de asistencia se marcan solos.
3. Presenta una **evaluación**, reporta los **peligros** que ve en su trabajo y, al completar todo, recibe un
   **certificado PDF**.
4. Cada certificado tiene un **código QR**: cualquiera puede escanearlo y comprobar que es auténtico.
5. El **responsable SST** tiene un panel para ver quién cumplió, registrar trabajadores y exportar todo a Excel.

## Recorrido por fases

### Fase 1 — Acceso y video con seguimiento

**Qué se hizo**

- Ingreso del trabajador con cédula, fecha de expedición de la cédula y el código de la empresa (o escaneando un QR
  que ya trae el código).
- Reproductor de video **sin barra para adelantar** ni control de velocidad. Si alguien fuerza un salto hacia
  adelante, el video vuelve al punto que ya vio.
- El avance se guarda en el servidor cada 10 segundos. Si se cierra la página, el video sigue donde quedó.
- Las cuentas del avance las hace el servidor, no el celular. Así no se puede hacer trampa.

**Para qué sirve**

Garantiza que el trabajador realmente vio la inducción, y deja constancia de cuánto vio.

**Qué problema resuelve**

Antes, la inducción dependía de reunir a la gente y firmar una planilla. Ahora cada quien la hace desde su
celular, a su ritmo, y queda registro.

### Fase 2 — Evaluación y certificado

**Qué se hizo**

- Evaluación de **10 preguntas al azar** (de un banco de 20). Aprueba con **8**. Tiene **3 intentos**.
- Si agota los 3 intentos, debe ver el video otra vez y recibe 3 intentos nuevos.
- Al aprobar se genera un **certificado PDF** con los datos de la empresa, el trabajador y un código único.
- El certificado tiene un **QR** que abre una página pública de verificación (sin necesidad de cuenta).

**Para qué sirve**

Comprueba que el trabajador entendió la capacitación, y entrega una prueba que no se puede falsificar.

**Qué problema resuelve**

Un auditor, un cliente o una interventoría pueden verificar un certificado en segundos con el celular.

### Fase 3 — Identificación de peligros y panel del responsable SST

**Qué se hizo**

- Paso nuevo para el trabajador: marca los **peligros que ve en su trabajo** (lista de la norma GTC 45),
  dice qué tan alto los percibe y puede proponer cómo controlarlos. Al enviarlo recibe su certificado.
- **Panel del responsable SST** (`/admin`), al que se entra con un enlace (o un código) que llega al correo. Permite:
  - Ver el **cumplimiento**: cuántos terminaron, cuántos van a medias y cuántos no han empezado.
  - **Registrar trabajadores** uno a uno o **en bloque con un archivo CSV** (Excel).
  - Ver el **detalle de cada trabajador**: avance del video, intentos, peligros reportados y certificado.
  - **Reiniciar** a un trabajador (reinducción) y **revocar** un certificado.
  - Ver el **consolidado de peligros** reportados por todos.
  - **Exportar a Excel** el cumplimiento y los peligros, para auditorías.
  - Descargar el **QR de acceso** para imprimirlo en el frente de obra.
- Toda acción del responsable SST queda en una **bitácora** (quién hizo qué y cuándo).

**Para qué sirve**

Da control y evidencia del cumplimiento sin hojas de cálculo manuales. Además convierte a cada trabajador en
fuente de información para la matriz de peligros.

**Qué problema resuelve**

El responsable SST sabe en todo momento quién está al día. Cuando llega una auditoría, exporta y entrega.

### Unificación — Un solo recorrido para toda la inducción

**Qué se hizo**

- La inducción del portal (formatos, videos y registros de asistencia, que antes se marcaban solo en el celular de
  cada persona) y la capacitación de las fases 1 a 3 quedaron en **un solo recorrido** en `/sst`, con la misma
  apariencia del portal: lista de actividades a la izquierda (en el celular, un botón **Actividades**) y el detalle
  a la derecha.
- El programa tiene **12 actividades** en tres secciones (Formatos, Capacitación, Evaluación) y **todo el avance se
  guarda en el servidor**: si el trabajador cambia de celular, no pierde nada.
- Algunas actividades se desbloquean en orden (la evaluación después del video de inducción; los peligros después
  de aprobar) y se ven con candado y el motivo.
- Los registros de asistencia se marcan solos al completar su actividad.
- El certificado se emite al completar las 12 y aparece como entrada final **Certificado**.
- El panel del responsable SST muestra el avance **N/12** por trabajador, cada actividad con su fecha, y el Excel
  de cumplimiento trae una columna por actividad.
- Los enlaces y QR anteriores (`/sst/capacitacion/…`) siguen funcionando: llevan al recorrido nuevo.

**Para qué sirve**

El trabajador ve en un solo lugar todo lo que le falta, y el responsable SST tiene evidencia de cada formato
firmado y cada asistencia, no solo del video y la evaluación.

## Flujo del trabajador

```mermaid
flowchart TD
    A["Escanea el QR o toca Abrir módulo"] --> B["Escribe su cédula y la fecha de expedición"]
    B --> C{"¿Está registrado?"}
    C -- No --> X["Mensaje: contacta al responsable SST"]
    C -- Sí --> R["Recorrido: 12 actividades con su avance N/12"]
    R --> F1["Formatos: descarga, firma y marca cada uno"]
    R --> D["Videos: los ve sin adelantar (95%)"]
    D --> AS["Registros de asistencia: se marcan solos"]
    D -- "video de inducción completo" --> E["Evaluación de 10 preguntas"]
    E --> G{"¿Sacó 8 o más?"}
    G -- No, le quedan intentos --> E
    G -- No, agotó los 3 intentos --> D
    G -- Sí --> H["Identifica los peligros de su trabajo"]
    H --> AS
    F1 --> T{"¿12 de 12?"}
    AS --> T
    T -- Sí --> I["Certificado PDF con QR"]
    I --> J["Cualquiera verifica el QR en la página pública"]
```

## Cómo está armado por dentro

```mermaid
flowchart LR
    N["Navegador<br/>(celular o PC)"] --> F["Portal web<br/>Worker volador-colombia<br/>(Cloudflare)"]
    F -- "Service Binding /api" --> B["API<br/>Worker volador-api<br/>(Cloudflare)"]
    B --> S[("Supabase<br/>base de datos, archivos PDF<br/>y correos con código")]
```

- **Portal web:** las páginas que ve la gente. No guarda datos ni conoce las claves de la base de datos.
- **API:** toda la lógica (calificar, emitir certificados, permisos). No tiene dirección pública: solo el portal
  puede llamarla.
- **Supabase:** la base de datos, el almacén de los PDF y el envío de los códigos al correo del responsable SST.

### Endurecimiento y ambiente QA

**Qué se hizo**

- Revisión de seguridad completa (secretos, sesiones, acceso entre empresas, cabeceras, base de datos y datos
  personales). Lo encontrado se corrigió: límite de 10 ingresos fallidos cada 15 minutos por conexión, cabeceras de
  seguridad en todas las páginas, cédulas enmascaradas en el registro de auditoría y validación más estricta de los
  datos que llegan a la API.
- Pruebas automáticas que intentan leer datos de otra empresa o de otro trabajador y verifican que se rechazan.
- Aviso de privacidad (Ley 1581) en el ingreso y página `/privacidad`. **El texto es una base: debe revisarlo el
  área jurídica** antes de usarlo con trabajadores reales.
- Un **ambiente QA** separado de producción, con dirección fija, base de datos propia, una empresa de demostración
  con 3 trabajadores ficticios y un comando para dejarla en cero. No aparece en los buscadores.

**Para qué sirve**

Probar y mostrar la aplicación completa en internet sin tocar producción ni usar datos reales.

## Qué queda pendiente

| Pendiente | Por qué importa | Quién / cómo |
| --- | --- | --- |
| Desplegar el recorrido a producción | Hoy el recorrido con sesión (F1–F3 y la unificación) solo corre en el PC de desarrollo. En internet está solo el portal informativo. | Publicar la rama, poner los secretos en Cloudflare (`wrangler secret put`) y desplegar `volador-api` y luego el portal. |
| Base de datos de producción | Hoy se usa un proyecto Supabase de desarrollo con datos de prueba. | Crear el proyecto de producción y aplicar las migraciones `0001` a `0007`. |
| Revisión legal del aviso de privacidad | `/privacidad` es un texto base (faltan NIT, domicilio, canal de atención y plazos). | Área jurídica y responsable del tratamiento; se edita en `frontend/src/core/config/privacidad.ts`. |
| Preguntas reales de la evaluación | Las 20 preguntas actuales son de ejemplo. | El responsable SST las redacta; se cargan en la base de datos (ver la guía del administrador). |
| Videos reales | Los 3 videos del programa reproducen un video de muestra de 52 segundos. | Subir los videos definitivos y actualizar `video_url` y `duracion_seg` de cada curso. |
| Firmas en el certificado | Hoy el PDF muestra solo los nombres sobre la línea de firma. | Subir las imágenes (PNG o JPG) y llenar `firma_sst_url` y `firma_representante_url` de la empresa. |
| Logo en el certificado | Hoy el PDF muestra el nombre de la empresa en texto. | Subir el logo (PNG o JPG) y llenar `logo_url` de la empresa. |
| Datos reales de la empresa | NIT, responsable SST y representante legal son de prueba. | Actualizarlos en la tabla `empresas`. |
| Correo propio para los códigos | El correo de Supabase por defecto solo llega a miembros del equipo y envía pocos por hora. | Configurar un SMTP propio en Supabase (Authentication → SMTP). |
| Cargar la nómina real | Hoy hay 2 trabajadores de prueba. | Importar el CSV de trabajadores desde el panel. |
| Editar preguntas, reglas y actividades desde el panel | Hoy se cambian con SQL. | Fase 4 (o antes, si se prioriza). |
| Varios programas por empresa y vencimientos | Hoy hay un solo programa activo y los certificados no vencen. | Fase 4: varios programas, vencimientos y recertificación. |
