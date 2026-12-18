import { CERTIFICADO_INDUCCION, CODIGO_CERTIFICADO_REGEX, type CertificadoPublico, type SesionTrabajador } from '@volador/shared';
import { errores } from '../dominio/errores.ts';
import type {
  ArchivosRepository,
  Certificado,
  CertificadosRepository,
  DatosCertificado,
  EmpresaCertificado,
  TrabajadorCertificado,
} from '../puertos/certificados.ts';
import type { EmpresasRepository, TrabajadoresRepository } from '../puertos/acceso.ts';
import type { MarcaRepository } from '../puertos/marca.ts';
import { generarPdfCertificado } from './certificadoPdf.ts';
import { cargarMarca, sinCargar, type MarcaCargada } from './marca.ts';
import {
  INTENSIDAD_HORAS_INDUCCION,
  fechaBogota,
  generarCodigoCertificado,
  enmascararCedula,
  venceTras,
  rutaPdf,
  urlVerificacion,
} from '../dominio/certificados.ts';
import { bytesSeguros, sha256Hex } from '../lib/crypto.ts';
import { describirError, log } from '../lib/log.ts';
import { notificadorNulo, type Notificador } from './notificaciones.ts';

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface CertificadoServiceDeps {
  readonly empresas: EmpresasRepository;
  readonly trabajadores: TrabajadoresRepository;
  readonly certificados: CertificadosRepository;
  readonly archivos: ArchivosRepository;
  readonly ahora: () => Date;
  /** URL pública del portal (QR de verificación). */
  readonly publicSiteUrl: string;
  /** Logo y firmas (bucket privado `empresa-marca`). */
  readonly marca: Pick<MarcaRepository, 'descargarImagen'>;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
  /** Aviso `certificado_emitido` a los admins (nunca lanza). */
  readonly notificador?: Notificador;
}

export interface EmisionCertificado {
  readonly trabajadorId: string;
  /** Programa completado (el certificado es uno por trabajador y programa). */
  readonly programa: {
    readonly id: string;
    readonly nombre: string;
    readonly proyecto: string | null;
    /** Versión del programa con la que se completó (queda en el snapshot). */
    readonly version?: number;
  };
  /** Versión de la evaluación con la que aprobó (queda en el snapshot). */
  readonly evaluacionVersion?: number | null;
  /** Curso de la evaluación del programa (de él sale el puntaje). */
  readonly cursoId: string;
  readonly intento: { readonly id: string; readonly puntaje: number; readonly total: number };
  /** El programa incluye la identificación de peligros (cambia el texto del certificado). */
  readonly requierePeligros: boolean;
  /** Certificado de ingreso de contratistas (lo genera el responsable SST): vigencia y empresa contratista. */
  /** Certificado del programa de inducción de trabajadores y contratistas (0040): consecutivo IND- e intensidad de su versión. */
  readonly induccion?: { readonly intensidadHoras: number };
  readonly ingreso?: {
    readonly vigenciaMeses: number;
    readonly empresaContratista: { readonly nombre: string; readonly nit: string } | null;
  };
}

/** Nombre que lleva el certificado: "Inducción SG-SST · Proyecto Cobrasco". */
export function tituloPrograma(programa: EmisionCertificado['programa']): string {
  return programa.proyecto ? `${programa.nombre} · ${programa.proyecto}` : programa.nombre;
}

export interface PdfCertificado {
  readonly contenido: Uint8Array;
  readonly nombreArchivo: string;
}

/** PDF generado; `ruta: null` si no se guardó porque no se pudo leer alguna imagen. */
type PdfPublicado = { readonly contenido: Uint8Array; readonly ruta: string | null } & Pick<MarcaCargada, 'noDisponibles'>;

export interface CertificadoService {
  /** Idempotente: si ya existe uno para el trabajador y el programa, lo devuelve. */
  emitir(input: EmisionCertificado): Promise<Certificado>;
  /** PDF del certificado, solo para su dueño (lo regenera desde el snapshot si aún no está en Storage). */
  pdfDelDueno(sesion: SesionTrabajador, codigo: string): Promise<PdfCertificado>;
  /** Verificación pública (sin sesión). */
  verificar(codigo: string): Promise<CertificadoPublico>;
  /** Certificado de un trabajador de la empresa (panel admin); 404 si no existe o es de otra empresa. */
  deEmpresa(empresaId: string, codigo: string): Promise<Certificado>;
  /** PDF para el admin de la empresa (también si está revocado: es parte del historial). */
  pdfDeEmpresa(empresaId: string, codigo: string): Promise<PdfCertificado>;
  /** Revoca (irreversible). 409 si ya estaba revocado. */
  revocar(empresaId: string, codigo: string, motivo: string): Promise<Certificado>;
}

