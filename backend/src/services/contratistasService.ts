import {
  REGLAS_DOCUMENTOS,
  REQUISITOS_CONTRATISTA,
  VACUNAS_CONTRATISTA,
  reglasDeActividad,
  requisitoEditable,
  type ReglaRequisito,
  type ArchivoRequisito,
  type DocumentosContratista,
  type EstadoRequisito,
  type EstadoVacuna,
  type RequisitoContratista,
  type RequisitoEstado,
  type SesionTrabajador,
  type SubidaQuery,
  type TipoArchivoDocumento,
  type VacunaContratista,
} from '@volador/shared';
import { errores } from '../lib/errors.ts';
import type { ArchivoContratista, ContratistasRepository, RequisitoRegistro } from '../puertos/index.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import type { Persona, ProgramaService } from '../aplicacion/programa.ts';

// ── Lógica pura ──────────────────────────────────────────────────────────────────────────────────────────────

/** Tipo real del archivo por sus primeros bytes (la extensión y el Content-Type no bastan). */
export function tipoPorFirma(bytes: Uint8Array): TipoArchivoDocumento | null {
  const empieza = (firma: readonly number[]) => firma.every((b, i) => bytes[i] === b);
  if (empieza([0x25, 0x50, 0x44, 0x46, 0x2d])) return 'application/pdf'; // %PDF-
  if (empieza([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (empieza([0xff, 0xd8, 0xff])) return 'image/jpeg';
  return null;
}

const EXTENSION: Readonly<Record<TipoArchivoDocumento, string>> = {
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
  return cubiertas === requeridas ? 'completo' : cubiertas > 0 ? 'parcial' : 'sin_soporte';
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
    estado: registro?.estado ?? 'pendiente',
    fechaVigencia: registro?.fechaVigencia ?? null,
    noPoseeMotivo: registro?.noPoseeMotivo ?? null,
    novedadAceptada: registro?.estado === 'no_posee' && registro.novedadAceptadaAt !== null,
    rechazoMotivo: registro?.estado === 'rechazado' ? registro.rechazoMotivo : null,
    archivos: propios.map(aArchivoPublico),
    permiteNoPosee: regla.permiteNoPosee,
    vigenciaDias: regla.vigenciaDias,
    dosisRequeridas: dosis,
    estadoVacuna: esVacuna(requisito) && dosis !== null ? estadoVacuna(requisito, propios, dosis) : null,
  };
}

function aArchivoPublico(a: ArchivoContratista): ArchivoRequisito {
  return { id: a.id, dosis: a.dosis, fecha: a.fechaDosis, nombre: a.nombreOriginal, tipo: a.mime, bytes: a.bytes, subidoAt: a.createdAt };
}

/** Nombre del archivo para guardar en la base: sin rutas ni caracteres de control, máx. 200. */
export function limpiarNombre(nombre: string | null, tipo: TipoArchivoDocumento): string {
  const base = (nombre ?? '').split(/[\\/]/).pop() ?? '';
  const limpio = base.replace(/\p{Cc}/gu, '').trim().slice(0, REGLAS_DOCUMENTOS.maxNombre);
  return limpio || `documento.${EXTENSION[tipo]}`;
}

/** Datos de la subida según el requisito: dosis y fecha (vacunas), vigencia (seguridad social). */
export function validarSubida(
  regla: ReglaRequisito,
  query: SubidaQuery,
  hoy: string,
): { readonly dosis: number | null; readonly fechaDosis: string | null; readonly vigencia: string | null } {
  const { requisito } = regla;
  if (esVacuna(requisito)) {
    const requeridas = regla.dosis ?? VACUNAS_CONTRATISTA[requisito];
    if (query.dosis === undefined || query.dosis > requeridas) {
      throw errores.datosDocumentoInvalidos(`Indica la dosis (1 a ${requeridas}).`);
    }
    if (!query.fecha || !fechaReal(query.fecha) || query.fecha > hoy) {
      throw errores.datosDocumentoInvalidos('Indica la fecha de aplicación de la dosis (no puede ser futura).');
    }
    if (query.vigencia) throw errores.datosDocumentoInvalidos('Las vacunas no llevan fecha de vigencia.');
    return { dosis: query.dosis, fechaDosis: query.fecha, vigencia: null };
  }
  if (query.dosis !== undefined || query.fecha) throw errores.datosDocumentoInvalidos('Este documento no lleva dosis.');
  if (requisito === 'seguridad_social') {
    if (!query.vigencia || !fechaReal(query.vigencia)) {
      throw errores.datosDocumentoInvalidos('Indica hasta qué fecha está vigente tu seguridad social / ARL.');
    }
    if (query.vigencia < hoy) throw errores.datosDocumentoInvalidos('Tu seguridad social / ARL está vencida: sube un certificado vigente.');
    return { dosis: null, fechaDosis: null, vigencia: query.vigencia };
  }
  if (query.vigencia) throw errores.datosDocumentoInvalidos('Este documento no lleva fecha de vigencia.');
  // Vigencia configurada en el programa: vence tantos días después del envío.
  return { dosis: null, fechaDosis: null, vigencia: regla.vigenciaDias !== null ? sumarDias(hoy, regla.vigenciaDias) : null };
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

async function sha256Bytes(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new Uint8Array(bytes));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

// ── Servicio ─────────────────────────────────────────────────────────────────────────────────────────────────

export interface ArchivoSubido {
  readonly contenido: Uint8Array;
  /** `Content-Type` de la petición. */
  readonly tipoDeclarado: string;
  /** Nombre original (cabecera `X-Nombre-Archivo`), opcional. */
  readonly nombre: string | null;
  /**
   * Cabecera `Idempotency-Key` (UUID, 0022), opcional: el navegador la repite en cada reintento del mismo archivo.
   * Si ya hay un archivo del trabajador con esa clave, la subida no guarda otro y responde el estado actual.
   */
  readonly clave: string | null;
}

export interface ContratistasService {
  /** `GET /api/contratistas/documentos`: requisitos del programa con su estado y archivos. */
  documentos(sesion: SesionTrabajador): Promise<DocumentosContratista>;
  /** Sube el soporte de un requisito (tipo por firma de bytes, máx. 10 MB). */
  subir(sesion: SesionTrabajador, requisito: string, archivo: ArchivoSubido, query: SubidaQuery): Promise<DocumentosContratista>;
  /** "No poseo este documento": novedad visible para el responsable SST. */
  noPosee(sesion: SesionTrabajador, requisito: string, motivo: string | undefined): Promise<DocumentosContratista>;
  /** Un archivo propio (para verlo de nuevo). 404 si no es suyo. */
  archivo(sesion: SesionTrabajador, archivoId: string): Promise<{ readonly contenido: Uint8Array; readonly tipo: TipoArchivoDocumento; readonly nombre: string }>;
}

export interface ContratistasServiceDeps {
  readonly contratistas: ContratistasRepository;
  readonly programa: Pick<ProgramaService, 'consultar' | 'sincronizar'>;
  readonly ahora: () => Date;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

export function createContratistasService(deps: ContratistasServiceDeps): ContratistasService {
  const { contratistas, programa, ahora } = deps;
  const aleatorios = deps.bytesAleatorios ?? ((n: number) => crypto.getRandomValues(new Uint8Array(n)));

  /** Requisitos que pide el programa de la persona, en el orden de sus actividades. */
  /** Requisitos (y sus reglas) que pide la versión del programa de la persona, en el orden de sus actividades. */
  async function requisitosDelPrograma(persona: Persona): Promise<ReglaRequisito[]> {
    const calculo = await programa.consultar(persona);
    if (!calculo) throw errores.programaNoEncontrado();
    return calculo.actividades.flatMap((a) => (a.tipo === 'documento' ? reglasDeActividad(a.config) : []));
  }

  async function requisitoDelPrograma(sesion: SesionTrabajador, valor: string): Promise<ReglaRequisito> {
    const regla = esRequisito(valor) ? (await requisitosDelPrograma(sesion)).find((r) => r.requisito === valor) : undefined;
    if (!regla) throw errores.requisitoNoEncontrado();
    return regla;
  }

  async function vista(trabajadorId: string, requisitos: readonly ReglaRequisito[]): Promise<DocumentosContratista> {
    const [registros, archivos] = await Promise.all([contratistas.listRequisitos(trabajadorId), contratistas.listArchivos(trabajadorId)]);
    const porRequisito = new Map(registros.map((r) => [r.requisito, r]));
    return { requisitos: requisitos.map((r) => aRequisitoEstado(r, porRequisito.get(r.requisito), archivos)) };
  }

  async function registroDe(trabajadorId: string, requisito: RequisitoContratista) {
    return (await contratistas.listRequisitos(trabajadorId)).find((r) => r.requisito === requisito);
  }

  return {
    async documentos(sesion) {
      return vista(sesion.trabajadorId, await requisitosDelPrograma(sesion));
    },

    async subir(sesion, valor, archivo, query) {
      const regla = await requisitoDelPrograma(sesion, valor);
      const { requisito } = regla;
      const { contenido, clave } = archivo;
      // Reintento de una subida que ya se guardó (la respuesta se perdió por la señal): mismo estado, sin duplicar.
      if (clave !== null) {
        const previo = (await contratistas.listArchivos(sesion.trabajadorId)).find((a) => a.claveIdempotencia === clave);
        if (previo) {
          if (previo.requisito !== requisito || previo.dosis !== (query.dosis ?? null)) throw errores.claveIdempotenciaReutilizada();
          return vista(sesion.trabajadorId, await requisitosDelPrograma(sesion));
        }
      }
      if (contenido.byteLength === 0) throw errores.archivoVacio();
      if (contenido.byteLength > REGLAS_DOCUMENTOS.maxBytes) throw errores.archivoDemasiadoGrande();
      const declarado = archivo.tipoDeclarado.split(';')[0]?.trim().toLowerCase() ?? '';
      const real = tipoPorFirma(contenido);
      // El tipo declarado debe ser uno permitido y coincidir con el contenido real.
      if (!real || real !== declarado) throw errores.tipoArchivoNoPermitido();

      const registro = await registroDe(sesion.trabajadorId, requisito);
      const momento = ahora();
      // Aprobado y vigente no se toca; aprobado pero vencido (seguridad social) se renueva con un soporte nuevo.
      if (registro && !requisitoEditable(registro.estado, registro.fechaVigencia, fechaBogota(momento))) throw errores.requisitoAprobado();
      const datos = validarSubida(regla, query, fechaBogota(momento));

      const sufijo = datos.dosis !== null ? `-d${datos.dosis}` : '';
      const path = `${sesion.empresaId}/${sesion.trabajadorId}/${requisito}${sufijo}-${hex(aleatorios(16))}.${EXTENSION[real]}`;
      await contratistas.subirArchivo(path, contenido, real);
      const creado = await contratistas.crearArchivo({
        trabajadorId: sesion.trabajadorId,
        requisito,
        dosis: datos.dosis,
        fechaDosis: datos.fechaDosis,
        path,
        mime: real,
        bytes: contenido.byteLength,
        sha256: await sha256Bytes(contenido),
        nombreOriginal: limpiarNombre(archivo.nombre, real),
        claveIdempotencia: clave,
      });
      if (creado === 'clave_duplicada') {
        // Dos envíos simultáneos con la misma clave: el otro ya registró el archivo y actualizó el requisito.
        await contratistas.descartarArchivo(path);
        return vista(sesion.trabajadorId, await requisitosDelPrograma(sesion));
      }

      const archivos = await contratistas.listArchivos(sesion.trabajadorId);
      const estado = estadoTrasSubir(regla, archivos);
      const iso = momento.toISOString();
      // Subir resuelve un rechazo o una novedad anterior: vuelve a revisión.
      await contratistas.guardarRequisito(
        sesion.trabajadorId,
        requisito,
        {
          estado,
          ...(datos.vigencia !== null ? { fechaVigencia: datos.vigencia } : {}),
          enviadoAt: estado === 'enviado' ? iso : null,
          noPoseeMotivo: null,
          novedadAt: null,
          novedadAceptadaAt: null,
          novedadAceptadaPor: null,
          rechazoMotivo: null,
          revisadoAt: null,
          revisadoPor: null,
        },
        iso,
      );
      await programa.sincronizar(sesion);
      return vista(sesion.trabajadorId, await requisitosDelPrograma(sesion));
    },

    async noPosee(sesion, valor, motivo) {
      const regla = await requisitoDelPrograma(sesion, valor);
      if (!regla.permiteNoPosee) throw errores.noPoseeNoPermitido();
      const { requisito } = regla;
      const registro = await registroDe(sesion.trabajadorId, requisito);
      if (registro && !requisitoEditable(registro.estado, registro.fechaVigencia, fechaBogota(ahora()))) throw errores.requisitoAprobado();
      const iso = ahora().toISOString();
      await contratistas.guardarRequisito(
        sesion.trabajadorId,
        requisito,
        {
          estado: 'no_posee',
          noPoseeMotivo: motivo?.trim() ? motivo.trim() : null,
          novedadAt: iso,
          novedadAceptadaAt: null,
          novedadAceptadaPor: null,
          rechazoMotivo: null,
          revisadoAt: null,
          revisadoPor: null,
        },
        iso,
      );
      await programa.sincronizar(sesion);
      return vista(sesion.trabajadorId, await requisitosDelPrograma(sesion));
    },

    async archivo(sesion, archivoId) {
      const archivo = await contratistas.findArchivo(archivoId);
      // De otra persona responde igual que uno inexistente.
      if (!archivo || archivo.trabajadorId !== sesion.trabajadorId) throw errores.archivoNoEncontrado();
      const contenido = await contratistas.descargarArchivo(archivo.path);
      if (!contenido) throw errores.archivoNoEncontrado();
      return { contenido, tipo: archivo.mime, nombre: archivo.nombreOriginal };
    },
  };
}
