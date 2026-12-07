# Progreso por fases (trabajo autónomo)

Rama de las fases 1–2: `feat/gestor-contenido`. Fases 3–6: `refactor/arquitectura` (se crea desde la anterior).
Sin push ni deploy. Base de pruebas: **267** (backend, vitest) al empezar; nunca puede bajar.

## Estado

- **Fase actual:** 3 · Políticas de código

| Fase | Estado | Commits |
|---|---|---|
| 1 · Celular | hecha | `a47485a` (Alta 1–4), `5cc6ed6` (Media 5–9, migración 0022), `4f590a6` (Baja 10–16), `b239eaa` (encabezado en drawer) |
| 2 · Seguridad del gestor | hecha | `f2a3f1a` (Media 1 + Baja 5, migraciones 0023/0024), Media 2 + Bajas 3, 4, 8: ver log |
| 3 · Políticas de código | pendiente | |
| 4 · Backend hexagonal | pendiente | |
| 5 · Frontend | pendiente | |
| 6 · Cierre | pendiente | |

## Pendientes y notas

- Fase 1: verificado a 360 px contra dev (trabajador y contratista): `scrollWidth` = 360 y la barra "Continuar"
  dentro de la pantalla; e2e `layout` (sin scroll horizontal) en verde en móvil y escritorio.

- La e2e `programa` (móvil) está desactualizada: en dev la primera actividad es un formato digital y la prueba
  busca "Marcar como firmado". No es de estos cambios.
- Punto 17 de la revisión móvil (offset de los toasts en iPhone) quedó fuera del alcance pedido.

- Fase 2: 0023 (trigger solo-borrador en preguntas/opciones + funciones atómicas con `for update`) y 0024
  (`contenido_crear_pregunta`) aplicadas en dev; advisors sin hallazgos nuevos. Los seeds usan
  `set volador.carga_inicial = 'on'`. Pruebas: 267 → 273. Pendientes 6, 7, 9, 11–13 en `docs/pendientes-seguridad.md`.