const MAX_REINTENTOS_CODIGO = 5;

/** Entrada del snapshot: la persona y la empresa leídas al emitir, más los datos de la emisión. */
type SnapshotEntrada = Omit<EmisionCertificado, 'trabajadorId' | 'cursoId'> & {
  readonly trabajador: TrabajadorCertificado;
  readonly empresa: EmpresaCertificado;
};

/** Snapshot inmutable del certificado (`certificados.datos`): copia de la empresa, la persona y el programa al emitir. */
function snapshotCertificado(
  { trabajador, empresa, programa, intento, requierePeligros, ingreso, induccion, evaluacionVersion }: SnapshotEntrada,
  fecha: string,
  venceEl: string,
): DatosCertificado {
  const base: DatosCertificado = {
    empresa: empresa.nombre,
    nit: empresa.nit,
    nombre: trabajador.nombre,
    cedula: trabajador.cedula,
    cargo: trabajador.cargo,
    tipo: trabajador.tipo,
    curso: tituloPrograma(programa),
    puntaje: intento.puntaje,
    total: intento.total,
    fecha,
    responsable_sst: empresa.responsableSst,
    representante_legal: empresa.representanteLegal,
    responsable_sst_cargo: empresa.responsableSstCargo,
    representante_legal_cargo: empresa.representanteLegalCargo,
    imagenes: empresa.imagenes,
    requiere_peligros: requierePeligros,
    vence_el: venceEl,
    ...(programa.version !== undefined ? { programa_version: programa.version } : {}),
    ...(evaluacionVersion !== undefined ? { evaluacion_version: evaluacionVersion } : {}),
  };
  if (ingreso) {
    return {
      ...base,
      clase: 'ingreso_contratista',
      empresa_contratista: ingreso.empresaContratista?.nombre ?? null,
      nit_contratista: ingreso.empresaContratista?.nit ?? null,
    };
  }
  if (induccion) {
    return {
      ...base,
      clase: CERTIFICADO_INDUCCION.clase,
      intensidad_horas: induccion.intensidadHoras,
      empresa_origen: trabajador.empresaOrigen ?? null,
    };
  }
  return { ...base, intensidad_horas: INTENSIDAD_HORAS_INDUCCION };
}

/** Snapshot con su huella (certificado de inducción): cubre todo el snapshot, que nunca se re-renderiza con otros datos. */
async function conHuella(datos: DatosCertificado): Promise<DatosCertificado> {
  return { ...datos, hash_sha256: await sha256Hex(JSON.stringify(datos)) };
}

/** Dependencias y ayudantes compartidos por los casos de uso de CertificadoService. */
function contextoCertificado(deps: CertificadoServiceDeps) {
  const { empresas, trabajadores, certificados, archivos, ahora, publicSiteUrl, marca } = deps;
  const bytesAleatorios = deps.bytesAleatorios ?? bytesSeguros;
  const notificador = deps.notificador ?? notificadorNulo;

  async function empresaDeTrabajador(trabajadorId: string): Promise<EmpresaCertificado> {
    const trabajador = await trabajadores.findParaCertificado(trabajadorId);
    const empresa = trabajador && (await empresas.findParaCertificado(trabajador.empresaId));
    if (!empresa) throw errores.baseDeDatos();
    return empresa;
  }

  /**
   * Genera el PDF desde el snapshot, con las imágenes que tenía la empresa al emitirlo, y lo guarda en Storage. Si
   * alguna no se pudo leer, el PDF no se guarda: así la próxima descarga lo arma completo.
   */
  async function publicarPdf(certificado: Certificado, empresaId: string): Promise<PdfPublicado> {
    const { imagenes, noDisponibles } = await cargarMarca(marca, certificado.datos.imagenes);
    const contenido = await generarPdfCertificado({
      codigo: certificado.codigo,
      datos: certificado.datos,
      urlVerificacion: urlVerificacion(publicSiteUrl, certificado.codigo),
      imagenes,
    });
    if (noDisponibles.length > 0) {
      log.error('certificado_imagen_no_disponible', { certificadoId: certificado.id, imagenes: noDisponibles.join(',') });
      return { contenido, ruta: null, noDisponibles };
    }
    const ruta = rutaPdf(empresaId, certificado.codigo);
    await archivos.subirPdf(ruta, contenido);
    if (certificado.pdfPath !== ruta) await certificados.setPdfPath(certificado.id, ruta);
    return { contenido, ruta, noDisponibles };
  }

  async function buscarPorCodigo(codigo: string): Promise<Certificado> {
    if (!CODIGO_CERTIFICADO_REGEX.test(codigo)) throw errores.certificadoNoEncontrado();
    const certificado = await certificados.findByCodigo(codigo);
    if (!certificado) throw errores.certificadoNoEncontrado();
    return certificado;
  }

  async function deEmpresa(empresaId: string, codigo: string): Promise<Certificado> {
    const certificado = await buscarPorCodigo(codigo);
    const trabajador = await trabajadores.findParaCertificado(certificado.trabajadorId);
    // Mismo 404 que un código inexistente: no revela certificados de otras empresas.
    if (trabajador?.empresaId !== empresaId) throw errores.certificadoNoEncontrado();
    return certificado;
  }

  async function pdfDe(certificado: Certificado): Promise<PdfCertificado> {
    const guardado = certificado.pdfPath ? await archivos.descargarPdf(certificado.pdfPath) : null;
    const contenido = guardado ?? (await publicarPdf(certificado, (await empresaDeTrabajador(certificado.trabajadorId)).id)).contenido;
    return { contenido, nombreArchivo: `certificado-${certificado.datos.cedula}.pdf` };
  }

  return {
    deps,
    empresas,
    trabajadores,
    certificados,
    archivos,
    ahora,
    publicSiteUrl,
    marca,
    bytesAleatorios,
    notificador,
    empresaDeTrabajador,
    publicarPdf,
    buscarPorCodigo,
    deEmpresa,
    pdfDe,
  };
}

