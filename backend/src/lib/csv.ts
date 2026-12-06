/**
 * CSV sin dependencias.
 *
 * - Lectura (importación): UTF-8 con o sin BOM, separador `,` o `;` (el de Excel en español), comillas dobles
 *   con `""` escapadas, saltos de línea CRLF o LF y campos entre comillas con saltos de línea.
 * - Escritura (exportación): lo que abre bien Excel en español: BOM UTF-8, separador `;` y CRLF.
 */

export const BOM = '﻿';

/** Una fila leída con el número de línea del archivo donde empieza (1 = primera línea). */
export interface FilaCsv {
  readonly linea: number;
  readonly campos: readonly string[];
}

/** Separador de la primera línea: el que aparece más fuera de comillas (`;` gana el empate, como Excel es-CO). */
export function detectarSeparador(texto: string): ';' | ',' {
  let comas = 0;
  let puntoYComa = 0;
  let enComillas = false;
  for (const ch of texto) {
    if (ch === '"') enComillas = !enComillas;
    else if (!enComillas && (ch === '\n' || ch === '\r')) break;
    else if (!enComillas && ch === ',') comas++;
    else if (!enComillas && ch === ';') puntoYComa++;
  }
  return comas > puntoYComa ? ',' : ';';
}

/** Lee el CSV completo. Las líneas en blanco se omiten (conservan su número para los mensajes de error). */
export function leerCsv(entrada: string): FilaCsv[] {
  const texto = entrada.startsWith(BOM) ? entrada.slice(1) : entrada;
  const separador = detectarSeparador(texto);
  const filas: FilaCsv[] = [];
  let campos: string[] = [];
  let campo = '';
  let enComillas = false;
  let linea = 1;
  let inicioFila = 1;

  const cerrarFila = () => {
    campos.push(campo);
    if (campos.some((c) => c.trim() !== '')) filas.push({ linea: inicioFila, campos });
    campos = [];
    campo = '';
  };

  for (let i = 0; i < texto.length; i++) {
    const ch = texto[i];
    if (enComillas) {
      if (ch === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (ch === '"') {
        enComillas = false;
      } else {
        if (ch === '\n') linea++;
        campo += ch;
      }
      continue;
    }
    if (ch === '"' && campo === '') enComillas = true;
    else if (ch === separador) {
      campos.push(campo);
      campo = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && texto[i + 1] === '\n') i++;
      cerrarFila();
      linea++;
      inicioFila = linea;
    } else campo += ch;
  }
  if (campo !== '' || campos.length > 0) cerrarFila();
  return filas;
}

export type ValorCsv = string | number | boolean | null | undefined;

/**
 * Escapa un valor para Excel: comillas si lleva `;`, comillas o saltos de línea. Un texto que empieza por
 * `= + - @` (o tabulador / retorno) se prefija con `'` para que Excel no lo ejecute como fórmula (inyección CSV).
 */
export function celdaCsv(valor: ValorCsv): string {
  if (valor === null || valor === undefined) return '';
  let texto = typeof valor === 'boolean' ? (valor ? 'Sí' : 'No') : String(valor);
  if (typeof valor === 'string' && /^[=+\-@\t\r]/.test(texto)) texto = `'${texto}`;
  return /[";\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** CSV listo para descargar: BOM + filas separadas por `;` y CRLF. */
export function escribirCsv(encabezado: readonly string[], filas: readonly (readonly ValorCsv[])[]): string {
  const lineas = [encabezado, ...filas].map((fila) => fila.map(celdaCsv).join(';'));
  return `${BOM}${lineas.join('\r\n')}\r\n`;
}
