import type { AdminPrueba } from './fakesNotificaciones.ts';
import type { SituacionPersona } from '@volador/shared';
import type { TrabajadorCertificado } from '../src/puertos/certificados.ts';
import type { SituacionesRepository } from '../src/puertos/situacion.ts';

const ACTIVA: SituacionPersona = { situacion: 'activo', fechaRetiro: null, motivoRetiro: null, retiradoPor: null, esPrueba: false };

/** Doble en memoria de `SituacionesRepository`, con la columna generada `vigente` (0031) que usan los demás. */
export function crearSituacionesEnMemoria(fuentes: {
  readonly trabajadores: readonly TrabajadorCertificado[];
  readonly admins: readonly AdminPrueba[];
}) {
  const guardadas = new Map<string, SituacionPersona>();
  const de = (id: string): SituacionPersona => guardadas.get(id) ?? ACTIVA;
  const existe = (id: string, empresaId: string) => fuentes.trabajadores.some((t) => t.id === id && t.empresaId === empresaId);
  const esPrueba = (id: string) => de(id).esPrueba;
  const retirada = (id: string) => de(id).situacion === 'retirado';
  const vigente = (id: string) => !retirada(id) && !esPrueba(id);

  const repo: SituacionesRepository = {
    async find(id, empresaId) {
      return existe(id, empresaId) ? de(id) : null;
    },
    async retirar(id, empresaId, { fecha, motivo, adminId }) {
      if (!existe(id, empresaId) || retirada(id)) return false;
      const admin = fuentes.admins.find((a) => a.id === adminId);
      guardadas.set(id, {
        ...de(id),
        situacion: 'retirado',
        fechaRetiro: fecha,
        motivoRetiro: motivo,
        retiradoPor: admin ? (admin.nombre ?? admin.email) : null,
      });
      return true;
    },
    async reactivar(id, empresaId) {
      if (!existe(id, empresaId) || !retirada(id)) return false;
      guardadas.set(id, { ...ACTIVA, esPrueba: esPrueba(id) });
      return true;
    },
    async marcarPrueba(id, empresaId, valor) {
      if (!existe(id, empresaId) || esPrueba(id) === valor) return false;
      guardadas.set(id, { ...de(id), esPrueba: valor });
      return true;
    },
    async listCedulasRetiradas(empresaId) {
      return new Set(fuentes.trabajadores.filter((t) => t.empresaId === empresaId && retirada(t.id)).map((t) => t.cedula));
    },
  };

  return { repo, de, esPrueba, retirada, vigente };
}

export type SituacionesEnMemoria = ReturnType<typeof crearSituacionesEnMemoria>;