type ContextoCertificado = ReturnType<typeof contextoCertificado>;

/** PDF del certificado recién emitido y, si salió sin el logo o alguna firma, el aviso a los responsables SST. */
async function publicarEmitido(ctx: ContextoCertificado, certificado: Certificado, empresaId: string): Promise<Certificado> {
  let publicado: Pick<PdfPublicado, 'ruta' | 'noDisponibles'> = { ruta: null, noDisponibles: [] };
  try {
    publicado = await ctx.publicarPdf(certificado, empresaId);
  } catch (error) {
    // El certificado ya está emitido (es la evidencia); el PDF se regenera al descargarlo.
    // Sin el código en el log: identifica el certificado por su id interno.
    log.error('certificado_pdf_no_publicado', { certificadoId: certificado.id, ...describirError(error) });
  }
  await ctx.notificador.avisarSinImagen({
    trabajadorId: certificado.trabajadorId,
    certificadoId: certificado.id,
    sinCargar: sinCargar(certificado.datos.imagenes),
    noDisponibles: publicado.noDisponibles,
  });
  return { ...certificado, pdfPath: publicado.ruta };
}

/** Snapshot, vencimiento y (en la inducción) huella y prefijo del consecutivo. Todo queda fijo al emitir. */
async function prepararEmision(entrada: EmisionCertificado, trabajador: TrabajadorCertificado, empresa: EmpresaCertificado, momento: Date) {
  const fecha = fechaBogota(momento);
  // Un cambio posterior de la vigencia solo aplica a los certificados nuevos.
  const venceEl = venceTras(fecha, entrada.ingreso?.vigenciaMeses ?? empresa.vigenciaMeses);
  const snapshot = snapshotCertificado({ ...entrada, trabajador, empresa }, fecha, venceEl);
  if (!entrada.induccion) return { datos: snapshot, venceEl, consecutivo: null };
  return { datos: await conHuella(snapshot), venceEl, consecutivo: { prefijoConsecutivo: CERTIFICADO_INDUCCION.prefijo } };
}

