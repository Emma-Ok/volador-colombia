---
version: 1
name: Volador Colombia
description: Sistema de diseño del portal y la inducción SG-SST de Volador Colombia. Claro, sobrio y legible a pleno sol, pensado para el trabajador operativo que lo usa desde el celular con poca señal y para el responsable SST que revisa desde el escritorio. Neutros zinc, el verde Volador del logotipo como acento de identidad y de "dónde estás", y estados (completado, pendiente, bloqueado, error) que nunca dependen solo del color.

colors:
  # Superficies
  canvas: "#fafafa"          # zinc-50 · fondo de página
  surface: "#ffffff"         # tarjetas, paneles, controles
  surface-subtle: "#fafafa"  # zinc-50 · cabecera de tablas, opción elegida, hover de filas
  surface-muted: "#f4f4f5"   # zinc-100 · fila activa, pistas, fondos de chips
  # Texto
  ink: "#18181b"             # zinc-900 · títulos, texto principal, botón primario (17.7:1)
  ink-secondary: "#52525c"   # zinc-600 · cuerpo secundario, ayudas, cabeceras de tabla (7.7:1)
  ink-subtle: "#71717b"      # zinc-500 · metadatos, placeholder, iconos (4.8:1, mínimo para texto)
  # Bordes
  line: "#e4e4e7"            # zinc-200 · borde de tarjetas y separadores
  line-soft: "#f4f4f5"       # zinc-100 · divisiones internas de listas y tablas
  line-strong: "#d4d4d8"     # zinc-300 · botón outline, campo bloqueado
  line-control: "#858590"    # borde de inputs, selects, radios y casillas (3.6:1, WCAG 1.4.11)
  # Identidad
  brand: "#234a3a"           # verde Volador (logotipo) · 9.9:1 sobre blanco
  brand-strong: "#1a382c"
  brand-foreground: "#ffffff"
  focus: "#234a3a"           # anillo de foco
  # Estados
  success: "#007a55"         # emerald-700 · texto "completado" (5.4:1)
  success-graphic: "#009966" # emerald-600 · check, puntos, barra completa (3.7:1, solo gráficos)
  success-soft: "#ecfdf5"    # emerald-50
  success-line: "#a4f4cf"    # emerald-200
  warning: "#973c00"         # amber-800 · texto de aviso (7.1:1)
  warning-graphic: "#e17100" # amber-600 · iconos de aviso (3.2:1, solo gráficos)
  warning-soft: "#fffbeb"    # amber-50
  warning-line: "#fee685"    # amber-200
  danger: "#c10007"          # red-700 · texto y borde de error (6.4:1)
  danger-solid: "#e7000b"    # red-600 · fondo del botón destructivo (blanco encima: 4.8:1)
  danger-soft: "#fef2f2"     # red-50
  danger-line: "#ffc9c9"     # red-200
  locked: "#71717b"          # zinc-500 · candado e indicador "bloqueado"
  locked-soft: "#f4f4f5"     # zinc-100 · fondo de campo bloqueado
  info: "#00598a"            # sky-800 · texto informativo (7.0:1 sobre sky-50; 6.5:1 sobre sky-100)
  info-graphic: "#0084d1"    # sky-600 · borde e iconos (4.0:1, solo gráficos)
  info-soft: "#f0f9ff"       # sky-50
  info-line: "#b8e6fe"       # sky-200
  success-tint: "#d0fae5"    # emerald-100 · no leído sobre categoría (texto success 4.7:1, ink 15.6:1)
  warning-tint: "#fef3c6"    # amber-100 · ídem (warning 6.4:1)
  info-tint: "#dff2fe"       # sky-100 · ídem (info 6.5:1)

typography:
  family-sans: "Geist Variable, ui-sans-serif, system-ui"
  family-mono: "Geist Mono Variable, ui-monospace"
  display: { size: 30px, lineHeight: 36px, weight: 600, tracking: -0.025em }   # titular del hub (máximo)
  title:   { size: 24px, lineHeight: 32px, weight: 600, tracking: -0.02em }    # h1 de página
  heading: { size: 18px, lineHeight: 26px, weight: 600 }                       # h2, título de paso
  body:    { size: 16px, lineHeight: 24px, weight: 400 }                       # cuerpo e inputs
  label:   { size: 14px, lineHeight: 20px, weight: 500 }                       # etiquetas, botones, celdas
  caption: { size: 12px, lineHeight: 16px, weight: 500 }                       # metadatos, cabecera de tabla, badges

