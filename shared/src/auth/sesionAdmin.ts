import { z } from 'zod';
import { REGLAS_ADMIN } from '../reglas.ts';

/** Horas de la sesión del panel desde que se validó el código. */
export const SESION_ADMIN_HORAS: number = REGLAS_ADMIN.sesionHoras;

/** Respuesta de `GET /api/admin/auth/sesion`: si este navegador ya tiene la sesión del panel abierta. */
export const SesionAdminEstado = z.object({
  autenticado: z.boolean(),
  email: z.email().optional(),
  rol: z.enum(['sst', 'consulta']).optional(),
  expiraEn: z.iso.datetime().optional(),
});
export type SesionAdminEstado = z.infer<typeof SesionAdminEstado>;

/**
 * Límite duro de la sesión del panel: vale desde que se validó el código hasta `horas` después (sin incluir el
 * extremo). Una hora de validación en el futuro no es confiable → no vigente. Sin deslizamiento: usar el panel no
 * alarga la sesión.
 */
export function sesionAdminVigente(autenticadoEn: Date, ahora: Date, horas = SESION_ADMIN_HORAS): boolean {
  const transcurrido = ahora.getTime() - autenticadoEn.getTime();
  // Fecha inválida (NaN) o futura → no vigente.
  if (Number.isNaN(transcurrido) || transcurrido < 0) return false;
  return transcurrido < horas * 60 * 60 * 1000;
}
