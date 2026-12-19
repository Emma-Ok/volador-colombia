import type {
  DatosFormato,
  EsquemaFormato,
  EnviarFormatoPayload,
  FormatoTrabajador,
  ResultadoEnvioFormato,
  SesionTrabajador,
  VistaPreviaFormatoPayload,
} from '@volador/shared';
import { hmacSha256Hex } from '../lib/crypto.ts';
import { errores, type ErrorValidacion } from '../dominio/errores.ts';
import { err, ok, type Result } from '../dominio/resultado.ts';
import type { EmpresasContratistasRepository } from '../puertos/contratistas.ts';
import type { FormatoDefinicion, FormatosRepository, RespuestaFormato } from '../puertos/formatos.ts';
import type { EmpresasRepository, TrabajadoresRepository } from '../puertos/acceso.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import type { MarcaRepository } from '../puertos/marca.ts';
import { enmascararIp, generarPdfFormato } from './formatoPdf.ts';
import type { ProgramaService } from './programa.ts';
import {
  calcularPrellenado,
  prepararDatos,
  perfilDiligenciado,
  resolverFirma,
  canonico,
  nombreArchivoFormato,
} from '../dominio/formatos.ts';
import type { FirmaResuelta, PerfilFormato, Prellenado } from '../dominio/formatos.ts';
import { notificadorNulo, type Notificador } from './notificaciones.ts';
import { describirError, log } from '../lib/log.ts';

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Huella SHA-256 de lo firmado: formato, firmante, fecha, datos y la firma (su SHA-256). */
export async function huellaEnvio(entrada: {
  readonly codigo: string;
  readonly version: string;
  readonly cedula: string;
  readonly enviadoAt: string;
  readonly datos: DatosFormato;
  /** `null` en los formatos sin firma. */
  readonly firma: FirmaResuelta | null;
}): Promise<string> {
  const { firma, ...resto } = entrada;
  // El trazo conserva la huella de siempre (SHA-256 de la imagen); la escrita lleva su tipo y el nombre.
  const huellaFirma = firma?.tipo === 'escrita' ? { tipo: 'escrita', nombre: firma.nombre } : null;
  const texto = canonico({ ...resto, firma: firma?.tipo === 'trazo' ? await sha256Bytes(firma.png) : huellaFirma });
  return sha256Bytes(new TextEncoder().encode(texto));
}

export { sha256Bytes };

// ── Aviso al responsable SST (preparado, apagado con EMAIL_ENABLED=false) ───────────────────────────────────

export interface AvisoFormatoEnviado {
  readonly empresaId: string;
  readonly codigo: string;
  readonly titulo: string;
  readonly trabajador: string;
  readonly enviadoAt: string;
  /** SHA-256 del PDF. El aviso nunca lleva respuestas ni el PDF: el responsable lo consulta en el panel. */
  readonly hash: string;
}

export interface NotificadorFormatos {
  formatoEnviado(aviso: AvisoFormatoEnviado): Promise<void>;
}

/**
 * Notificador por correo. Con `habilitado = false` (EMAIL_ENABLED=false, el valor por defecto) no envía nada: solo
 * deja una línea en el log. Para activarlo falta elegir el proveedor y guardar su clave como secreto.
 */
export function crearNotificadorCorreo(habilitado: boolean): NotificadorFormatos {
  return {
    async formatoEnviado(aviso) {
      if (!habilitado) {
        log.info('correo_aviso_omitido', { motivo: 'EMAIL_ENABLED=false', formato: aviso.codigo });
        return;
      }
      log.warn('correo_aviso_omitido', { motivo: 'sin_proveedor', formato: aviso.codigo });
    },
  };
}

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface OrigenEnvio {
  readonly ip: string;
  readonly userAgent: string | null;
}

export interface PdfFormato {
  readonly contenido: Uint8Array;
  readonly nombreArchivo: string;
}

