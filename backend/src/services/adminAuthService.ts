import { REGLAS_ADMIN, type SolicitudCodigo } from '@volador/shared';
import { generarToken, sha256Hex } from '../lib/crypto.ts';
import { errores } from '../lib/errors.ts';
import type {
  AdminSesionActiva,
  AdminSesionesRepository,
  AdminsRepository,
  AuditoriaRepository,
  CodigoCorreoRepository,
  OtpEventosRepository,
} from '../repositories/types.ts';

export interface AdminAuthServiceDeps {
  readonly admins: AdminsRepository;
  readonly adminSesiones: AdminSesionesRepository;
  readonly otpEventos: OtpEventosRepository;
  readonly codigoCorreo: CodigoCorreoRepository;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
}

export interface SesionAdminCreada {
  /** Token en claro: solo viaja en la cookie httpOnly `sst_admin`. En la base queda su SHA-256. */
  readonly token: string;
  readonly expiresAt: Date;
  readonly sesion: AdminSesionActiva;
}

export interface AdminAuthService {
  /** Envía el código si el correo es de un admin activo. Responde igual exista o no (no revela quién es admin). */
  solicitarCodigo(email: string): Promise<SolicitudCodigo>;
  verificarCodigo(email: string, codigo: string): Promise<SesionAdminCreada>;
  sesionDesdeToken(token: string): Promise<AdminSesionActiva | null>;
  logout(token: string): Promise<void>;
}

const SESION_MS = REGLAS_ADMIN.sesionHoras * 60 * 60 * 1000;
const VENTANA_MS = REGLAS_ADMIN.ventanaMinutos * 60 * 1000;

export function createAdminAuthService(deps: AdminAuthServiceDeps): AdminAuthService {
  const { admins, adminSesiones, otpEventos, codigoCorreo, auditoria, ahora } = deps;

  const inicioVentana = () => new Date(ahora().getTime() - VENTANA_MS).toISOString();

  return {
    async solicitarCodigo(email) {
      // El límite cuenta para cualquier correo (exista o no): no sirve para averiguar quién es admin.
      if ((await otpEventos.contarDesde(email, 'solicitud', inicioVentana())) >= REGLAS_ADMIN.maxSolicitudesCodigo) {
        throw errores.demasiadasSolicitudes();
      }
      await otpEventos.registrar(email, 'solicitud', ahora().toISOString());
      const admin = await admins.findActivoPorEmail(email);
      if (admin) await codigoCorreo.enviar(email);
      return { enviado: true };
    },

    async verificarCodigo(email, codigo) {
      if ((await otpEventos.contarDesde(email, 'fallo', inicioVentana())) >= REGLAS_ADMIN.maxFallosCodigo) {
        throw errores.demasiadasSolicitudes();
      }
      const admin = await admins.findActivoPorEmail(email);
      // Mismo error si el correo no es admin o si el código no sirve.
      const valido = admin !== null && (await codigoCorreo.verificar(email, codigo));
      if (!admin || !valido) {
        await otpEventos.registrar(email, 'fallo', ahora().toISOString());
        throw errores.codigoInvalido();
      }

      const momento = ahora();
      const token = generarToken();
      const tokenHash = await sha256Hex(token);
      const expiresAt = new Date(momento.getTime() + SESION_MS);
      await adminSesiones.deleteVencidas(admin.id, momento.toISOString());
      await adminSesiones.create({ adminId: admin.id, tokenHash, expiresAt: expiresAt.toISOString() });
      const sesion = await adminSesiones.findActivaPorHash(tokenHash, momento.toISOString());
      if (!sesion) throw errores.baseDeDatos();
      await auditoria.registrar({
        adminId: admin.id,
        empresaId: admin.empresaId,
        accion: 'login',
        entidad: 'admin',
        entidadId: admin.id,
        detalle: {},
      });
      return { token, expiresAt, sesion };
    },

    async sesionDesdeToken(token) {
      return adminSesiones.findActivaPorHash(await sha256Hex(token), ahora().toISOString());
    },

    async logout(token) {
      await adminSesiones.deleteByHash(await sha256Hex(token));
    },
  };
}
