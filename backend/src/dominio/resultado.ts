import type { AppError } from './errores.ts';

/**
 * Resultado de una operación con errores ESPERADOS (validación, duplicados): el que llama decide qué hacer con el
 * error sin `try/catch`. Lo excepcional (permisos, recurso inexistente, base de datos caída) se sigue lanzando y lo
 * convierte `app.onError`.
 */
export type Result<T, E extends AppError = AppError> = Ok<T> | Err<E>;

export interface Ok<T> {
  readonly ok: true;
  readonly valor: T;
}

export interface Err<E> {
  readonly ok: false;
  readonly error: E;
}

export const ok = <T>(valor: T): Ok<T> => ({ ok: true, valor });
export const err = <E>(error: E): Err<E> => ({ ok: false, error });
