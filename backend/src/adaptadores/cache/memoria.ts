import { contarCache } from '../../lib/metricas.ts';

/**
 * Caché en memoria del isolate (vive entre peticiones, no se comparte entre isolates). Reglas:
 * - solo valores **ya resueltos**: en Workers una petición no puede esperar la E/S (la promesa) de otra;
 * - los valores quedan congelados: los comparten todas las peticiones;
 * - al llegar al máximo sale el más antiguo.
 */
export interface OpcionesMemoria {
  readonly vidaMs: number;
  readonly maximo: number;
  readonly ahora?: (() => number) | undefined;
}

export interface Memoria<T> {
  /** `undefined` si no está o ya venció. Cuenta el acierto o el fallo en las métricas de la petición. */
  leer(clave: string): T | undefined;
  guardar(clave: string, valor: T): void;
  vaciar(): void;
}

function congelar(valor: unknown): void {
  // Los bytes no se pueden congelar: quien los guarda entrega copias.
  if (typeof valor !== 'object' || valor === null || ArrayBuffer.isView(valor) || Object.isFrozen(valor)) return;
  Object.freeze(valor);
  Object.values(valor).forEach(congelar);
}

export function crearMemoria<T>({ vidaMs, maximo, ahora = Date.now }: OpcionesMemoria): Memoria<T> {
  const entradas = new Map<string, { readonly valor: T; readonly venceEn: number }>();
  return {
    leer(clave) {
      const entrada = entradas.get(clave);
      const vigente = entrada !== undefined && entrada.venceEn > ahora();
      if (entrada && !vigente) entradas.delete(clave);
      contarCache(vigente);
      return vigente ? entrada.valor : undefined;
    },
    guardar(clave, valor) {
      congelar(valor);
      entradas.delete(clave);
      const [masAntigua] = entradas.keys();
      if (entradas.size >= maximo && masAntigua !== undefined) entradas.delete(masAntigua);
      entradas.set(clave, { valor, venceEn: ahora() + vidaMs });
    },
    vaciar: () => entradas.clear(),
  };
}

/** Lo guardado o, si no está, lo que devuelva `buscar` (se guarda solo si `guardable`; `null` nunca). */
export async function recordar<T>(
  memoria: Memoria<T>,
  clave: string,
  buscar: () => Promise<T | null>,
  guardable: (valor: T) => boolean = () => true,
): Promise<T | null> {
  const guardado = memoria.leer(clave);
  if (guardado !== undefined) return guardado;
  const valor = await buscar();
  if (valor !== null && guardable(valor)) memoria.guardar(clave, valor);
  return valor;
}
