import { REGLAS_ADMIN, sesionAdminVigente, type SesionAdminEstado, type SolicitudCodigo } from '@volador/shared';
import { generarToken, sha256Hex } from '../lib/crypto.ts';
import { errores } from '../dominio/errores.ts';
import type {
  AdminCuenta,
  AdminSesionActiva,
  AdminSesionGuardada,
  AdminSesionesRepository,
  AdminsRepository,
  AuditoriaRepository,
  CodigoCorreoRepository,
  EnlacesAdminRepository,
  OtpEventosRepository,
} from '../puertos/admin.ts';
import { urlRetornoEnlace } from '../dominio/admin.ts';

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
  /**
   * Sesión vigente: no vencida y dentro de las 24 h desde que se validó el código (`sesionAdminVigente`). Pasado el
   * límite la borra y devuelve `null` (hay que pedir un código nuevo). Usar el panel no la alarga.
   */
  sesionDesdeToken(token: string): Promise<AdminSesionGuardada | null>;
  /** Para `GET /auth/sesion`: si este navegador ya tiene sesión (sin datos de la empresa ni tokens). */
  estado(token: string | undefined): Promise<SesionAdminEstado>;
  /** Borra la sesión y deja `admin_logout` en `audit_log` (si la sesión seguía vigente). */
  logout(token: string): Promise<void>;
}

const SESION_MS = REGLAS_ADMIN.sesionHoras * 60 * 60 * 1000;
const VENTANA_MS = REGLAS_ADMIN.ventanaMinutos * 60 * 1000;
const ENLACE_MS = REGLAS_ADMIN.enlaceMinutos * 60 * 1000;

/** La misma sesión para el código y el enlace: cookie `sst_admin` + `audit_log` (`detalle.metodo`). */
async function crearSesion(deps: AdminAuthServiceDeps, admin: AdminCuenta, metodo: 'codigo' | 'enlace'): Promise<SesionAdminCreada> {
  const { adminSesiones, auditoria, ahora } = deps;
  const momento = ahora();
  const token = generarToken();
  const tokenHash = await sha256Hex(token);
  const expiresAt = new Date(momento.getTime() + SESION_MS);
  await adminSesiones.deleteVencidas(admin.id, momento.toISOString());
  await adminSesiones.create({ adminId: admin.id, tokenHash, autenticadoEn: momento.toISOString(), expiresAt: expiresAt.toISOString() });
  const sesion = await adminSesiones.findActivaPorHash(tokenHash, momento.toISOString());
  if (!sesion) throw errores.baseDeDatos();
  await auditoria.registrar({
    adminId: admin.id,
    empresaId: admin.empresaId,
    accion: 'admin_login',
    entidad: 'admin',
    entidadId: admin.id,
    detalle: { metodo },
  });
  return { token, expiresAt, sesion };
}

/** Ver `AdminAuthService.sesionDesdeToken`: fuera de las 24 h desde el código, borra la sesión. */
async function sesionVigente(deps: AdminAuthServiceDeps, token: string): Promise<AdminSesionGuardada | null> {
  const tokenHash = await sha256Hex(token);
  const momento = deps.ahora();
  const sesion = await deps.adminSesiones.findActivaPorHash(tokenHash, momento.toISOString());
  if (!sesion) return null;
  if (sesionAdminVigente(new Date(sesion.autenticadoEn), momento)) return sesion;
  await deps.adminSesiones.deleteByHash(tokenHash);
  return null;
}

/** Borra la sesión del token; si seguía vigente, `admin_logout` en `audit_log` (sin el token). */
async function cerrarSesion(deps: AdminAuthServiceDeps, token: string): Promise<void> {
  const tokenHash = await sha256Hex(token);
  const sesion = await deps.adminSesiones.findActivaPorHash(tokenHash, deps.ahora().toISOString());
  await deps.adminSesiones.deleteByHash(tokenHash);
  if (!sesion) return;
  await deps.auditoria.registrar({
    adminId: sesion.adminId,
    empresaId: sesion.empresaId,
    accion: 'admin_logout',
    entidad: 'admin',
    entidadId: sesion.adminId,
    detalle: {},
  });
}

export function createAdminAuthService(deps: AdminAuthServiceDeps): AdminAuthService {
  const { admins, otpEventos, codigoCorreo, enlacesAdmin, ahora } = deps;
  const nuevoId = deps.nuevoId ?? (() => crypto.randomUUID());

  const inicioVentana = () => new Date(ahora().getTime() - VENTANA_MS).toISOString();

  async function exigirSinBloqueo(email: string): Promise<void> {
    if ((await otpEventos.contarDesde(email, 'fallo', inicioVentana())) >= REGLAS_ADMIN.maxFallosCodigo) {
      throw errores.demasiadasSolicitudes();
    }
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
      return crearSesion(deps, admin, 'codigo');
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
      return crearSesion(deps, admin, 'enlace');
    },

    sesionDesdeToken: (token) => sesionVigente(deps, token),

    async estado(token) {
      const sesion = token ? await sesionVigente(deps, token) : null;
      if (!sesion) return { autenticado: false };
      return { autenticado: true, email: sesion.email, rol: sesion.rol, expiraEn: new Date(sesion.expiraEn).toISOString() };
    },

    logout: (token) => cerrarSesion(deps, token),
  };
}
