# Progreso por fases (trabajo autónomo)

Rama de las fases 1–2: `feat/gestor-contenido`. Fases 3–6: `refactor/arquitectura` (se crea desde la anterior).
Sin push ni deploy. Base de pruebas: **267** (backend, vitest) al empezar; nunca puede bajar.

## Estado

- **Fase actual:** 2 · Seguridad del gestor

| Fase | Estado | Commits |
|---|---|---|
| 1 · Celular | hecha | `a47485a` (Alta 1–4), `5cc6ed6` (Media 5–9, migración 0022), `4f590a6` (Baja 10–16), encabezado: ver log |
| 2 · Seguridad del gestor | pendiente | |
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
