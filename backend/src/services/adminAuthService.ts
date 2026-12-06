import { REGLAS_ADMIN, RUTA_CONFIRMAR_ENLACE_ADMIN, type SolicitudCodigo } from '@volador/shared';
import { generarToken, sha256Hex } from '../lib/crypto.ts';
import { errores } from '../lib/errors.ts';
import type {
  AdminCuenta,
  AdminSesionActiva,
  AdminSesionesRepository,
  AdminsRepository,
  AuditoriaRepository,
  CodigoCorreoRepository,
  EnlacesAdminRepository,
  OtpEventosRepository,
} from '../repositories/types.ts';

export interface AdminAuthServiceDeps {
  readonly admins: AdminsRepository;
  readonly adminSesiones: AdminSesionesRepository;
  readonly otpEventos: OtpEventosRepository;
  readonly codigoCorreo: CodigoCorreoRepository;
  readonly enlacesAdmin: EnlacesAdminRepository;
  readonly auditoria: AuditoriaRepository;
  readonly ahora: () => Date;
  /** URL pública del portal: el enlace del correo vuelve a `${publicSiteUrl}${RUTA_CONFIRMAR_ENLACE_ADMIN}`. */
  readonly publicSiteUrl: string;
  /** Id de cada solicitud de enlace (por defecto `crypto.randomUUID`). */
  readonly nuevoId?: () => string;
}

export interface SesionAdminCreada {
  /** Token en claro: solo viaja en la cookie httpOnly `sst_admin`. En la base queda su SHA-256. */
  readonly token: string;
  readonly expiresAt: Date;
  readonly sesion: AdminSesionActiva;
}

export interface AdminAuthService {
  /**
   * Envía el correo (enlace y, si la plantilla lo trae, código) si el correo es de un admin activo. Responde igual
   * exista o no (no revela quién es admin).
   */
  solicitarCodigo(email: string): Promise<SolicitudCodigo>;
  verificarCodigo(email: string, codigo: string): Promise<SesionAdminCreada>;
  /**
   * Canjea el enlace del correo: `solicitud` (id de la URL de retorno) + `code` (de Supabase Auth). Un solo uso;
   * vencido, reutilizado o ajeno → 401 `enlace_invalido`. Misma sesión, límites y auditoría que el código.
   */
  confirmarEnlace(solicitud: string, code: string): Promise<SesionAdminCreada>;
  sesionDesdeToken(token: string): Promise<AdminSesionActiva | null>;
  logout(token: string): Promise<void>;
}

const SESION_MS = REGLAS_ADMIN.sesionHoras * 60 * 60 * 1000;
const VENTANA_MS = REGLAS_ADMIN.ventanaMinutos * 60 * 1000;
const ENLACE_MS = REGLAS_ADMIN.enlaceMinutos * 60 * 1000;

/**
 * URL de retorno del enlace: SIEMPRE la ruta fija del portal más el id de la solicitud. Nada que llegue del
 * cliente entra aquí (sin redirecciones abiertas); el destino final tras ingresar también es fijo (`/admin`).
 */
export function urlRetornoEnlace(publicSiteUrl: string, solicitud: string): string {
  return `${publicSiteUrl.replace(/\/+$/, '')}${RUTA_CONFIRMAR_ENLACE_ADMIN}?solicitud=${encodeURIComponent(solicitud)}`;
}

export function createAdminAuthService(deps: AdminAuthServiceDeps): AdminAuthService {
  const { admins, adminSesiones, otpEventos, codigoCorreo, enlacesAdmin, auditoria, ahora } = deps;
  const nuevoId = deps.nuevoId ?? (() => crypto.randomUUID());

  const inicioVentana = () => new Date(ahora().getTime() - VENTANA_MS).toISOString();

  async function exigirSinBloqueo(email: string): Promise<void> {
    if ((await otpEventos.contarDesde(email, 'fallo', inicioVentana())) >= REGLAS_ADMIN.maxFallosCodigo) {
      throw errores.demasiadasSolicitudes();
    }
  }

  /** La misma sesión para el código y el enlace: cookie `sst_admin` + `audit_log` (`detalle.metodo`). */
  async function crearSesion(admin: AdminCuenta, metodo: 'codigo' | 'enlace'): Promise<SesionAdminCreada> {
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
      detalle: { metodo },
    });
    return { token, expiresAt, sesion };
  }

  return {
    async solicitarCodigo(email) {
      // El límite cuenta para cualquier correo (exista o no): no sirve para averiguar quién es admin.
      if ((await otpEventos.contarDesde(email, 'solicitud', inicioVentana())) >= REGLAS_ADMIN.maxSolicitudesCodigo) {
        throw errores.demasiadasSolicitudes();
      }
      await otpEventos.registrar(email, 'solicitud', ahora().toISOString());
      const admin = await admins.findActivoPorEmail(email);
      if (!admin) return { enviado: true };

      const solicitud = nuevoId();
      const envio = await codigoCorreo.enviar(email, urlRetornoEnlace(deps.publicSiteUrl, solicitud));
      if (envio) {
        const momento = ahora();
        await enlacesAdmin.crear(
          {
            id: solicitud,
            email,
            codeVerifier: envio.codeVerifier,
            expiresAt: new Date(momento.getTime() + ENLACE_MS).toISOString(),
          },
          momento.toISOString(),
        );
      }
      return { enviado: true };
    },

    async verificarCodigo(email, codigo) {
      await exigirSinBloqueo(email);
      const admin = await admins.findActivoPorEmail(email);
      // Mismo error si el correo no es admin o si el código no sirve.
      const valido = admin !== null && (await codigoCorreo.verificar(email, codigo));
      if (!admin || !valido) {
        await otpEventos.registrar(email, 'fallo', ahora().toISOString());
        throw errores.codigoInvalido();
      }
      return crearSesion(admin, 'codigo');
    },

    async confirmarEnlace(solicitud, code) {
      // Se consume ANTES de canjear: un segundo intento con la misma solicitud ya no la encuentra.
      const enlace = await enlacesAdmin.consumir(solicitud, ahora().toISOString());
      if (!enlace) throw errores.enlaceInvalido();
      await exigirSinBloqueo(enlace.email);
      const admin = await admins.findActivoPorEmail(enlace.email);
      const cuenta = admin ? await codigoCorreo.canjearEnlace(code, enlace.codeVerifier) : null;
      // El código debe ser de la misma cuenta que pidió el enlace.
      if (!admin || cuenta !== enlace.email) {
        await otpEventos.registrar(enlace.email, 'fallo', ahora().toISOString());
        throw errores.enlaceInvalido();
      }
      return crearSesion(admin, 'enlace');
    },

    async sesionDesdeToken(token) {
      return adminSesiones.findActivaPorHash(await sha256Hex(token), ahora().toISOString());
    },

    async logout(token) {
      await adminSesiones.deleteByHash(await sha256Hex(token));
    },
  };
}
