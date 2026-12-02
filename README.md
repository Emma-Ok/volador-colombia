# Portal corporativo — Volador Colombia

Portal web modular (Astro 7 + islas React 19 + Tailwind CSS v4). Fase 1: módulo **SG-SST**
(inducción del Proyecto Cobrasco y canal de reporte de actos y condiciones inseguras).

Interfaz: primitivas de [shadcn/ui](https://ui.shadcn.com) (Radix) en `src/core/ui/primitives`, iconos
lucide-react, tipografías Geist y Geist Mono (`@fontsource-variable`), paleta zinc con el verde Volador
(`#234a3a`) como acento. Micro-interacciones: motion, auto-animate, sonner (toasts), vaul (drawers) y
canvas-confetti (una ráfaga al completar la inducción). Todo respeta `prefers-reduced-motion`.

## Rutas

| Ruta | Contenido |
| --- | --- |
| `/` | Inicio con la grilla de módulos (SG-SST activo; los demás, próximamente) |
| `/sst` | Inducción SG-SST como asistente guiado (pasos `#formatos`, `#capacitacion`, `#evaluacion` y `#resumen`), con progreso guardado en el dispositivo |
| `/sst/capacitaciones` | Biblioteca de capacitaciones (presentaciones y videos, solo consulta) |
| `/sst/reportes` | Canal de reporte: botón "Reportar ahora", QR (tarjeta en escritorio, drawer en móvil) y conceptos clave |

## Desarrollo local (Node ≥ 22.23.4)

```sh
npm install
npm run dev       # http://localhost:4321
npm run check     # astro check (0 errores / 0 warnings)
npm run build     # astro check && astro build → dist/
npm run preview
```

## Con Docker Desktop

El portal de producción (nginx) es el servicio por defecto y queda corriendo de forma persistente
(`restart: unless-stopped`): vuelve a levantarse solo al reiniciar Docker Desktop o el equipo.

```sh
npm run docker:up     # build + levanta el portal → http://localhost:8080 (healthcheck cada 30 s)
npm run docker:logs   # logs en vivo del portal
npm run docker:down   # detiene y elimina el portal

npm run docker:dev    # desarrollo con hot reload → http://localhost:4321 (perfil "dev")
docker compose --profile dev down   # detiene también el contenedor de desarrollo
```

Equivalentes sin npm: `docker compose up -d --build portal-prod` y `docker compose --profile dev up -d portal-dev`.
Estado y salud: `docker ps` muestra `volador-portal-prod` como `healthy`.

El servicio `portal-dev` monta el código como volumen y usa sondeo de archivos
(`CHOKIDAR_USEPOLLING=true`) para que el hot reload funcione en Windows/macOS. Mientras esté activo ocupa el
puerto 4321, el mismo que usan las pruebas E2E: detenlo antes de ejecutar `npm run test:e2e`.

### Acceso desde el celular (misma red Wi-Fi)

Abre `http://<IP-local-del-equipo>:8080`. En Windows la IP se consulta con `ipconfig` (adaptador Wi-Fi o
Ethernet, campo "Dirección IPv4"). Si no carga, permite el puerto 8080 en el Firewall de Windows.

## Pruebas E2E y QA visual (Playwright)

```sh
npx playwright install chromium            # una vez
sudo npx playwright install-deps chromium  # una vez en Linux/WSL: librerías del sistema para Chromium
npm run test:e2e                           # build + preview + 2 proyectos: mobile (360x740) y desktop (1280x800)
npm run test:e2e:ui                        # modo interactivo
```

Sin permisos de administrador, la misma suite corre en la imagen oficial de Playwright (Linux):

```sh
docker run --rm --ipc=host --init --user "$(id -u):$(id -g)" -e HOME=/tmp \
  -v "$PWD":/work -w /work mcr.microsoft.com/playwright:v1.65.2-noble npx playwright test
```

Las capturas para revisión humana (cada página, cada paso de la inducción, la tarea abierta, el resumen final,
el visor de capacitaciones y, en móvil, el drawer del QR) quedan en `tests/e2e/__screenshots__/<proyecto>/`.
Nota: el `webServer` usa `astro preview --ignore-lock` porque Astro 7 pasa `preview` a segundo plano cuando
detecta un agente de IA, y Playwright necesita el proceso en primer plano.

## Dónde se edita el contenido

Todo el contenido de negocio vive en `src/modules/sst/data/`; los componentes no contienen textos, URLs ni
códigos de formato.

- `cobrasco.data.ts`: inducción (pasos, nombres cortos y anclas, actividades, textos del asistente, ficha técnica
  por defecto en `metaDefaults`). El correo del área de SST para el resumen final está pendiente
  (`TODO(datos): contactEmail`).
- `reports.data.ts`: canal de reportes (URL del formulario, QR, pasos de "¿Cómo funciona el reporte?" y el aviso
  mientras el canal está en configuración).
- `trainings.data.ts`: biblioteca de capacitaciones (categorías y recursos).
- `media.data.ts`: URLs compartidas (presentación de Canva y videos de Drive). La inducción y la biblioteca leen
  de aquí, así que un ID de video se cambia en un solo lugar.
- `navigation.data.ts`: pestañas del módulo y accesos rápidos.
- `concepts.data.ts`: conceptos clave del canal de reportes (peligro, riesgo, condiciones y actos inseguros).

- PDF de formatos: `public/docs/<CODIGO>.pdf` (ver `public/docs/README.md`).
- Marca (`src/core/config/site.ts`): logotipo en `public/images/brand/logo.svg` (o `.png`). Mientras no exista,
  se muestra el monograma "VC" sobre el verde Volador.
- QR del canal de reportes: PNG oficial en `public/images/sst/qr-reportes.png` (se descarga tal cual; reemplazarlo
  si cambia `reportUrl`). Después de reemplazarlo, `npm run qr:display` regenera la copia liviana que se muestra.

## Estructura

```
src/
  core/               # núcleo transversal (diseño, layout, persistencia, registro de módulos)
  modules/sst/        # módulo SG-SST (dominio, datos, servicios, componentes)
  modules.config.ts   # único punto que une core + módulos
  pages/              # rutas finas: solo composición
```

Nuevo módulo = carpeta `src/modules/<id>/` + una línea en `src/modules.config.ts`.