rounded:
  md: 8px     # badges y chips
  lg: 10px    # botones, inputs, filas, opciones, toasts
  xl: 14px    # tarjetas y paneles
  full: 9999px  # solo puntos de estado, anillos y barras de progreso, avatares

spacing:
  base: 4px
  scale: [4, 8, 12, 16, 20, 24, 32, 40, 48]
  touch: 44px        # objetivo táctil mínimo (h-11 / min-h-11)
  field-gap: 20px    # entre campos de un formulario (gap-5)
  card-padding: 16px # móvil; 24px desde md

shadows:
  card: "0 1px 2px 0 rgb(24 24 27 / 0.05)"
  raised: "0 2px 6px -1px rgb(24 24 27 / 0.08), 0 1px 2px 0 rgb(24 24 27 / 0.04)"
  overlay: "0 16px 40px -8px rgb(24 24 27 / 0.18), 0 2px 6px 0 rgb(24 24 27 / 0.06)"

motion:
  fast: 150ms
  base: 200ms
  slow: 250ms
  ease: "cubic-bezier(0.22, 1, 0.36, 1)"

components:
  button-primary: { background: "{colors.ink}", text: "#ffffff", height: 44px, radius: "{rounded.lg}", type: "{typography.label}" }
  button-outline: { background: "{colors.surface}", text: "{colors.ink}", border: "1px {colors.line-strong}", height: 44px, radius: "{rounded.lg}" }
  button-ghost: { background: transparent, text: "{colors.ink}", height: 44px, radius: "{rounded.lg}" }
  button-danger: { background: "{colors.danger-solid}", text: "#ffffff", height: 44px, radius: "{rounded.lg}" }
  field-control: { background: "{colors.surface}", text: "{colors.ink}", border: "1px {colors.line-control}", height: 44px, radius: "{rounded.lg}", type: "{typography.body}" }
  field-control-invalid: { border: "1px {colors.danger} + ring 1px {colors.danger}" }
  field-control-locked: { background: "{colors.locked-soft}", text: "{colors.ink-secondary}", border: "1px {colors.line-strong}", icon: lock }
  choice-option: { border: "1px {colors.line-control}", radius: "{rounded.lg}", minHeight: 44px }
  choice-option-checked: { border: "2px {colors.ink}", background: "{colors.surface-subtle}" }
  card: { background: "{colors.surface}", border: "1px {colors.line}", radius: "{rounded.xl}", shadow: "{shadows.card}" }
  task-row-active: { background: "{colors.surface-muted}", indicator: "inset 3px {colors.brand}" }
  progress: { track: "{colors.line}", fill: "{colors.brand}", done: "{colors.success-graphic}", height: 8px }
  table-head: { background: "{colors.surface-subtle}", text: "{colors.ink-secondary}", type: "{typography.caption}" }
  table-row: { minHeight: 44px, divider: "{colors.line-soft}", hover: "{colors.surface-subtle}" }
  toast: { background: "{colors.surface}", border: "1px {colors.line}", shadow: "{shadows.raised}", radius: "{rounded.lg}" }
---

# DESIGN.md — Volador Colombia

Implementación: tokens en `frontend/src/core/styles/global.css` (`@theme`) y clases compartidas en
`frontend/src/core/ui/tokens.ts` (`focusRing`, `cardSurface`, `fieldControl`, `fieldLabel`, `fieldHint`, `fieldError`,
`choiceIdle`, `choiceChecked`, `progressTrack`/`progressFill`/`progressDone`, `tableRoot`/`tableHead`/`tableBody`/
`tableRow`/`tableNumber`, `pressable`). Toda UI nueva parte de esos tokens; la escala cruda (`zinc-700`, etc.) es la
excepción y se justifica.

## 1. Visual Theme & Atmosphere

Herramienta de trabajo, no folleto. El portal acompaña a una persona que está en obra, de pie, con el celular en
una mano, sol directo y datos móviles escasos; y a un responsable SST que revisa cumplimiento en un escritorio.

- **Claridad antes que estilo.** Fondo casi blanco, tarjetas blancas con borde fino, texto casi negro. La jerarquía
  sale de la tipografía, el espaciado y el contraste de superficies; no de colores ni efectos.
- **Una cosa a la vez.** Cada pantalla tiene un foco y una acción principal evidente ("Continuar: …", "Enviar").
- **Identidad discreta.** El verde Volador (`brand`, el del logotipo) marca la marca y "dónde estás": logotipo,
  elemento activo de la navegación, fila activa del recorrido, relleno de progreso y anillo de foco. Nunca fondos
  grandes verdes.
