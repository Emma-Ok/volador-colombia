import { audienciaDeTipo, REGLAS_PROGRESO, type LoginPayload, type SesionTrabajador } from '@volador/shared';
import { generarToken, hmacSha256Hex, sha256Hex } from '../lib/crypto.ts';
import { errores } from '../dominio/errores.ts';
import type {
  EmpresasRepository,
  LoginEventosRepository,
  MotivoFalloLogin,
  SesionesRepository,
  TrabajadoresRepository,
} from '../puertos/acceso.ts';
import { enmascararCedula } from '../dominio/certificados.ts';

export interface AuthServiceDeps {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly sesiones: SesionesRepository;
  readonly loginEventos: LoginEventosRepository;
  /** Clave del HMAC de la cédula en `login_eventos` (secreto del backend; en el Worker, la service role). */
  readonly claveHmacLogin: string;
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
   * Cédula + fecha de expedición + código de empresa. `origen`: IP del visitante (`CF-Connecting-IP`).
   * Límites en la ventana, también con los datos correctos: `maxFallosLogin` por IP (SHA-256) y
   * `maxFallosLoginCedula` por cédula (HMAC, desde cualquier IP) → 429.
   * Cédula inexistente, empresa equivocada o fecha incorrecta → el MISMO 401 `datos_no_coinciden`. Sin fecha
   * registrada → 403 `fecha_expedicion_pendiente` (no hay forma de entrar sin ella). Retirada, y solo si los datos
   * son correctos → 403 `acceso_inactivo` (con datos equivocados no se revela que existe).
   */
  login(payload: LoginPayload, origen: string): Promise<SesionCreada>;
  sesionDesdeToken(token: string): Promise<SesionTrabajador | null>;
  logout(token: string): Promise<void>;
}

const SESION_MS = REGLAS_PROGRESO.sesionHoras * 60 * 60 * 1000;
const VENTANA_LOGIN_MS = REGLAS_PROGRESO.ventanaLoginMinutos * 60 * 1000;

export function createAuthService(deps: AuthServiceDeps): AuthService {
  const { empresas, trabajadores, sesiones, loginEventos, claveHmacLogin, ahora } = deps;
  return {
    async login({ cedula, fechaExpedicion, codigoEmpresa }, origen) {
      const momento = ahora();
      const [clave, cedulaHash] = await Promise.all([
        sha256Hex(`login:${origen}`),
        hmacSha256Hex(claveHmacLogin, `login-cedula:${cedula}`),
      ]);
      const desde = new Date(momento.getTime() - VENTANA_LOGIN_MS).toISOString();
      const [fallosIp, fallosCedula] = await Promise.all([
        loginEventos.contarFallosDesde(clave, desde),
        loginEventos.contarFallosCedulaDesde(cedulaHash, desde),
      ]);
      if (fallosIp >= REGLAS_PROGRESO.maxFallosLogin || fallosCedula >= REGLAS_PROGRESO.maxFallosLoginCedula) {
        throw errores.demasiadosIngresos();
      }

      const fallar = async (motivo: MotivoFalloLogin) => {
        await loginEventos.registrarFallo(
          { claveHash: clave, cedulaHash, cedulaMascara: enmascararCedula(cedula), motivo },
          momento.toISOString(),
        );
      };

      const empresa = await empresas.findByCodigoAcceso(codigoEmpresa);
      // Mismo error si falla el código de empresa, la cédula o la fecha: no revela qué empresas ni cédulas existen.
      const trabajador = empresa ? await trabajadores.findByEmpresaYCedula(empresa.id, cedula) : null;
      if (!trabajador) {
        await fallar('no_coincide');
        throw errores.datosNoCoinciden();
      }
      if (trabajador.fechaExpedicion === null) {
        // Sin puerta trasera: sin fecha registrada no se entra (también cuenta como fallo para los límites).
        await fallar('sin_fecha');
        throw errores.fechaExpedicionPendiente();
      }
      if (trabajador.fechaExpedicion !== fechaExpedicion) {
        await fallar('fecha_incorrecta');
        throw errores.datosNoCoinciden();
      }
      if (trabajador.situacion === 'retirado') throw errores.accesoInactivo();

      const token = generarToken();
      const expiresAt = new Date(momento.getTime() + SESION_MS);
      await sesiones.deleteVencidas(trabajador.id, momento.toISOString());
      await sesiones.create({ trabajadorId: trabajador.id, tokenHash: await sha256Hex(token), expiresAt: expiresAt.toISOString() });

      return {
        token,
        expiresAt,
        // La audiencia (trabajador o contratista) decide a dónde lleva el frontend y qué API puede llamar.
        sesion: {
          trabajadorId: trabajador.id,
          empresaId: trabajador.empresaId,
          nombre: trabajador.nombre,
          audiencia: audienciaDeTipo(trabajador.tipo),
        },
      };
    },

    async sesionDesdeToken(token) {
      const activa = await sesiones.findActivaPorHash(await sha256Hex(token), ahora().toISOString());
      return (
        activa && { trabajadorId: activa.trabajadorId, empresaId: activa.empresaId, nombre: activa.nombre, audiencia: activa.audiencia }
      );
    },

    async logout(token) {
      await sesiones.deleteByHash(await sha256Hex(token));
    },
  };
}
