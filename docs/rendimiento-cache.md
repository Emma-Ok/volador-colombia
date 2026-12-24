# Rendimiento y caché

La base responde en 0,1–1,3 ms; lo que tarda es ir y volver a ella. Por eso el orden es: acercar el Worker a la base,
hacer menos viajes en fila y, al final, guardar en memoria el contenido que casi no cambia.

## Cómo medir
Cada petición a la API deja una línea `peticion` en Workers Logs (y en `docker compose logs dev`):

| Campo | Qué es |
| --- | --- |
| `ruta`, `metodo`, `estado` | La ruta como patrón (`/api/sst/cursos/:id`), sin ids ni datos personales |
| `duracionMs` | Lo que tardó la API |
| `consultas`, `esperaMs` | Peticiones a Supabase y la suma de sus esperas (en paralelo puede superar la duración) |
| `cacheAciertos`, `cacheFallos` | Lecturas resueltas o no por la memoria |

Estos números no van en la respuesta: las consultas de un login dirían si una cédula existe.

## Ubicación del Worker
`volador-api-qa` corre junto a su base: `placement.region` en `backend/wrangler.jsonc` (`aws:us-west-2`). Si la base
cambia de región, hay que cambiarlo. **Producción no lo tiene**: al definir su proyecto de Supabase, agregar la misma línea
con su región.

## Qué se guarda en memoria (`backend/src/adaptadores/cache/`)
| Dato | Vida |
| --- | --- |
| Programa y versión de evaluación por id (nunca un borrador) | 1 min |
| Preguntas de una versión | 5 min |
| Esquema de un formato, por empresa | 1 min |
| Catálogo de peligros | 1 h |
| Logo y firmas (cada cambio es un archivo nuevo; máximo 512 KB) | 1 h |
| Estado de un video en la lista del panel | 30 s |

La memoria es de cada instancia (isolate) del Worker y se pierde con ella. Reglas:

- **Nunca** se guardan sesiones, permisos, avance, intentos, respuestas, inscripciones ni certificados.
- Cuál es la versión publicada se lee siempre de la base: con un dato viejo alguien quedaría inscrito en una archivada.
- El gestor de contenido lee sin caché. Al publicar, o al cambiar las ayudas de un formato, se vacía la memoria de esa
  instancia; en las demás lo anterior dura hasta 1 minuto.
- Solo valores resueltos (una petición de Workers no puede esperar la E/S de otra) y congelados.
- Una migración que toque contenido publicado se ve al minuto (preguntas, 5 min; catálogo de peligros, 1 h) o al desplegar.

## Navegador
- `/docs`, `/icons` e `/images`: un día (`cabeceras.ts`). El service worker los confirma con el servidor al guardarlos.
- La inducción general (`/sst/induccion`, `/contratistas/induccion`) se abre desde la copia guardada y se corrige sola.
- La API y las páginas con sesión siguen en `no-store`.