- **Estados inconfundibles.** Completado, pendiente, siguiente, bloqueado y error tienen forma propia (check, círculo,
  punto con pulso, candado, borde + mensaje) además del color.
- **Tono cercano.** Español de Colombia, tuteo, frases cortas y concretas: "Te falta firmar", "Lo enviaste el 6 de
  diciembre". Sin tecnicismos ni culpas en los errores: qué pasó y qué hacer.
- **Densidad útil.** Filas compactas pero tocables (≥ 44px). Sin héroes ni tarjetas decorativas en pantallas de
  trabajo.

## 2. Color Palette & Roles

Paleta cerrada: zinc + verde Volador + tres familias de estado (emerald, amber, red). Los componentes usan los
nombres semánticos (`bg-surface`, `text-ink-secondary`, `border-line-control`, `text-danger`…), no la escala cruda.

| Rol | Token | Valor | Uso | Contraste sobre blanco |
|---|---|---|---|---|
| Fondo de página | `canvas` | zinc-50 | `body` | — |
| Superficie | `surface` | blanco | tarjetas, paneles, inputs, toasts | — |
| Superficie sutil | `surface-subtle` | zinc-50 | cabecera de tablas, hover, opción elegida | — |
| Superficie apagada | `surface-muted` | zinc-100 | fila activa, chips | — |
| Texto principal | `ink` | zinc-900 | títulos, cuerpo, botón primario | 17.7:1 |
| Texto secundario | `ink-secondary` | zinc-600 | descripciones, ayudas, cabeceras | 7.7:1 |
| Texto tenue | `ink-subtle` | zinc-500 | metadatos, placeholder, iconos | 4.8:1 (mínimo) |
| Borde | `line` / `line-soft` / `line-strong` | zinc-200 / 100 / 300 | tarjetas / divisiones / outline | decorativos |
| Borde de control | `line-control` | oklch(62% .016 286) | inputs, selects, radios, casillas, opciones | 3.6:1 |
| Marca | `brand` / `brand-strong` | #234a3a / #1a382c | logo, activo, progreso, foco | 9.9:1 |
| Foco | `focus` | = brand | anillo de 2px con separación blanca | 9.9:1 |
| Completado | `success` / `success-graphic` | emerald-700 / 600 | texto / iconos y barras | 5.4:1 / 3.7:1 |
| Aviso | `warning` / `warning-graphic` | amber-800 / 600 | texto / iconos | 7.1:1 / 3.2:1 |
| Error | `danger` / `danger-solid` | red-700 / 600 | texto y borde / botón destructivo | 6.4:1 / 4.8:1 |
| Bloqueado | `locked` / `locked-soft` | zinc-500 / zinc-100 | candado / fondo del campo | 4.8:1 |

Fondos suaves de estado (`success-soft`, `warning-soft`, `danger-soft`) siempre con su borde `*-line` y texto del
mismo estado (≥ 5:1).

**Categorías de notificaciones del panel** (`modules/admin/lib/categoriasNotificacion.ts`): Reportes = `warning`,
Capacitación = `info`, Certificados = `success`, Contratistas = `contractor` (violeta, solo para esto), Otras = neutro (`surface-subtle` / `locked-soft`). Fondo `*-soft`
con borde izquierdo `*-graphic` de 4px; no leída: fondo `*-tint` y título en negrita. La categoría siempre va
escrita (el color nunca es la única señal); texto `ink`/`ink-secondary` y etiqueta del color de la categoría (AA).

**Reglas de contraste (AA como mínimo, pensado para exteriores):**
- Texto ≥ 4.5:1. `ink-subtle` solo sobre `surface`/`canvas` (sobre `surface-muted` baja a 4.4:1: usar
  `ink-secondary`).
- Bordes de controles e iconos que transmiten estado ≥ 3:1 (`line-control`, `*-graphic`, `locked`).
- `*-graphic` nunca como color de texto.
- El estado nunca se comunica solo con color: icono, forma o texto lo acompañan.

## 3. Typography Rules

**Familias:** Geist Variable (todo el texto) y Geist Mono Variable (códigos de formato como `SST-FOR-011`,
porcentajes, contadores, cifras de tablas con `tabular-nums`).

