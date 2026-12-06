import { REGLAS_PROGRESO, type LoginPayload, type SesionTrabajador } from '@volador/shared';
import { generarToken, sha256Hex } from '../lib/crypto.ts';
import { errores } from '../lib/errors.ts';
import type { EmpresasRepository, SesionesRepository, TrabajadoresRepository } from '../repositories/types.ts';

export interface AuthServiceDeps {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly sesiones: SesionesRepository;
  readonly ahora: () => Date;
}

export interface SesionCreada {
  /** Token en claro: solo viaja en la cookie httpOnly. En la base queda su SHA-256. */
  readonly token: string;
  readonly expiresAt: Date;
  readonly sesion: SesionTrabajador;
}

export interface AuthService {
  login(payload: LoginPayload): Promise<SesionCreada>;
  sesionDesdeToken(token: string): Promise<SesionTrabajador | null>;
  logout(token: string): Promise<void>;
}

const SESION_MS = REGLAS_PROGRESO.sesionHoras * 60 * 60 * 1000;

export function createAuthService({ empresas, trabajadores, sesiones, ahora }: AuthServiceDeps): AuthService {
  return {
    async login({ cedula, codigoEmpresa }) {
      const empresa = await empresas.findByCodigoAcceso(codigoEmpresa);
      // Mismo mensaje si falla el código o la cédula: no revela qué empresas existen.
      const trabajador = empresa ? await trabajadores.findByEmpresaYCedula(empresa.id, cedula) : null;
      if (!trabajador) throw errores.noRegistrado();

      const momento = ahora();
      const token = generarToken();
      const expiresAt = new Date(momento.getTime() + SESION_MS);
      await sesiones.deleteVencidas(trabajador.id, momento.toISOString());
      await sesiones.create({ trabajadorId: trabajador.id, tokenHash: await sha256Hex(token), expiresAt: expiresAt.toISOString() });

      return {
        token,
        expiresAt,
        sesion: { trabajadorId: trabajador.id, empresaId: trabajador.empresaId, nombre: trabajador.nombre },
      };
    },

    async sesionDesdeToken(token) {
      const activa = await sesiones.findActivaPorHash(await sha256Hex(token), ahora().toISOString());
      return activa && { trabajadorId: activa.trabajadorId, empresaId: activa.empresaId, nombre: activa.nombre };
    },

    async logout(token) {
      await sesiones.deleteByHash(await sha256Hex(token));
    },
  };
}
