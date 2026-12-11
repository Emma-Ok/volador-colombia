/** Permiso de escritura sobre las personas y sus certificados (casos de uso de `AdminService`). */
import { errores } from '../dominio/errores.ts';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import type { ContextoAdmin } from './admin.ts';

/** El rol `consulta` solo lee: 403 antes de buscar nada, y el intento queda en la auditoría. */
export async function exigirSst(
  { auditar }: Pick<ContextoAdmin, 'auditar'>,
  admin: AdminSesionActiva,
  accion: 'crear' | 'importar' | 'editar' | 'reiniciar' | 'revocar',
  trabajadorId: string | null = null,
): Promise<void> {
  if (admin.rol === 'sst') return;
  await auditar(admin, {
    accion: 'trabajador_denegado',
    entidad: 'trabajador',
    entidadId: trabajadorId,
    detalle: { accion, rol: admin.rol },
  });
  throw errores.soloSstPersonas();
}