| Token | Clase | Tamaño / interlineado | Peso | Uso |
|---|---|---|---|---|
| display | `text-display` | 30 / 36 | 600, -0.025em | titular del hub (único por sitio) |
| title | `text-title` (o `text-2xl sm:text-3xl`) | 24 / 32 | 600, -0.02em | h1 de página |
| heading | `text-heading` (o `text-lg`) | 18 / 26 | 600 | h2, título del paso de un formulario |
| body | `text-body` | 16 / 24 | 400 | cuerpo, **todos los inputs** |
| label | `text-label` | 14 / 20 | 500 | etiquetas de campo, botones, celdas, toasts |
| caption | `text-caption` | 12 / 16 | 500 | metadatos, cabecera de tabla, badges |

**Principios**
- Inputs, selects y textareas en 16px siempre: el iPhone no hace zoom y se lee a pleno sol.
- Títulos en `text-balance`, párrafos en `text-pretty`; líneas de 60–75 caracteres en contenidos largos.
- Pesos: 400 cuerpo, 500 etiquetas y botones, 600 títulos. Nada en 300 (se pierde al sol) ni en 700+.
- Nada por encima de `display`. Números que se comparan, en mono tabular y alineados a la derecha.

## 4. Component Stylings

**Botones** (`core/ui/atoms/Button`): 44px de alto en táctil (`h-11`; en escritorio 32–40px), `rounded-lg`, `label`.
- `primary`: fondo `ink`, texto blanco. Uno por vista.
- `outline`: fondo `surface`, borde `line-strong`, hover `surface-subtle`.
- `ghost`: sin fondo; hover `surface-muted`.
- `danger`: fondo `danger-solid`, hover/press red-700/800, sin transparencias.
- Deshabilitado: 50% de opacidad y sin puntero. Ancho natural (ancho completo solo como CTA en drawer móvil).
- Hover sube 1px con sombra `card`; press escala .98 (`pressable`).

**Campos** (`fieldControl`, `fieldLabel`, `fieldHint`, `fieldError`):
- Reposo: `surface`, borde `line-control`, 44px, `text-body`, placeholder `ink-subtle`.
- Hover: borde zinc-500. Foco: anillo `focus` 2px con separación blanca.
- Error (`aria-invalid`): borde + ring 1px `danger` y mensaje `fieldError` debajo, enlazado con `aria-describedby`.
- Bloqueado (`disabled` o `data-locked` en `readOnly`): fondo `locked-soft`, texto `ink-secondary`, borde
  `line-strong` y candado `locked` a la derecha, con la ayuda "Viene de tu registro…".
- Sugerido (prellenado editable): campo normal + ayuda `ink-subtle` que explica de dónde sale el dato.
- Etiqueta arriba (nunca solo placeholder); ayuda entre etiqueta y control; error debajo.
- Componente: `Campo` pone la etiqueta, la ayuda, el error y los `aria-*`; el control recibe `{...control}`. `ayudaAbajo`
  solo con campos lado a lado; `anunciarError` solo si nadie mueve el foco al campo.

**Selects**: mismo `fieldControl`, nativos (en el celular abren la rueda del sistema). Fechas: `DateSelects`
(día / mes / año).

**Barra de filtros** (ejemplo: `PersonasFiltros`): única excepción a "etiqueta arriba". Una fila sin tarjeta, igual en
el celular y en escritorio: buscador (`fieldControl` a 44px, 40px en `desk`; máx. 360px; placeholder más `aria-label`;
300ms) y el botón "Filtros (n)", con borde `ink` si hay alguno. El botón abre `PanelFiltros` en un `Modal`: selects con
la etiqueta arriba, y nada cambia hasta "Aplicar". Debajo de la fila, un chip por filtro aplicado con su X. Los filtros
quedan en la URL y nada se desliza de lado.

**Avisos en la página**: `Aviso` (`warning`, `danger` o `neutral`; con `role` solo si aparece después de cargar) y
`IconBadge` para la caja de icono de 36px.

**Diálogos**: `Modal` (contenido o formulario; con formulario largo, `cerrarConFondo={false}`), `Confirmacion` (pregunta
antes de una acción; destructiva = `peligro`) y `DetailSheet` (detalle en hoja). Traen la X de 44px, devuelven el foco a
quien los abrió y no se cierran mientras `ocupado`. Los botones de un formulario van en `ModalAcciones`, dentro del
`<form>`. ESLint impide usar `core/ui/primitives` en `modules/`. Nada de `window.confirm` ni de un
`role="dialog"` propio (quedan dos `window.confirm` por migrar: `useProgramaEditor` y `cerrarSesion`).

