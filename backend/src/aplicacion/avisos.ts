/** Bandeja del trabajador y del contratista: solo los avisos de la persona de la sesión. */
import { LIMITE_AVISOS, type BandejaAvisos, type SesionTrabajador } from '@volador/shared';
import { ErrorNoEncontrado } from '../dominio/errores.ts';
import type { AvisosRepository } from '../puertos/avisos.ts';

export const erroresAvisos = {
  noEncontrado: () => new ErrorNoEncontrado('aviso_no_encontrado', 'Este aviso no existe.'),
};

export interface AvisosService {
  bandeja(sesion: SesionTrabajador): Promise<BandejaAvisos>;
  /** 404 si no existe o es de otra persona. */
  leer(sesion: SesionTrabajador, id: string): Promise<BandejaAvisos>;
  leerTodos(sesion: SesionTrabajador): Promise<BandejaAvisos>;
}

export function createAvisosService({ avisos, ahora }: { readonly avisos: AvisosRepository; readonly ahora: () => Date }): AvisosService {
  async function bandeja({ trabajadorId }: SesionTrabajador): Promise<BandejaAvisos> {
    const [items, noLeidos] = await Promise.all([avisos.listar(trabajadorId, LIMITE_AVISOS), avisos.contarNoLeidos(trabajadorId)]);
    return { items, noLeidos };
  }
  return {
    bandeja,
    async leer(sesion, id) {
      if (!(await avisos.marcarLeido(sesion.trabajadorId, id, ahora().toISOString()))) throw erroresAvisos.noEncontrado();
      return bandeja(sesion);
    },
    async leerTodos(sesion) {
      await avisos.marcarTodos(sesion.trabajadorId, ahora().toISOString());
      return bandeja(sesion);
    },
  };
}