async function emitir(
  ctx: ContextoCertificado,
  ...[entrada]: Parameters<CertificadoService['emitir']>
): ReturnType<CertificadoService['emitir']> {
  const { empresas, trabajadores, certificados, ahora, bytesAleatorios, notificador } = ctx;
  const { trabajadorId, programa, cursoId, intento } = entrada;
  const existente = await certificados.findByTrabajadorPrograma(trabajadorId, programa.id);
  if (existente) return existente;

  const trabajador = await trabajadores.findParaCertificado(trabajadorId);
  const empresa = trabajador && (await empresas.findParaCertificado(trabajador.empresaId));
  if (!trabajador || !empresa) throw errores.baseDeDatos();

  const momento = ahora();
  const { datos, venceEl, consecutivo } = await prepararEmision(entrada, trabajador, empresa, momento);

  for (let i = 0; i < MAX_REINTENTOS_CODIGO; i++) {
    const resultado = await certificados.crear({
      ...(consecutivo ?? { codigo: generarCodigoCertificado(momento, bytesAleatorios) }),
      trabajadorId,
      cursoId,
      programaId: programa.id,
      intentoId: intento.id,
      emitidoAt: momento.toISOString(),
      venceEl,
      datos,
    });
    if (resultado.kind === 'codigo_repetido') continue;
    if (resultado.kind === 'ya_existe') {
      // Otra petición lo emitió a la vez: se devuelve ese (unique trabajador + programa).
      const ganador = await certificados.findByTrabajadorPrograma(trabajadorId, programa.id);
      if (!ganador) throw errores.baseDeDatos();
      return ganador;
    }
    // Solo la emisión nueva avisa (la idempotente devuelve el que ya existía sin repetir el aviso).
    // La inducción general avisa con su propio evento (con el código IND- y un enlace a su sección de la ficha); no
    // repite el aviso genérico de «certificado emitido».
    const entidad = { tipo: 'certificado', id: resultado.certificado.id } as const;
    if (entrada.induccion) {
      await notificador.notificar('induccion_completada', {
        trabajadorId,
        valores: { codigo: resultado.certificado.codigo },
        entidad,
        ancla: '#induccion-titulo',
      });
    } else {
      await notificador.notificar('certificado_emitido', { trabajadorId, valores: { programa: tituloPrograma(programa) }, entidad });
    }
    return publicarEmitido(ctx, resultado.certificado, empresa.id);
  }
  log.error('certificado_sin_codigo_libre');
  throw errores.baseDeDatos();
}

async function pdfDelDueno(
  ctx: ContextoCertificado,
  ...[sesion, codigo]: Parameters<CertificadoService['pdfDelDueno']>
): ReturnType<CertificadoService['pdfDelDueno']> {
  const { buscarPorCodigo, pdfDe } = ctx;
  const certificado = await buscarPorCodigo(codigo);
  if (certificado.trabajadorId !== sesion.trabajadorId) throw errores.certificadoAjeno();
  if (certificado.revocado) throw errores.certificadoRevocado();
  return pdfDe(certificado);
}

async function verificar(
  ctx: ContextoCertificado,
  ...[codigo]: Parameters<CertificadoService['verificar']>
): ReturnType<CertificadoService['verificar']> {
  const { ahora, buscarPorCodigo } = ctx;
  const { datos, revocado, revocadoAt, venceEl } = await buscarPorCodigo(codigo);
  const vencido = venceEl !== null && venceEl < fechaBogota(ahora());
  return {
    codigo,
    valido: !revocado && !vencido,
    nombre: datos.nombre,
    cedulaEnmascarada: enmascararCedula(datos.cedula),
    curso: datos.curso,
    empresa: datos.empresa,
    fecha: datos.fecha,
    revocadoFecha: revocado && revocadoAt ? fechaBogota(new Date(revocadoAt)) : null,
    venceEl,
    empresaContratista: datos.empresa_contratista ?? null,
  };
}

async function pdfDeEmpresa(
  ctx: ContextoCertificado,
  ...[empresaId, codigo]: Parameters<CertificadoService['pdfDeEmpresa']>
): ReturnType<CertificadoService['pdfDeEmpresa']> {
  const { deEmpresa, pdfDe } = ctx;
  return pdfDe(await deEmpresa(empresaId, codigo));
}

async function revocar(
  ctx: ContextoCertificado,
  ...[empresaId, codigo, motivo]: Parameters<CertificadoService['revocar']>
): ReturnType<CertificadoService['revocar']> {
  const { certificados, ahora, deEmpresa } = ctx;
  const certificado = await deEmpresa(empresaId, codigo);
  if (certificado.revocado) throw errores.certificadoYaRevocado();
  const revocadoAt = ahora().toISOString();
  if (!(await certificados.revocar(certificado.id, revocadoAt, motivo))) throw errores.certificadoYaRevocado();
  return { ...certificado, revocado: true, revocadoAt, revocadoMotivo: motivo };
}

export function createCertificadoService(deps: CertificadoServiceDeps): CertificadoService {
  const ctx = contextoCertificado(deps);
  return {
    emitir: (...args) => emitir(ctx, ...args),
    pdfDelDueno: (...args) => pdfDelDueno(ctx, ...args),
    verificar: (...args) => verificar(ctx, ...args),
    deEmpresa: ctx.deEmpresa,
    pdfDeEmpresa: (...args) => pdfDeEmpresa(ctx, ...args),
    revocar: (...args) => revocar(ctx, ...args),
  };
}