**Piezas obligatorias en código nuevo**: `Campo` para etiqueta + ayuda + error, `Opcion` para radios y casillas en
tarjeta, `Aviso` para avisos en la página y `Modal`, `Confirmacion` o `DetailSheet` para diálogos. Si una pieza no
alcanza, se amplía en `core/ui`; no se arma otra igual en un módulo.

**Otras envolturas**: `Progreso` (barra), `Plegable` y `SeccionPlegable` (contenido que se abre), `Desplegable` (panel
flotante junto a su botón) y `ProveedorTooltips` (uno por isla con `IconButton` o `TaskRow`).

**Hidratación de las islas**: `client:visible` para lo que queda bajo el pliegue y `client:idle` para lo secundario.
`client:load` solo para lo que la persona usa apenas abre la página (login, formulario, recorrido).

**Opciones** (radios y casillas en tarjeta): `rounded-lg`, ≥ 44px, borde `line-control` (`choiceIdle`); elegida =
borde `ink` 2px sobre `surface-subtle` (`choiceChecked`), con el control nativo visible o un check. Componente: `Opcion`.

**Tarjetas** (`cardSurface`): `surface`, borde `line`, `rounded-xl`, sombra `card`. Padding 16px (24px desde md).
Sin tarjetas dentro de tarjetas.

**Stepper y progreso** (`progressTrack` + `progressFill` / `progressDone`): pista `line` de 8px, relleno `brand`
mientras avanza y `success-graphic` al completar; encima, "Paso 2 de 7" en mono `ink-secondary`. Pasos de un
proceso corto: `StepStrip` (`<ol>` numerado 01, 02…).

**Panel lateral del recorrido** (`ProgramaSidebar` + `TaskRow` + `StatusDot`): secciones plegables; filas de ≥ 44px.
- Fila activa: `surface-muted` + filete izquierdo `brand` de 3px.
- Estados con forma propia: completado = círculo `success-graphic` con check; siguiente = círculo `ink` con punto
  y un pulso discreto; pendiente = círculo `line-control`; bloqueado = candado `locked`; no disponible = círculo
  discontinuo.

**Tablas del admin** (`tableRoot`, `tableHead`, `tableBody`, `tableRow`, `tableNumber`): cabecera `surface-subtle`
con `caption` `ink-secondary`; filas de ≥ 44px (`py-3`) separadas por `line-soft`, hover `surface-subtle`; cifras en
mono tabular a la derecha; dentro de `cardSurface` con `overflow-hidden`. En móvil, la tabla se convierte en lista de
tarjetas.

**Badges** (`core/ui/atoms/Badge`): `rounded-md`, `caption`. `mono` para códigos de formato; `success` / `warning`
/ `danger` con fondo `*-soft`, borde `*-line` y texto del estado.

**Toasts** (`core/ui/molecules/Toaster`, sonner): `surface`, borde `line` (`danger-line` en error), sombra
`raised`, `rounded-lg`, `label`; icono de estado en color. Abajo al centro en móvil (sobre la barra fija), abajo a
la derecha en escritorio. Un toast por acción del usuario. Se monta una vez por página: `ProgramaShell` (recorrido) y `AdminShell` (panel).

**Avisos en línea** (callouts): `rounded-lg`, fondo `*-soft`, borde `*-line`, icono + texto del estado.

## 5. Layout Principles

- **Móvil primero, a 360px.** Una columna; acciones principales abajo (barra fija con safe-area). Escritorio
  (≥ 1024px, `desk`): maestro-detalle con panel lateral de 24rem y scroll propio.
- **Espaciado:** escala de 4px (`gap-1` … `gap-12`).
  - Dentro de un campo, 6px (`gap-1.5`); entre campos, 20px (`gap-5`); entre bloques, 24–32px.
  - Padding de tarjeta: 16px en móvil y 24px en escritorio.
- **Contenedor:** `Container` con márgenes de 16px en móvil y 24px en escritorio; texto largo a 65ch como máximo.
- **Formularios largos:**
  - En pasos (secciones del formato), con contador "Paso N de M" y barra de progreso.
  - Borrador guardado en el dispositivo; botones Anterior / Siguiente al final del paso.
  - Al cambiar de paso, el foco va al título del paso.
- **Agrupar antes que listar:** campos relacionados juntos (`fieldset` + `legend`) y cada paso con un tema.

## 6. Depth & Elevation

