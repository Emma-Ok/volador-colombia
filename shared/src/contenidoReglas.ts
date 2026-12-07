/**
 * Validación del editor de evaluaciones SIN zod: la usan el navegador (isla del panel) y el servidor (esquemas de
 * `contenido.ts` y la publicación). Mensajes en español.
 */
import type { ModoNota, TipoPregunta } from './reglas.ts';

export interface PreguntaValidable {
  readonly tipo: TipoPregunta;
  readonly califica: boolean;
  readonly puntos: number;
  readonly seleccionar: number | null;
  readonly grupos: readonly { readonly id: string; readonly titulo: string; readonly seleccionar: number }[] | null;
  readonly opciones: readonly { readonly texto: string; readonly esCorrecta: boolean; readonly grupo: string | null }[];
}

export interface ConfigValidable {
  readonly preguntasPorIntento: number;
  readonly notaMinima: number;
  readonly modoNota: ModoNota;
  readonly ordenFijo: boolean;
}

/** Errores de forma de una pregunta (texto en español para el editor). Vacío = válida. */
export function erroresPregunta(p: PreguntaValidable): string[] {
  const errores: string[] = [];
  const correctas = p.opciones.filter((o) => o.esCorrecta);
  if (p.tipo === 'abierta') {
    if (p.califica) errores.push('Una pregunta abierta no se califica: la revisa el responsable SST.');
    if (p.opciones.length > 0) errores.push('Una pregunta abierta no lleva opciones.');
    return errores;
  }
  if (p.opciones.length < 2) errores.push('Agrega al menos 2 opciones.');
  const textos = p.opciones.map((o) => o.texto.toLowerCase());
  if (new Set(textos).size !== textos.length) errores.push('Hay opciones repetidas.');
  if (p.califica && correctas.length === 0) errores.push('Marca al menos una opción correcta (la clave).');
  if (p.tipo === 'unica' && p.califica && correctas.length > 1) errores.push('Selección única: marca solo una correcta.');
  if (p.tipo === 'multiple_n') {
    if (p.seleccionar === null) errores.push('Indica cuántas opciones debe marcar.');
    else if (p.seleccionar > p.opciones.length) errores.push('No puede pedir marcar más opciones de las que hay.');
    else if (p.califica && correctas.length < p.seleccionar) errores.push(`Marca al menos ${p.seleccionar} opciones correctas.`);
  }
  if (p.tipo === 'grupos') {
    const grupos = p.grupos ?? [];
    if (grupos.length < 2) errores.push('Define al menos 2 grupos.');
    const ids = new Set(grupos.map((g) => g.id));
    if (ids.size !== grupos.length) errores.push('Hay grupos repetidos.');
    if (p.opciones.some((o) => o.grupo === null || !ids.has(o.grupo))) errores.push('Cada opción debe pertenecer a un grupo.');
    for (const g of grupos) {
      const propias = p.opciones.filter((o) => o.grupo === g.id);
      if (propias.length < g.seleccionar) errores.push(`El grupo «${g.titulo}» tiene menos opciones de las que se piden.`);
      if (p.califica && propias.filter((o) => o.esCorrecta).length < g.seleccionar) {
        errores.push(`Marca al menos ${g.seleccionar} correcta(s) en el grupo «${g.titulo}».`);
      }
    }
  } else if (p.opciones.some((o) => o.grupo !== null)) {
    errores.push('Solo las preguntas por grupos asignan opciones a grupos.');
  }
  return errores;
}

/**
 * Errores que impiden publicar una versión (además de los de cada pregunta): puntaje total > 0, preguntas
 * suficientes y nota mínima alcanzable. Se calcula sobre las preguntas que salen en un intento (en orden fijo,
 * las primeras; al azar, en el peor caso, las de menor puntaje).
 */
export function erroresVersion(config: ConfigValidable, preguntas: readonly PreguntaValidable[]): string[] {
  const errores: string[] = [];
  if (preguntas.length === 0) return ['Agrega al menos una pregunta.'];
  preguntas.forEach((p, i) => {
    for (const e of erroresPregunta(p)) errores.push(`Pregunta ${i + 1}: ${e}`);
  });
  if (preguntas.length < config.preguntasPorIntento) {
    errores.push(`Cada intento muestra ${config.preguntasPorIntento} preguntas, pero hay ${preguntas.length}.`);
  }
  const valor = (p: (typeof preguntas)[number]) => (!p.califica ? 0 : config.modoNota === 'aciertos' ? 1 : p.puntos);
  const total = preguntas.reduce((t, p) => t + valor(p), 0);
  if (total <= 0) errores.push('El puntaje total debe ser mayor que 0: marca al menos una pregunta que califique.');
  const elegidas = config.ordenFijo
    ? preguntas.slice(0, config.preguntasPorIntento)
    : [...preguntas].sort((a, b) => valor(a) - valor(b)).slice(0, config.preguntasPorIntento);
  const alcanzable = elegidas.reduce((t, p) => t + valor(p), 0);
  if (total > 0 && alcanzable < config.notaMinima) {
    errores.push(
      `La nota mínima (${config.notaMinima}) no se alcanza: un intento puede sumar solo ${alcanzable} ${config.modoNota === 'aciertos' ? 'aciertos' : 'puntos'}.`,
    );
  }
  return errores;
}
