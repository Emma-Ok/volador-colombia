/** Utilidades puras sin dependencias, para el backend y el navegador (`@volador/shared/utilidades`). */

/** Copia de `objeto` sin esas claves (lo mismo que `const { clave: _, ...resto } = objeto`). */
export function omitir<T extends object, K extends keyof T>(objeto: T, ...claves: readonly K[]): Omit<T, K> {
  const copia = { ...objeto };
  for (const clave of claves) Reflect.deleteProperty(copia, clave);
  return copia;
}

/** Quita del final de `texto` todos los caracteres que cumplan `sobra`, en tiempo lineal. */
export function recortarFinal(texto: string, sobra: (caracter: string) => boolean): string {
  let fin = texto.length;
  while (fin > 0 && sobra(texto.charAt(fin - 1))) fin -= 1;
  return texto.slice(0, fin);
}

/** Sin las barras del final: `https://portal/` → `https://portal`. */
export const sinBarraFinal = (texto: string): string => recortarFinal(texto, (c) => c === '/');

/**
 * Forma mínima de un correo: una sola `@`, sin espacios, algo antes y un dominio con un punto que no esté en los
 * extremos. Equivale a `^[^@\s]+@[^@\s]+\.[^@\s]+$`, en tiempo lineal.
 */
export function pareceCorreo(texto: string): boolean {
  const [local, dominio, ...mas] = texto.split('@');
  if (!local || dominio === undefined || mas.length > 0 || /\s/.test(texto)) return false;
  return dominio.slice(1, -1).includes('.');
}
