import {
  REGLAS_DOCUMENTOS,
  REQUISITOS_CONTRATISTA,
  VACUNAS_CONTRATISTA,
  type ReglaRequisito,
  type ArchivoRequisito,
  type EstadoRequisito,
  type EstadoVacuna,
  type RequisitoContratista,
  type RequisitoEstado,
  type SubidaQuery,
  type TipoArchivoDocumento,
  type VacunaContratista,
  type CertificadoIngreso,
  type EstadoContratista,
  type Semaforo,
} from '@volador/shared';
import { ErrorValidacion, errores } from './errores.ts';
import { err, ok, type Result } from './resultado.ts';
import { inicioVigencia, validarMetadatos } from './soportesContratista.ts';
import type { ArchivoContratista, MetadatosArchivo, RequisitoRegistro } from '../puertos/contratistas.ts';
import type { Certificado } from '../puertos/certificados.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Tipo real del archivo por sus primeros bytes (la extensión y el Content-Type no bastan). */
export function tipoPorFirma(bytes: Uint8Array): TipoArchivoDocumento | null {
  const empieza = (firma: readonly number[]) => firma.every((b, i) => bytes[i] === b);
  if (empieza([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'; // %PDF-
  if (empieza([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (empieza([0xff, 0xd8, 0xff])) return 'image/jpeg';
  return null;
}

export const EXTENSION: Readonly<Record<TipoArchivoDocumento, string>> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
};

export function esVacuna(requisito: RequisitoContratista): requisito is VacunaContratista {
  return requisito in VACUNAS_CONTRATISTA;
}

/** Regla por defecto (programas sin configuración: el esquema de 0013). */
export function reglaPorDefecto(requisito: RequisitoContratista): ReglaRequisito {
  return {
    requisito,
    dosis: esVacuna(requisito) ? VACUNAS_CONTRATISTA[requisito] : null,
    vigenciaDias: null,
    permiteNoPosee: true,
  };
}

/** Suma días a una fecha aaaa-mm-dd. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

export function esRequisito(valor: string): valor is RequisitoContratista {
  return (REQUISITOS_CONTRATISTA as readonly string[]).includes(valor);
}

/** Dosis con al menos un carné → completo, parcial o sin soporte. */
export function estadoVacuna(
  vacuna: VacunaContratista,
  archivos: readonly Pick<ArchivoContratista, 'requisito' | 'dosis'>[],
  requeridas: number = VACUNAS_CONTRATISTA[vacuna],
): EstadoVacuna {
  const conSoporte = new Set(archivos.filter((a) => a.requisito === vacuna && a.dosis !== null).map((a) => a.dosis));
  const cubiertas = Array.from({ length: requeridas }, (_, i) => i + 1).filter((d) => conSoporte.has(d)).length;
  if (cubiertas === requeridas) return 'completo';
  return cubiertas > 0 ? 'parcial' : 'sin_soporte';
}

/** Vista del contratista (y del panel) de un requisito: su estado y su historial de archivos. */
export function aRequisitoEstado(
  regla: ReglaRequisito,
  registro: RequisitoRegistro | undefined,
  archivos: readonly ArchivoContratista[],
): RequisitoEstado {
  const { requisito } = regla;
  const dosis = esVacuna(requisito) ? (regla.dosis ?? VACUNAS_CONTRATISTA[requisito]) : null;
  const propios = archivos.filter((a) => a.requisito === requisito);
  return {
    requisito,
    ...estadoDelRegistro(registro),
    archivos: propios.map(aArchivoPublico),
    permiteNoPosee: regla.permiteNoPosee,
    vigenciaDias: regla.vigenciaDias,
    dosisRequeridas: dosis,
    estadoVacuna: esVacuna(requisito) && dosis !== null ? estadoVacuna(requisito, propios, dosis) : null,
  };
}

/** Estado, vigencia, novedad y rechazo del registro (pendiente si aún no hay registro). */
function estadoDelRegistro(registro: RequisitoRegistro | undefined) {
  if (!registro)
    return { estado: 'pendiente', fechaVigencia: null, noPoseeMotivo: null, novedadAceptada: false, rechazoMotivo: null } as const;
  return {
    estado: registro.estado,
    fechaVigencia: registro.fechaVigencia,
    noPoseeMotivo: registro.noPoseeMotivo,
    novedadAceptada: registro.estado === 'no_posee' && registro.novedadAceptadaAt !== null,
    rechazoMotivo: registro.estado === 'rechazado' ? registro.rechazoMotivo : null,
  };
}

/** Sin el concepto médico: es dato de salud y se pide aparte (`conceptoMedico`, auditado). */
function aArchivoPublico(a: ArchivoContratista): ArchivoRequisito {
  const { metadatos: m } = a;
  return {
    id: a.id,
    dosis: a.dosis,
    fecha: a.fechaDosis,
    nombre: a.nombreOriginal,
    tipo: a.mime,
    bytes: a.bytes,
    subidoAt: a.createdAt,
    arl: m?.requisito === 'arl_afiliacion' ? { claseRiesgo: m.claseRiesgo, fechaExpedicion: m.fechaExpedicion } : null,
  };
}

/** Nombre del archivo para guardar en la base: sin rutas ni caracteres de control, máx. 200. */
export function limpiarNombre(nombre: string | null, tipo: TipoArchivoDocumento): string {
  const base = (nombre ?? '').split(/[\\/]/).pop() ?? '';
  const limpio = base
    .replaceAll(/\p{Cc}/gu, '')
    .trim()
    .slice(0, REGLAS_DOCUMENTOS.maxNombre);
  return limpio || `documento.${EXTENSION[tipo]}`;
}

interface DatosSubida {
  readonly dosis: number | null;
  readonly fechaDosis: string | null;
  readonly vigencia: string | null;
  readonly metadatos: MetadatosArchivo | null;
}

/** Lo que llega con el archivo: la query y los datos del soporte (cabecera `CABECERA_METADATOS`, `null` si no vino). */
export interface DatosEnviados {
  readonly query: SubidaQuery;
  readonly metadatos: unknown;
}

/**
 * Datos de la subida según el requisito: dosis y fecha (vacunas), vigencia (seguridad social), clase de riesgo y
 * expedición (ARL) o examen, concepto y autorización (aptitud médica).
 */
export function validarSubida(
  regla: ReglaRequisito,
  { query, metadatos }: DatosEnviados,
  momento: { readonly hoy: string; readonly iso: string },
): Result<DatosSubida, ErrorValidacion> {
  const { requisito } = regla;
  const { hoy } = momento;
  const leidos = validarMetadatos(requisito, metadatos, momento);
  if (!leidos.ok) return leidos;
  if (esVacuna(requisito)) return subidaDeVacuna(regla.dosis ?? VACUNAS_CONTRATISTA[requisito], query, hoy);
  if (query.dosis !== undefined || query.fecha) return err(errores.datosDocumentoInvalidos('Este documento no lleva dosis.'));
  if (requisito === 'seguridad_social') return subidaDeSeguridadSocial(query, hoy);
  if (query.vigencia) return err(errores.datosDocumentoInvalidos('Este documento no lleva fecha de vigencia.'));
  // Vigencia configurada en el programa: desde la expedición o el examen; en los demás documentos, desde el envío.
  const desde = leidos.valor ? inicioVigencia(leidos.valor) : hoy;
  const vigencia = regla.vigenciaDias !== null ? sumarDias(desde, regla.vigenciaDias) : null;
  if (vigencia !== null && vigencia < hoy) {
    return err(errores.datosDocumentoInvalidos(`Este documento ya venció (dura ${regla.vigenciaDias} días): sube uno vigente.`));
  }
  return ok({ dosis: null, fechaDosis: null, vigencia, metadatos: leidos.valor });
}

/** Vacuna: dosis entre 1 y las requeridas, fecha de aplicación real y no futura, sin vigencia. */
function subidaDeVacuna(requeridas: number, query: SubidaQuery, hoy: string): Result<DatosSubida, ErrorValidacion> {
  if (query.dosis === undefined || query.dosis > requeridas) {
    return err(errores.datosDocumentoInvalidos(`Indica la dosis (1 a ${requeridas}).`));
  }
  if (!query.fecha || !fechaReal(query.fecha) || query.fecha > hoy) {
    return err(errores.datosDocumentoInvalidos('Indica la fecha de aplicación de la dosis (no puede ser futura).'));
  }
  if (query.vigencia) return err(errores.datosDocumentoInvalidos('Las vacunas no llevan fecha de vigencia.'));
  return ok({ dosis: query.dosis, fechaDosis: query.fecha, vigencia: null, metadatos: null });
}

/** Seguridad social: vigencia real y no vencida. */
function subidaDeSeguridadSocial(query: SubidaQuery, hoy: string): Result<DatosSubida, ErrorValidacion> {
  if (!query.vigencia || !fechaReal(query.vigencia)) {
    return err(errores.datosDocumentoInvalidos('Indica hasta qué fecha está vigente tu seguridad social.'));
  }
  if (query.vigencia < hoy) return err(errores.datosDocumentoInvalidos('Tu seguridad social está vencida: sube un certificado vigente.'));
  return ok({ dosis: null, fechaDosis: null, vigencia: query.vigencia, metadatos: null });
}

function fechaReal(fecha: string): boolean {
  const d = new Date(`${fecha}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fecha;
}

/** Estado tras subir: un documento queda enviado; una vacuna, cuando tiene el carné de todas sus dosis. */
export function estadoTrasSubir(regla: ReglaRequisito, archivos: readonly ArchivoContratista[]): EstadoRequisito {
  const { requisito } = regla;
  if (!esVacuna(requisito)) return 'enviado';
  return estadoVacuna(requisito, archivos, regla.dosis ?? VACUNAS_CONTRATISTA[requisito]) === 'completo' ? 'enviado' : 'pendiente';
}

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Nombres para el CSV y para "qué falta" (el panel usa los mismos). */
export const NOMBRES_REQUISITO: Readonly<Record<RequisitoContratista, string>> = {
  cedula: 'Cédula',
  seguridad_social: 'Seguridad social',
  arl_afiliacion: 'Certificado de afiliación ARL',
  aptitud_medica: 'Concepto de aptitud médica laboral',
  entrega_epp: 'Entrega de EPP',
  induccion_empresa: 'Inducción de la empresa contratista',
  vacuna_tetano: 'Vacuna tétano',
  vacuna_hepatitis_b: 'Vacuna hepatitis B',
  vacuna_fiebre_amarilla: 'Vacuna fiebre amarilla',
};

/** Un requisito cuenta para el certificado si está aprobado (y vigente) o su novedad fue aceptada. */
export function requisitoCumple(r: RequisitoRegistro | undefined, hoy: string): boolean {
  if (!r) return false;
  if (r.estado === 'no_posee') return r.novedadAceptadaAt !== null;
  return r.estado === 'aprobado' && !(r.fechaVigencia !== null && r.fechaVigencia < hoy);
}

export function semaforoRequisito(r: RequisitoRegistro | undefined, hoy: string): Semaforo {
  if (!r) return 'pendiente';
  if (r.fechaVigencia !== null && r.fechaVigencia < hoy && r.estado !== 'no_posee') return 'alerta';
  switch (r.estado) {
    case 'aprobado':
      return 'ok';
    case 'enviado':
      return 'revision';
    case 'no_posee':
      return r.novedadAceptadaAt ? 'ok' : 'alerta';
    case 'rechazado':
      return 'alerta';
    case 'pendiente':
      return 'pendiente';
  }
}

/** Varias celdas en una (vacunas): lo que exige acción primero. */
export function combinarSemaforos(valores: readonly Semaforo[]): Semaforo {
  for (const s of ['alerta', 'pendiente', 'revision'] as const) if (valores.includes(s)) return s;
  return valores.length > 0 ? 'ok' : 'pendiente';
}

/** Documentos que el contratista debe subir o corregir: sin enviar, rechazados o vencidos. */
export function documentosPendientes(
  requisitos: readonly RequisitoContratista[],
  registros: ReadonlyMap<RequisitoContratista, RequisitoRegistro>,
  hoy: string,
): RequisitoContratista[] {
  return requisitos.filter((requisito) => {
    const r = registros.get(requisito);
    return r?.estado !== 'no_posee' && ['pendiente', 'alerta'].includes(semaforoRequisito(r, hoy));
  });
}

/** Espera al responsable SST: documento enviado o novedad sin aceptar. */
const esperaRevision = (r: RequisitoRegistro) => r.estado === 'enviado' || (r.estado === 'no_posee' && r.novedadAceptadaAt === null);

export function aCertificadoIngreso(c: Certificado | null, hoy: string): CertificadoIngreso | null {
  if (!c) return null;
  return {
    codigo: c.codigo,
    fecha: c.datos.fecha,
    venceEl: c.venceEl,
    revocado: c.revocado,
    vigente: !c.revocado && !(c.venceEl !== null && c.venceEl < hoy),
  };
}

export function estadoContratista(input: {
  readonly certificado: CertificadoIngreso | null;
  readonly induccion: boolean;
  /** Los formatos digitales del programa (TH-FOR-011, SST-FOR-057, SST-FOR-065, SST-FOR-106) enviados. */
  readonly formatosCompletos: boolean;
  readonly requisitos: readonly RequisitoContratista[];
  readonly registros: ReadonlyMap<RequisitoContratista, RequisitoRegistro>;
  readonly hoy: string;
}): EstadoContratista {
  const { certificado, induccion, formatosCompletos, requisitos, registros, hoy } = input;
  if (certificado) return certificado.vigente ? 'certificado' : 'vencido';
  if (induccion && formatosCompletos && requisitos.every((r) => requisitoCumple(registros.get(r), hoy))) return 'listo';
  return [...registros.values()].some(esperaRevision) ? 'en_revision' : 'pendiente';
}

/** Qué falta para el certificado de ingreso (vacío: se puede generar). */
export function faltantesCertificado(
  induccion: boolean,
  /** Códigos de los formatos digitales del programa que aún no ha enviado. */
  formatosPendientes: readonly string[],
  requisitos: readonly RequisitoContratista[],
  registros: ReadonlyMap<RequisitoContratista, RequisitoRegistro>,
  hoy: string,
): string[] {
  return [
    ...(induccion ? [] : ['Inducción de seguridad: evaluación sin aprobar']),
    ...formatosPendientes.map((codigo) => `Formato ${codigo} sin enviar`),
    ...requisitos.filter((r) => !requisitoCumple(registros.get(r), hoy)).map((r) => NOMBRES_REQUISITO[r]),
  ];
}
