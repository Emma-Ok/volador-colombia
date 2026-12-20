/**
 * Reglas puras de la calificación de un intento, comunes al servidor (que califica) y al navegador (que solo deja
 * enviar respuestas que encajan). Sin zod: se pueden importar en las islas.
 */

/** Puntos de una pregunta del intento y si se califica sola (las abiertas o con `califica = false`, no). */
export interface PuntosDePregunta {
  readonly puntos: number;
  readonly califica: boolean;
}

export interface TotalesIntento {
  /** Puntos de todas las preguntas del intento (lo que se configuró: p. ej. 12). */
  readonly total: number;
  /** Puntos de las que se califican solas (p. ej. 10 si 2 quedan para revisar). */
  readonly calificable: number;
}

export function totalesDelIntento(preguntas: readonly PuntosDePregunta[]): TotalesIntento {
  return {
    total: preguntas.reduce((t, p) => t + p.puntos, 0),
    calificable: preguntas.reduce((t, p) => t + (p.califica ? p.puntos : 0), 0),
  };
}

/**
 * ¿Aprueba? La nota mínima está pensada sobre el total configurado (p. ej. 10 de 12); las preguntas que no se
 * califican salen del denominador y se exige la misma proporción: puntaje / calificable ≥ notaMinima / total,
 * comparado con enteros (puntaje × total ≥ notaMinima × calificable) para no depender del redondeo.
 * Sin preguntas que no califiquen (total = calificable) queda igual que antes: puntaje ≥ notaMinima.
 */
export function apruebaIntento(puntaje: number, notaMinima: number, totales: TotalesIntento): boolean {
  if (totales.calificable <= 0) return false;
  return puntaje * totales.total >= notaMinima * totales.calificable;
}
