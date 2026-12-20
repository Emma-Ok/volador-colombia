# Evaluaciones: tipos de pregunta, calificación e intentos

Para el responsable SST y para desarrollo. Aplica igual a las evaluaciones de los módulos de trabajadores
(`/api/sst`), de contratistas (`/api/contratistas`) y de la inducción general (`/api/induccion`): las tres pasan por
el mismo servicio. La calificación ocurre solo en el servidor; la persona nunca recibe cuál opción es correcta.

## Tipos de pregunta

| Tipo | Qué hace la persona | Cuándo acierta |
| --- | --- | --- |
| `unica` | Marca una opción. | La opción marcada es la correcta. |
| `multiple_exacta` («varias») | Marca una o más. | Marcó exactamente las correctas: todas y ninguna más. |
| `multiple_n` («elegir N») | Marca exactamente N. | Las N marcadas son correctas. |
| `grupos` («una por grupo») | En cada grupo marca lo que pide el grupo. | En cada grupo, las marcadas son correctas y de ese grupo. |
| `abierta` | Escribe un texto. | No se califica sola: la revisa el responsable SST. |

Una pregunta de opciones también puede tener «No se califica» (`califica = false`, p. ej. el EPP según el cargo).
Se guarda, pero no suma, y aparece en la ficha en **Respuestas para revisar**.

Si en una pregunta `multiple_n` o `grupos` todas las opciones son correctas, cualquier combinación válida acierta.
Es una decisión de contenido (en QA pasa con las preguntas 6, 8, 11 y 12 del módulo 1 de trabajadores).

## Preguntas por grupos

- El portal muestra cada grupo con su título y **solo sus opciones**. Si el grupo no tiene título, aparece «Grupo 1»,
  «Grupo 2»… Arriba se indica «Elige N de cada grupo». Si los grupos piden cantidades distintas, cada grupo dice la
  suya.
- No deja enviar hasta que cada grupo tenga lo que pide con opciones de ese grupo.
- El servidor responde **400 `respuestas_invalidas`** si una opción va en un grupo que no es el suyo, o si falta o
  sobra alguna. El intento sigue abierto: **no se gasta**.
- En la ficha (Evaluaciones → respuestas), cada opción dice a qué grupo pertenece. Si la persona la puso en otro grupo
  (intentos anteriores a esta regla), aparece «La puso en: …».

## Nota y denominador

Las preguntas que no se califican solas **no cuentan en el total**. La nota mínima se configura sobre el total con
todas las preguntas (p. ej. 10 de 12), y se exige la misma proporción sobre lo que sí se califica. La comparación
usa enteros, sin redondeos:

```
aprueba  ⇔  puntaje × total_configurado ≥ nota_mínima × total_calificable
```

Ejemplo del módulo 1 (12 preguntas de 1 punto, 2 para revisar, nota mínima 10):

| Aciertos | Cuenta | Resultado |
| --- | --- | --- |
| 10 de 10 | 10 × 12 = 120 ≥ 100 | Aprueba |
| 9 de 10 | 9 × 12 = 108 ≥ 100 | Aprueba |
| 8 de 10 | 8 × 12 = 96 < 100 | No aprueba |

- Sin preguntas para revisar, la regla es la de siempre: puntaje ≥ nota mínima.
- Con puntos por pregunta (escala 0–100), se suman los puntos de las calificables y la proporción se aplica igual.
- El portal y la ficha muestran «8 de 10 (2 para revisar)», y el mensaje de «no aprobaste» dice el mínimo sobre lo
  calificable («Necesitas 9 de 10»).
- **Intentos ya registrados:** no se recalifican. Su total guardado incluye las preguntas para revisar («8 de 12»), y
  así se siguen mostrando. Los certificados emitidos no cambian. Los nuevos guardan el puntaje sobre lo calificable.
- La regla pura está en `@volador/shared/evaluaciones/calificar` (`apruebaIntento`, `minimoParaAprobar`,
  `opcionesEnSuGrupo`, `tituloDeGrupo`).

## Intentos y reinicio

- Cada versión de la evaluación define sus intentos; cada persona usa los de la versión a la que quedó fijada. Solo
  cuentan los no archivados.
- **Al reprobar el último intento, el reinicio es automático**: el video de ese módulo vuelve a cero, los intentos
  se archivan (siguen en el historial de la ficha) y, al volver a ver el video, la persona recibe sus intentos de
  nuevo. La ficha dice cuántos, según la evaluación de su versión. Los admins reciben el aviso «agotó los intentos».
- **Reiniciar capacitación** (ficha → Acciones) es para una reinducción: reinicia el video y archiva los intentos
  aunque la persona no haya reprobado. El certificado y la identificación de peligros se conservan. No hace falta
  para que alguien que reprobó vuelva a intentarlo.