export interface FormatosService {
  /** `GET /api/sst/formatos/:actividadId`. */
  obtener(sesion: SesionTrabajador, actividadId: string): Promise<FormatoTrabajador>;
  /** PDF sin guardar (marca "VISTA PREVIA"). La firma es opcional. */
  /** Formato ya enviado, campo inválido o firma ilegible → error esperado (no se lanza). */
  vistaPrevia(sesion: SesionTrabajador, actividadId: string, payload: VistaPreviaFormatoPayload): Promise<Result<PdfFormato>>;
  /** Valida, genera el PDF, lo guarda en Storage y registra la respuesta (inmutable). 409 si ya lo envió. */
  /** Como `vistaPrevia`, más la firma obligatoria y el envío duplicado (dos a la vez): errores esperados. */
  enviar(
    sesion: SesionTrabajador,
    actividadId: string,
    payload: EnviarFormatoPayload,
    origen: OrigenEnvio,
  ): Promise<Result<ResultadoEnvioFormato>>;
  /** PDF enviado (solo su dueño: se busca por su sesión). */
  pdf(sesion: SesionTrabajador, actividadId: string): Promise<PdfFormato>;
}

export interface FormatosServiceDeps {
  readonly formatos: FormatosRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly empresas: EmpresasRepository;
  readonly programa: ProgramaService;
  /** Empresa contratista de la persona (prellenado `empresa_contratista`). */
  readonly empresasContratistas?: Pick<EmpresasContratistasRepository, 'findDeTrabajador'>;
  /** Logo de la empresa para el encabezado del PDF. */
  readonly marca: Pick<MarcaRepository, 'descargarImagen'>;
  readonly notificador: NotificadorFormatos;
  /** Bandeja del panel: aviso `formato_firmado` (nunca lanza; sin respuestas ni la firma). */
  readonly notificaciones?: Notificador;
  /** Clave del HMAC de la IP (`ip_hash`). */
  readonly claveHmac: string;
  readonly ahora: () => Date;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

const bytesSeguros = (n: number) => crypto.getRandomValues(new Uint8Array(n));

/** Dependencias y ayudantes compartidos por los casos de uso de FormatosService. */
function contextoFormatos(deps: FormatosServiceDeps) {
  const { formatos, trabajadores, empresas, programa, marca, notificador, claveHmac, ahora } = deps;
  const aleatorios = deps.bytesAleatorios ?? bytesSeguros;
  const notificaciones = deps.notificaciones ?? notificadorNulo;

  async function contexto(sesion: SesionTrabajador, actividadId: string) {
    const { formatoId, programaId } = await programa.formatoDisponible(sesion, actividadId);
    const [formato, trabajador, empresa, laboral, respuesta, otras, empresaContratista] = await Promise.all([
      formatos.findFormato(formatoId, sesion.empresaId),
      trabajadores.findParaCertificado(sesion.trabajadorId),
      empresas.findParaCertificado(sesion.empresaId),
      formatos.findPerfilLaboral(sesion.trabajadorId),
      formatos.findRespuesta(sesion.trabajadorId, formatoId),
      formatos.respuestasPorCodigo(sesion.trabajadorId, sesion.empresaId),
      sesion.audiencia === 'contratista' && deps.empresasContratistas
        ? deps.empresasContratistas.findDeTrabajador(sesion.trabajadorId)
        : Promise.resolve(null),
    ]);
    if (!formato || !trabajador || !empresa) throw errores.actividadNoEncontrada();
    const perfil: PerfilFormato = {
      ...laboral,
      nombre: trabajador.nombre,
      cedula: trabajador.cedula,
      empresa: empresa.nombre,
      empresaContratista: empresaContratista && { nombre: empresaContratista.nombre, nit: empresaContratista.nit },
      cargo: trabajador.cargo,
      hoy: fechaBogota(ahora()),
    };
    /** Logo de la empresa; `null` (no tiene o no se pudo leer) deja el del formato original. Solo se lee al armar un PDF. */
    const logo = async () => (empresa.imagenes.logo ? marca.descargarImagen(empresa.imagenes.logo) : null);
    return { logo, formato, perfil, prellenado: calcularPrellenado(formato.esquema, perfil, otras), respuesta, programaId };
  }

  function aPublico(
    actividadId: string,
    formato: FormatoDefinicion,
    prellenado: Prellenado,
    respuesta: RespuestaFormato | null,
    firmante: string,
  ): FormatoTrabajador {
    return {
      actividadId,
      formato: {
        id: formato.id,
        codigo: formato.codigo,
        titulo: formato.titulo,
        proceso: formato.proceso,
        version: formato.version,
        fechaVersion: formato.fechaVersion,
        esquema: formato.esquema,
      },
      prellenado: { ...prellenado.valores },
      bloqueados: [...prellenado.bloqueados],
      respuesta: respuesta ? { enviadoAt: respuesta.enviadoAt, hash: respuesta.hashSha256, datos: { ...respuesta.datos } } : null,
      firmante: { nombre: firmante },
    };
  }

  return {
    deps,
    formatos,
    trabajadores,
    empresas,
    programa,
    notificador,
    notificaciones,
    claveHmac,
    ahora,
    aleatorios,
    contexto,
    aPublico,
  };
}

type ContextoFormatos = ReturnType<typeof contextoFormatos>;

async function obtener(
  ctx: ContextoFormatos,
  ...[sesion, actividadId]: Parameters<FormatosService['obtener']>
): ReturnType<FormatosService['obtener']> {
  const { contexto, aPublico } = ctx;
  const { formato, perfil, prellenado, respuesta } = await contexto(sesion, actividadId);
  return aPublico(actividadId, formato, prellenado, respuesta, perfil.nombre);
}

async function vistaPrevia(
  ctx: ContextoFormatos,
  ...[sesion, actividadId, payload]: Parameters<FormatosService['vistaPrevia']>
): ReturnType<FormatosService['vistaPrevia']> {
  const { contexto, ahora } = ctx;
  const { logo, formato, perfil, prellenado, respuesta } = await contexto(sesion, actividadId);
  if (respuesta) return err(errores.formatoEnviado());
  const datos = prepararDatos(formato.esquema, payload.datos, prellenado, perfil.hoy);
  if (!datos.ok) return datos;
  const firma = payload.firma && formato.esquema.firma ? resolverFirma(payload.firma, perfil.nombre) : ok(null);
  if (!firma.ok) return firma;
  const contenido = await generarPdfFormato({
    formato,
    datos: datos.valor,
    firmante: { nombre: perfil.nombre, cedula: perfil.cedula },
    empresa: perfil.empresa,
    logo: await logo(),
    firma: firma.valor,
    fechaFirma: ahora().toISOString(),
    envio: null,
  });
  return ok({ contenido, nombreArchivo: `vista-previa-${nombreArchivoFormato(formato.codigo, perfil.cedula)}` });
}

/** Datos validados y, si el esquema la pide, la firma (obligatoria); sin firma en el esquema, lo que llegue se ignora. */
function validarEnvio(
  esquema: EsquemaFormato,
  payload: EnviarFormatoPayload,
  prellenado: Prellenado,
  hoy: string,
  nombreRegistrado: string,
): Result<{ readonly datos: DatosFormato; readonly firma: FirmaResuelta | null }, ErrorValidacion> {
  const datos = prepararDatos(esquema, payload.datos, prellenado, hoy);
  if (!datos.ok) return datos;
  if (!esquema.firma) return ok({ datos: datos.valor, firma: null });
  const firma = payload.firma ? resolverFirma(payload.firma, nombreRegistrado) : err(errores.firmaInvalida());
  return firma.ok ? ok({ datos: datos.valor, firma: firma.valor }) : firma;
}

/** Lo que se guarda de la firma: ruta del PNG (solo el trazo), tipo y nombre (solo la escrita). */
function columnasFirma(firma: FirmaResuelta | null, base: string) {
  return {
    firmaPath: firma?.tipo === 'trazo' ? `${base}.png` : null,
    firmaTipo: firma?.tipo ?? 'trazo',
    firmaNombre: firma?.tipo === 'escrita' ? firma.nombre : null,
  } as const;
}

async function enviar(
  ctx: ContextoFormatos,
  ...[sesion, actividadId, payload, origen]: Parameters<FormatosService['enviar']>
): ReturnType<FormatosService['enviar']> {
  const { formatos, programa, notificador, notificaciones, claveHmac, ahora, aleatorios, contexto } = ctx;
  const { logo, formato, perfil, prellenado, respuesta, programaId } = await contexto(sesion, actividadId);
  // Inmutable: una vez enviado no se reemplaza (el trigger de la base también lo impide).
  if (respuesta) return err(errores.formatoEnviado());
  const validado = validarEnvio(formato.esquema, payload, prellenado, perfil.hoy, perfil.nombre);
  if (!validado.ok) return validado;
  const { datos, firma } = validado.valor;
  const enviadoAt = ahora().toISOString();

  const huella = await huellaEnvio({ codigo: formato.codigo, version: formato.version, cedula: perfil.cedula, enviadoAt, datos, firma });
  const pdf = await generarPdfFormato({
    formato,
    datos,
    firmante: { nombre: perfil.nombre, cedula: perfil.cedula },
    empresa: perfil.empresa,
    logo: await logo(),
    firma,
    fechaFirma: enviadoAt,
    envio: { enviadoAt, ipEnmascarada: enmascararIp(origen.ip), huella },
  });
  const hash = await sha256Bytes(pdf);

  // Paths únicos por envío (el bucket no sobrescribe): <empresa>/<trabajador>/<código>-<aleatorio>.
  const sufijo = Array.from(aleatorios(12), (b) => b.toString(16).padStart(2, '0')).join('');
  const base = `${sesion.empresaId}/${sesion.trabajadorId}/${formato.codigo}-${sufijo}`;
  if (firma?.tipo === 'trazo') await formatos.subirArchivo(`${base}.png`, firma.png, 'image/png');
  await formatos.subirArchivo(`${base}.pdf`, pdf, 'application/pdf');

  const creada = await formatos.crearRespuesta({
    trabajadorId: sesion.trabajadorId,
    formatoId: formato.id,
    programaId,
    datos,
    ...columnasFirma(firma, base),
    pdfPath: `${base}.pdf`,
    enviadoAt,
    ipHash: await hmacSha256Hex(claveHmac, `ip:${origen.ip}`),
    userAgent: origen.userAgent ? origen.userAgent.slice(0, 500) : null,
    hashSha256: hash,
  });
  // Dos envíos a la vez: gana el primero (unique); los archivos del segundo quedan huérfanos y sin uso.
  if (creada === 'duplicada') return err(errores.formatoEnviado());

  const laboral = perfilDiligenciado(formato.esquema, datos);
  if (Object.keys(laboral).length > 0) await formatos.completarPerfilLaboral(sesion.trabajadorId, laboral);

  const certificadoCodigo = await programa.sincronizar(sesion);
  if (firma) {
    await notificaciones.notificar('formato_firmado', {
      trabajadorId: sesion.trabajadorId,
      valores: { formato: formato.titulo },
      entidad: { tipo: 'formato_respuesta', id: creada.id },
    });
  }
  try {
    await notificador.formatoEnviado({
      empresaId: sesion.empresaId,
      codigo: formato.codigo,
      titulo: formato.titulo,
      trabajador: perfil.nombre,
      enviadoAt,
      hash,
    });
  } catch (error) {
    log.error('correo_aviso_fallido', { formato: formato.codigo, ...describirError(error) });
  }
  return ok({ enviadoAt, hash, certificadoCodigo });
}

async function pdf(
  ctx: ContextoFormatos,
  ...[sesion, actividadId]: Parameters<FormatosService['pdf']>
): ReturnType<FormatosService['pdf']> {
  const { formatos, trabajadores, programa } = ctx;
  const { formatoId } = await programa.formatoDisponible(sesion, actividadId);
  const [formato, respuesta, trabajador] = await Promise.all([
    formatos.findFormato(formatoId, sesion.empresaId),
    formatos.findRespuesta(sesion.trabajadorId, formatoId),
    trabajadores.findParaCertificado(sesion.trabajadorId),
  ]);
  if (!formato || !trabajador) throw errores.actividadNoEncontrada();
  if (!respuesta) throw errores.formatoNoEnviado();
  const contenido = await formatos.descargarArchivo(respuesta.pdfPath);
  if (!contenido) throw errores.formatoNoEnviado();
  return { contenido, nombreArchivo: nombreArchivoFormato(formato.codigo, trabajador.cedula) };
}

export function createFormatosService(deps: FormatosServiceDeps): FormatosService {
  const ctx = contextoFormatos(deps);
  return {
    obtener: (...args) => obtener(ctx, ...args),
    vistaPrevia: (...args) => vistaPrevia(ctx, ...args),
    enviar: (...args) => enviar(ctx, ...args),
    pdf: (...args) => pdf(ctx, ...args),
  };
}
