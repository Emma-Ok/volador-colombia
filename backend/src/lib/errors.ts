import type { ApiError } from '@volador/shared';

export type HttpErrorStatus = 400 | 401 | 404 | 409 | 415 | 500;

/** Error de negocio con estado HTTP y mensaje en español apto para mostrar al trabajador. */
export class AppError extends Error {
  constructor(
    readonly status: HttpErrorStatus,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  toBody(): ApiError {
    return { error: { code: this.code, message: this.message } };
  }
}

export const errores = {
  noAutenticado: () => new AppError(401, 'no_autenticado', 'Tu sesión terminó. Vuelve a ingresar con tu cédula.'),
  noRegistrado: () => new AppError(404, 'no_registrado', 'No estás registrado, contacta al responsable SST'),
  cursoNoEncontrado: () => new AppError(404, 'curso_no_encontrado', 'Esta capacitación no existe o no está activa.'),
  baseDeDatos: () => new AppError(500, 'error_interno', 'No pudimos procesar la solicitud. Intenta de nuevo.'),
} as const;
