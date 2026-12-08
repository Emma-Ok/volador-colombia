# ADR: arquitectura hexagonal liviana en el backend y reglas de calidad en el código

- **Estado:** aceptada (rama `refactor/arquitectura`, diciembre de 2026)
- **Alcance:** `backend/src` (capas), `frontend/src` (islas React), `shared/src` (reglas comunes) y la configuración de
  ESLint en `pnpm -r check`.

## Contexto

El backend creció con tres capas planas: `routes/`, `services/` y `repositories/`. Con los diez dominios
(acceso, cursos y progreso, evaluación, certificados, peligros, programa, contenido, formatos, contratistas y admin),
`repositories/supabaseRepositories.ts` llegó a 2653 líneas y `repositories/types.ts` a 1012. Los servicios mezclaban
reglas puras (calificar, calcular estados, armar el código del certificado) con orquestación (permisos, auditoría,
llamadas a la base), así que una regla solo se podía probar montando el servicio entero.

En el frontend pasaba lo mismo: los cinco componentes del recorrido (`ProgramaShell`, `FormatoDigital`,
`DocumentoPanel`, `EvaluacionWizard` y `CursoVideo`) tenían entre 400 y 750 líneas, con nueve o diez `useState`
que cambiaban juntos, ternarios anidados y complejidad de hasta 47. Además, algunas reglas estaban copiadas en el
navegador y en el servidor ("¿la respuesta está completa?", "¿en qué paso se retoma el módulo?").

Nada de eso era un error, pero hacía caro cada cambio: un ajuste en contratistas obligaba a leer un archivo de
2600 líneas, y nada impedía que una regla del navegador se separara de la del servidor.

## Decisión

### 1. Backend: hexagonal liviana

```
http/         rutas Hono y middleware: sesión, validación zod (esquemas de shared/) y códigos de estado
aplicacion/   casos de uso por dominio (create<Dominio>Service): permisos, auditoría y orquestación;
              index.ts arma el cableado (createServices)
dominio/      reglas puras por dominio: sin E/S, sin Supabase, sin Hono
puertos/      contratos (interfaces de repositorio por dominio, Stream, correo); index.ts = Repositories
adaptadores/  supabase/ (único que toca la base y Storage), stream/ (Cloudflare Stream), resend/ (correo)
lib/          utilidades sin capa (errores, crypto, csv, qr, html, imágenes)
```

Dirección de dependencias: `http → aplicacion → puertos ← adaptadores`, con `dominio` usado desde `aplicacion`.
`dominio` solo importa `shared`, `lib` y tipos de `puertos` (`import type`). `@supabase/*` solo aparece en
`adaptadores/supabase`. Una ruta nunca llama a un repositorio.

Es **liviana** a propósito: sin contenedor de inyección, sin clases de entidad y sin mapeadores por capa. Un caso de uso
es una función fábrica que recibe sus puertos y el reloj. Los puertos son interfaces TypeScript. Las pruebas pasan
repositorios en memoria.

### 2. Las reglas se hacen cumplir con pruebas y lint, no con la documentación

- `backend/test/arquitectura.test.ts` recorre los imports y falla si una capa depende de otra que no le toca, o si
  `@supabase` aparece fuera de `adaptadores/supabase`. Tiene un control para no pasar en vacío.
- `backend/test/dominio.test.ts` prueba las reglas puras sin montar servicios.
- ESLint (solo reglas del núcleo; typescript-eslint aporta el parser) corre dentro de `pnpm -r check`:
  - archivo: aviso sobre 400 líneas y error sobre 600;
  - función: máximo 80 líneas;
  - complejidad: máximo 12;
  - profundidad: máximo 4;
  - sin ternarios anidados.

  Las líneas se cuentan sin las vacías ni los comentarios.
- Lo que ya violaba esas reglas (57 archivos) quedó al principio en una lista temporal de excepciones, cada archivo
  con su valor real como tope (podía bajar, no subir). La lista se vació en la fase 6 y se eliminó: hoy no hay
  excepciones por archivo.

### 3. Frontend: lógica en hooks, wizards con reducer

- Una isla delgada que compone subcomponentes. La lógica va en hooks (`services/use*.ts`) y las transiciones de
  estado en reducers puros con acciones con nombre (`lib/*Reducer.ts`).
- Retornos tempranos y mapas en lugar de ternarios anidados o `if` anidados.
- Si una regla vale en el navegador y en el servidor, vive en `@volador/shared/reglas` (sin zod, seguro en el
  bundle) y tiene pruebas.

## Alternativas consideradas

1. **Mantener las tres capas y solo partir archivos.** Bajaba el tamaño, pero las reglas puras seguían mezcladas con
   la E/S y nada impedía que las dependencias se cruzaran. Se descartó.
2. **Arquitectura limpia completa** (entidades, mapeadores por capa, contenedor de inyección). Duplicaba tipos que ya
   están en `shared/` (zod) y agregaba ceremonia en un Worker pequeño. Se descartó por el diseño más simple.
3. **Reglas de lint con plugins de arquitectura** (p. ej. `eslint-plugin-boundaries`). Implica otra dependencia. La
   prueba de arquitectura con vitest cubre lo mismo con código propio. Se descartó.

## Consecuencias

- **A favor:**
  - Cada dominio se lee en cinco archivos cortos (puerto, adaptador, caso de uso, reglas y ruta).
  - Las reglas puras se prueban sin montar nada.
  - Cambiar Supabase, Stream o Resend toca solo su adaptador.
  - Las reglas comunes del navegador y del servidor ya no se pueden separar.
- **En contra:**
  - Hay más archivos (de 183 a 273 en `src/`).
  - Algunos tipos se repiten entre el puerto y la fila de la base.
  - Los casos de uso grandes (`admin`, `adminContratistas`, `contenido`, `contenidoProgramas`…) se partieron en
    funciones de módulo que reciben un contexto compartido (`contexto<X>(deps)`); la fábrica solo las cablea. Es
    un paso más de indirección al leer el código.
- **Sin cambios visibles:**
  - las rutas HTTP, los contratos de la API, el esquema y los textos de la interfaz son los mismos;
  - las pruebas pasaron de 267 a 295 y nunca bajaron.

## Cómo aplicarla

- Código nuevo en el backend: skill `arquitectura-backend` (y `endpoint-backend` para las rutas).
- Islas React: skill `calidad-frontend`.
- Antes de terminar: `pnpm -r check` (incluye ESLint), `pnpm -r build` y `pnpm test`.
