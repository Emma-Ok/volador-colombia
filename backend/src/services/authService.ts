import { REGLAS_PROGRESO, type LoginPayload, type SesionTrabajador } from '@volador/shared';
import { generarToken, sha256Hex } from '../lib/crypto.ts';
import { errores } from '../lib/errors.ts';
import type {
  EmpresasRepository,
  LoginEventosRepository,
  SesionesRepository,
  TrabajadoresRepository,
} from '../repositories/types.ts';

export interface AuthServiceDeps {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly sesiones: SesionesRepository;
  readonly loginEventos: LoginEventosRepository;
  readonly ahora: () => Date;
}

export interface SesionCreada {
  /** Token en claro: solo viaja en la cookie httpOnly. En la base queda su SHA-256. */
  readonly token: string;
  readonly expiresAt: Date;
  readonly sesion: SesionTrabajador;
}

export interface AuthService {
  /**
   * `origen`: IP del visitante (`CF-Connecting-IP`). Los fallos se cuentan por su SHA-256: más de
   * `REGLAS_PROGRESO.maxFallosLogin` en la ventana → 429, también con la cédula correcta.
   */
  login(payload: LoginPayload, origen: string): Promise<SesionCreada>;
  sesionDesdeToken(token: string): Promise<SesionTrabajador | null>;
  logout(token: string): Promise<void>;
}

const SESION_MS = REGLAS_PROGRESO.sesionHoras * 60 * 60 * 1000;
const VENTANA_LOGIN_MS = REGLAS_PROGRESO.ventanaLoginMinutos * 60 * 1000;

export function createAuthService({ empresas, trabajadores, sesiones, loginEventos, ahora }: AuthServiceDeps): AuthService {
  return {
    async login({ cedula, codigoEmpresa }, origen) {
      const momento = ahora();
      const clave = await sha256Hex(`login:${origen}`);
      const desde = new Date(momento.getTime() - VENTANA_LOGIN_MS).toISOString();
      if ((await loginEventos.contarFallosDesde(clave, desde)) >= REGLAS_PROGRESO.maxFallosLogin) {
        throw errores.demasiadosIngresos();
      }

      const empresa = await empresas.findByCodigoAcceso(codigoEmpresa);
      // Mismo mensaje si falla el código o la cédula: no revela qué empresas existen.
      const trabajador = empresa ? await trabajadores.findByEmpresaYCedula(empresa.id, cedula) : null;
      if (!trabajador) {
        await loginEventos.registrarFallo(clave, momento.toISOString());
        throw errores.noRegistrado();
      }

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