| Nivel | Token | Uso |
|---|---|---|
| 0 | sin sombra, borde `line` | filas, listas, campos |
| 1 | `shadow-card` | tarjetas, hover de elementos presionables |
| 2 | `shadow-raised` | toasts, barras fijas, menús |
| 3 | `shadow-overlay` | drawers y diálogos (con velo zinc-900/40) |

La profundidad la dan el borde y el cambio de superficie (`canvas` → `surface` → `surface-muted`), no las sombras.
Nada de sombras grandes en tarjetas, ni brillos, ni gradientes.

## 7. Do's and Don'ts

**Sí**
- Usar los tokens semánticos y las clases de `tokens.ts`; la escala cruda solo con motivo.
- Un CTA primario (`ink`) por vista, con verbo concreto.
- Tamaños táctiles: 44px de alto en todo lo que se toca (botones, inputs, opciones, filas y cierres de diálogos).
- Acompañar cada estado con icono o texto; mensajes de error que digan qué hacer.
- Mostrar de dónde sale un dato prellenado y si se puede corregir.
- Respetar `prefers-reduced-motion`. Animar solo `transform`/`opacity`, en 150–250ms.

**No**
- Fondos grandes verdes o crema, ni el verde como color de texto de cuerpo.
- Placeholders como etiqueta, inputs con texto de menos de 16px o bordes de control más claros que `line-control`.
- Usar `success-graphic` / `warning-graphic` como texto, o `ink-subtle` sobre `surface-muted`.
- Usar `rounded-2xl`/`3xl`, o `rounded-full` en botones o tarjetas.
- Usar botones de ancho completo fuera de los drawers móviles.
- Usar sombras grandes, glow, parallax o gradientes animados.
- Usar modo oscuro: el portal es solo claro (`color-scheme: light`).
- Mostrar un mismo dato dos veces en una vista.
- Copiar la identidad de otras marcas (colores, logos, nombres).

## 8. Responsive Behavior

| Nombre | Ancho | Cambios |
|---|---|---|
| Base | 360–767px | una columna; panel lateral en drawer; barra de progreso fija arriba y "Continuar" abajo; tablas → tarjetas |
| md | ≥ 768px | tablas del admin visibles; grillas de 2 columnas; padding de tarjeta 24px |
| desk | ≥ 1024px | maestro-detalle (panel lateral 24rem + detalle); botones a 32–40px con puntero fino |
| lg | ≥ 1100px | más aire lateral; nunca más de 3 columnas |

- **Objetivos táctiles:** ≥ 44 × 44px en táctil; en `desk` las listas densas pueden bajar a 32–36px.
- **Plegado:** la navegación pasa a menú; las secciones completas del recorrido empiezan plegadas; los filtros del
  admin pasan a 1–2 columnas (o a una fila que se desliza, ver Barra de filtros).
- **Imágenes y video:** mantienen su proporción, sin recortes; el video puede ir a pantalla completa.
- **Pantallas:** a 360px no hay scroll horizontal (salvo carruseles con scroll-snap y la fila de filtros).

## 9. Agent Prompt Guide

**Referencia rápida**: fondo `canvas` · tarjeta `cardSurface` · texto `ink` / `ink-secondary` / `ink-subtle` ·
borde de control `line-control` · acento y foco `brand` (#234a3a) · éxito `success` · aviso `warning` · error
`danger` · bloqueado `locked` · 44px táctil · inputs en 16px · radios lg (controles) / xl (tarjetas).

**Prompts listos**
- "Agrega un campo de texto obligatorio con etiqueta, ayuda y error usando `fieldControl`, `fieldLabel`, `fieldHint`
  y `fieldError`; 44px de alto, `aria-invalid` y `aria-describedby` hacia el mensaje."
- "Crea una tarjeta de resumen con `cardSurface`, título `text-heading`, cifra en mono tabular y una acción
  `outline` de 44px."
- "Muestra una lista de estado (completado / pendiente / bloqueado) con `TaskRow` + `StatusDot`; la fila activa
  lleva el filete `brand`."
- "Añade una tabla al panel con `tableRoot`/`tableHead`/`tableBody`/`tableRow`, números con `tableNumber` y versión
  en tarjetas para móvil."
- "Notifica el resultado de una acción con un único toast de sonner (éxito o error), sin otro aviso duplicado."

**Al iterar**
1. Un componente a la vez y nombrando sus tokens.
2. Si un valor no existe, se agrega primero como token en `global.css`/`tokens.ts` y a este archivo.
3. Medir contraste (AA) de cualquier color nuevo sobre `surface` y `canvas`.
4. Verificar a 360px y con `prefers-reduced-motion`.
