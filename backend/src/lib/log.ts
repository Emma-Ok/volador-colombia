/**
 * Logger estructurado: una línea JSON por evento (`nivel`, `evento`, `requestId` y campos planos), lista para Workers
 * Logs. **Sin datos personales**: los campos solo admiten valores simples y todo texto pasa por `sinDatosPersonales`
 * (correos, cédulas y teléfonos, tokens y URLs con query quedan enmascarados). Los ids internos (UUID) sí se
 * registran: no identifican a nadie fuera de la base.
 */
export type Nivel = 'info' | 'warn' | 'error';
export type ValorLog = string | number | boolean | null | undefined;
export type CamposLog = Readonly<Record<string, ValorLog>>;

/** Línea de log ya armada (lo que se escribe, en JSON). */
export type LineaLog = Readonly<Record<string, string | number | boolean | null>>;

let requestIdActual: () => string | undefined = () => undefined;
let escribir: (nivel: Nivel, linea: string) => void = (nivel, linea) => {
  if (nivel === 'error') console.error(linea);
  else if (nivel === 'warn') console.warn(linea);
  else console.log(linea);
};

/** `app.ts` indica de dónde sale el `requestId` de la petición en curso (contexto de Hono). */
export function configurarLog(opciones: { readonly requestId?: () => string | undefined; readonly escribir?: typeof escribir }): void {
  if (opciones.requestId) requestIdActual = opciones.requestId;
  if (opciones.escribir) escribir = opciones.escribir;
}

// eslint-disable-next-line sonarjs/super-linear-regex -- acotarla dejaría correos sin ocultar en el log; los textos son mensajes de error cortos.
const CORREO = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
/** 6 o más dígitos sueltos (cédula, teléfono, NIT); no toca los segmentos de un UUID ni números pegados a letras. */
const DIGITOS = /(?<![\w-])\d[\d.\s]{4,}\d(?![\w-])/g;
/** JWT, `Bearer …` y secuencias largas tipo token (≥ 32 caracteres base64url/hex) que no sean un UUID. */
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}';
const TOKEN = new RegExp(`\\b(?:eyJ[\\w-]+\\.[\\w-]+\\.[\\w-]+|Bearer\\s+\\S+|(?!${UUID}\\b)[A-Za-z0-9_-]{32,})\\b`, 'g');
/** La query de una URL puede llevar tokens o datos: se conserva solo el origen y la ruta. */
const QUERY = /(https?:\/\/[^\s?#]+)\?[^\s#]*/g;
const MAX_TEXTO = 500;

/** Texto apto para un log: sin correos, números de identificación, tokens ni queries; recortado. */
export function sinDatosPersonales(texto: string): string {
  return texto
    .replaceAll(QUERY, '$1?[…]')
    .replaceAll(CORREO, '[correo]')
    .replaceAll(TOKEN, '[token]')
    .replaceAll(DIGITOS, (m) => (m.replaceAll(/\D/g, '').length >= 6 ? '[número]' : m))
    .slice(0, MAX_TEXTO);
}

/** Nombre y mensaje (limpio) de un error cualquiera, para el campo `error`/`detalle`. */
export function describirError(error: unknown): { readonly error: string; readonly detalle: string } {
  if (error instanceof Error) return { error: error.name, detalle: sinDatosPersonales(error.message) };
  return { error: typeof error, detalle: sinDatosPersonales(String(error)) };
}

/** Primer problema de una validación zod: el campo (ruta) y el mensaje, nunca el valor recibido. */
export function describirZod(error: { readonly issues: readonly { readonly path: readonly PropertyKey[]; readonly message: string }[] }): {
  readonly campo: string;
  readonly problema: string;
} {
  const [primero] = error.issues;
  return { campo: primero ? primero.path.map(String).join('.') : '', problema: primero?.message ?? '' };
}

export function lineaLog(nivel: Nivel, evento: string, campos: CamposLog = {}): LineaLog {
  const linea: Record<string, string | number | boolean | null> = { nivel, evento };
  // El que pase quien tiene el contexto a mano (app.onError) o el de la petición en curso.
  const requestId = typeof campos['requestId'] === 'string' ? campos['requestId'] : requestIdActual();
  if (requestId) linea['requestId'] = requestId;
  for (const [clave, valor] of Object.entries(campos)) {
    if (valor === undefined || clave === 'nivel' || clave === 'evento' || clave === 'requestId') continue;
    linea[clave] = typeof valor === 'string' ? sinDatosPersonales(valor) : valor;
  }
  return linea;
}

function registrar(nivel: Nivel, evento: string, campos?: CamposLog): void {
  escribir(nivel, JSON.stringify(lineaLog(nivel, evento, campos)));
}

/** `log.error('db_error', { operacion, codigo })`: el evento en snake_case; los campos, valores simples. */
export const log = {
  info: (evento: string, campos?: CamposLog) => registrar('info', evento, campos),
  warn: (evento: string, campos?: CamposLog) => registrar('warn', evento, campos),
  error: (evento: string, campos?: CamposLog) => registrar('error', evento, campos),
} as const;
