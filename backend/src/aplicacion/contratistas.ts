import {
  REGLAS_DOCUMENTOS,
  requisitoEditable,
  type ReglaRequisito,
  type DocumentosContratista,
  type SesionTrabajador,
  type SubidaQuery,
  type TipoArchivoDocumento,
} from '@volador/shared';
import { errores, type ErrorConflicto } from '../dominio/errores.ts';
import { err, ok, type Result } from '../dominio/resultado.ts';
import type { ArchivoContratista, CambioRequisito, ContratistasRepository } from '../puertos/contratistas.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import { carpetaSoporte, tieneRestriccion } from '../dominio/soportesContratista.ts';
import { reglasDeDocumentos } from '../dominio/programa.ts';
import { cambiosDeVacuna, sinAdvertencias } from '../dominio/vacunas.ts';
import type { VacunasRepository } from '../puertos/vacunas.ts';
import { notificadorNulo, type Notificador } from './notificaciones.ts';
import type { Persona, ProgramaService } from './programa.ts';
import { requisitosCalculados } from './vacunas.ts';
import { tipoPorFirma, EXTENSION, esRequisito, aRequisitoEstado, limpiarNombre, validarSubida } from '../dominio/contratistas.ts';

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
  /** Datos del soporte (cabecera `CABECERA_METADATOS`, JSON sin validar); `null` si no vino. */
  readonly metadatos?: unknown;
}

export interface ContratistasService {
  /** `GET /api/contratistas/documentos`: requisitos del programa con su estado y archivos. */
  documentos(sesion: SesionTrabajador): Promise<DocumentosContratista>;
  /** Sube el soporte de un requisito (tipo por firma de bytes, máx. 10 MB). */
  /**
   * Errores esperados (no se lanzan): archivo vacío, grande o de otro tipo, dosis o fechas inválidas, requisito ya
   * aprobado y clave de idempotencia usada en otro requisito.
   */
  subir(sesion: SesionTrabajador, requisito: string, archivo: ArchivoSubido, query: SubidaQuery): Promise<Result<DocumentosContratista>>;
  /** "No poseo este documento": novedad visible para el responsable SST. */
  noPosee(sesion: SesionTrabajador, requisito: string, motivo: string | undefined): Promise<DocumentosContratista>;
  /** Un archivo propio (para verlo de nuevo). 404 si no es suyo. */
  archivo(
    sesion: SesionTrabajador,
    archivoId: string,
  ): Promise<{ readonly contenido: Uint8Array; readonly tipo: TipoArchivoDocumento; readonly nombre: string }>;
}

export interface ContratistasServiceDeps {
  readonly contratistas: ContratistasRepository;
  readonly vacunas: Pick<VacunasRepository, 'config' | 'listDosis'>;
  readonly programa: Pick<ProgramaService, 'consultar' | 'sincronizar'>;
  readonly notificador?: Pick<Notificador, 'avisarRestriccionMedica'>;
  readonly ahora: () => Date;
  readonly bytesAleatorios?: (n: number) => Uint8Array;
}

/** Dependencias y ayudantes compartidos por los casos de uso de ContratistasService. */
function contextoContratistas(deps: ContratistasServiceDeps) {
  const { contratistas, programa, ahora } = deps;
  const notificador = deps.notificador ?? notificadorNulo;
  const aleatorios = deps.bytesAleatorios ?? ((n: number) => crypto.getRandomValues(new Uint8Array(n)));

  /** Requisitos (y sus reglas) que pide la versión del programa de la persona, en el orden de sus actividades. */
  async function requisitosDelPrograma(persona: Persona): Promise<readonly ReglaRequisito[]> {
    const calculo = await programa.consultar(persona);
    if (!calculo) throw errores.programaNoEncontrado();
    return reglasDeDocumentos(calculo.actividades);
  }

  async function requisitoDelPrograma(sesion: SesionTrabajador, valor: string): Promise<ReglaRequisito> {
    const regla = esRequisito(valor) ? (await requisitosDelPrograma(sesion)).find((r) => r.requisito === valor) : undefined;
    if (!regla) throw errores.requisitoNoEncontrado();
    return regla;
  }

  async function vista(sesion: SesionTrabajador, reglas: readonly ReglaRequisito[]): Promise<DocumentosContratista> {
    const [registros, archivos] = await Promise.all([
      contratistas.listRequisitos(sesion.trabajadorId),
      contratistas.listArchivos(sesion.trabajadorId),
    ]);
    const calculados = await requisitosCalculados(deps, sesion, reglas, registros);
    const porRequisito = new Map(calculados.registros.map((r) => [r.requisito, r]));
    return {
      requisitos: reglas.map((r) => {
        const vacuna = calculados.vacunas.get(r.requisito);
        return aRequisitoEstado(r, porRequisito.get(r.requisito), archivos, vacuna ? sinAdvertencias(vacuna) : null);
      }),
    };
  }

  /** Registro del requisito (en una vacuna, con su estado calculado) y sus dosis. */
  async function actualDe(sesion: SesionTrabajador, regla: ReglaRequisito) {
    const calculados = await requisitosCalculados(deps, sesion, [regla], await contratistas.listRequisitos(sesion.trabajadorId));
    return {
      registro: calculados.registros.find((r) => r.requisito === regla.requisito),
      vacuna: calculados.vacunas.get(regla.requisito) ?? null,
    };
  }

  return { deps, contratistas, programa, notificador, ahora, aleatorios, requisitosDelPrograma, requisitoDelPrograma, vista, actualDe };
}

type ContextoContratistas = ReturnType<typeof contextoContratistas>;

async function documentos(
  ctx: ContextoContratistas,
  ...[sesion]: Parameters<ContratistasService['documentos']>
): ReturnType<ContratistasService['documentos']> {
  const { requisitosDelPrograma, vista } = ctx;
  return vista(sesion, await requisitosDelPrograma(sesion));
}

/** El archivo que esa clave ya guardó para el mismo requisito y dosis (`null` si es nueva); otro uso de la clave → 409. */
async function yaSubido(
  contratistas: ContratistasServiceDeps['contratistas'],
  trabajadorId: string,
  clave: string | null,
  requisito: string,
  dosis: number | null,
): Promise<Result<ArchivoContratista | null, ErrorConflicto>> {
  if (clave === null) return ok(null);
  const previo = (await contratistas.listArchivos(trabajadorId)).find((a) => a.claveIdempotencia === clave);
  if (!previo) return ok(null);
  if (previo.requisito !== requisito || previo.dosis !== dosis) return err(errores.claveIdempotenciaReutilizada());
  return ok(previo);
}

/** Tipo real del archivo (por su firma), que debe ser uno permitido y coincidir con el declarado. */
function tipoValidado(archivo: Parameters<ContratistasService['subir']>[2]): Result<keyof typeof EXTENSION> {
  const { contenido } = archivo;
  if (contenido.byteLength === 0) return err(errores.archivoVacio());
  if (contenido.byteLength > REGLAS_DOCUMENTOS.maxBytes) return err(errores.archivoDemasiadoGrande());
  const declarado = archivo.tipoDeclarado.split(';')[0]?.trim().toLowerCase() ?? '';
  const real = tipoPorFirma(contenido);
  return real && real === declarado ? ok(real) : err(errores.tipoArchivoNoPermitido());
}

/** Requisito tras una subida: sin novedad ni revisión anteriores (en una vacuna puede quedar otra dosis rechazada). */
function requisitoTrasSubir(
  { estado, rechazoMotivo }: ReturnType<typeof cambiosDeVacuna>,
  vigencia: string | null,
  iso: string,
): CambioRequisito {
  return {
    estado,
    ...(vigencia !== null ? { fechaVigencia: vigencia } : {}),
    enviadoAt: estado === 'enviado' ? iso : null,
    noPoseeMotivo: null,
    novedadAt: null,
    novedadAceptadaAt: null,
    novedadAceptadaPor: null,
    rechazoMotivo,
    revisadoAt: null,
    revisadoPor: null,
  };
}

type Actual = Awaited<ReturnType<ContextoContratistas['actualDe']>>;

/**
 * Aprobado y vigente no se toca; aprobado pero vencido (seguridad social) se renueva con un soporte nuevo. En una
 * vacuna se mira la dosis: las aprobadas no se vuelven a cargar, las demás sí.
 */
function exigirEditable({ registro, vacuna }: Actual, dosis: number | undefined, hoy: string): Result<null, ErrorConflicto> {
  if (vacuna) {
    const aprobada = vacuna.dosis.some((d) => d.dosis === dosis && d.estado === 'aprobada');
    return aprobada ? err(errores.dosisAprobada()) : ok(null);
  }
  if (registro && !requisitoEditable(registro.estado, registro.fechaVigencia, hoy)) return err(errores.requisitoAprobado());
  return ok(null);
}

/** Las dosis que se pueden cargar son las del esquema calculado. */
const reglaConDosis = (regla: ReglaRequisito, vacuna: Actual['vacuna']): ReglaRequisito =>
  vacuna ? { ...regla, dosis: vacuna.dosis.length } : regla;

const estadoTrasCarga = (vacuna: Actual['vacuna']): ReturnType<typeof cambiosDeVacuna> =>
  vacuna ? cambiosDeVacuna(vacuna) : { estado: 'enviado', rechazoMotivo: null };

/**
 * Segundo paso de una subida, con el archivo ya registrado: resuelve un rechazo o una novedad anterior y lo deja en
 * revisión (en una vacuna, solo esa dosis). El requisito queda con la fecha del archivo (`updatedAt`): así un reintento
 * sabe si este paso alcanzó a hacerse.
 */
async function registrarCarga(
  { contratistas, notificador, actualDe }: ContextoContratistas,
  sesion: SesionTrabajador,
  regla: ReglaRequisito,
  { archivo, vigencia }: { readonly archivo: ArchivoContratista; readonly vigencia: string | null },
): Promise<void> {
  const { id: archivoId, createdAt, metadatos } = archivo;
  const nuevo = estadoTrasCarga((await actualDe(sesion, regla)).vacuna);
  await contratistas.guardarRequisito(sesion.trabajadorId, regla.requisito, requisitoTrasSubir(nuevo, vigencia, createdAt), createdAt);
  if (tieneRestriccion(metadatos)) await notificador.avisarRestriccionMedica({ trabajadorId: sesion.trabajadorId, archivoId });
}

/**
 * ¿La subida quedó a medias (el archivo se registró y el requisito no)? Si el requisito cambió después del archivo
 * (esa carga, otra, una revisión o "No poseo"), no se toca.
 */
const quedoAMedias = (registro: Actual['registro'], archivo: ArchivoContratista): boolean =>
  !registro || Date.parse(registro.updatedAt) < Date.parse(archivo.createdAt);

async function subir(
  ctx: ContextoContratistas,
  ...[sesion, valor, archivo, query]: Parameters<ContratistasService['subir']>
): ReturnType<ContratistasService['subir']> {
  const { contratistas, programa, ahora, aleatorios, requisitosDelPrograma, requisitoDelPrograma, vista, actualDe } = ctx;
  const regla = await requisitoDelPrograma(sesion, valor);
  const { requisito } = regla;
  const { contenido, clave } = archivo;
  const repetido = await yaSubido(contratistas, sesion.trabajadorId, clave, requisito, query.dosis ?? null);
  if (!repetido.ok) return repetido;
  const terminar = async () => {
    await programa.sincronizar(sesion);
    return ok(await vista(sesion, await requisitosDelPrograma(sesion)));
  };
  const actual = await actualDe(sesion, regla);
  // Reintento de una subida que ya se guardó y se completó (la respuesta se perdió por la señal): sin duplicar.
  const previo = repetido.valor;
  if (previo && !quedoAMedias(actual.registro, previo)) return terminar();
  const tipo = tipoValidado(archivo);
  if (!tipo.ok) return tipo;
  const real = tipo.valor;

  const momento = ahora();
  const editable = exigirEditable(actual, query.dosis, fechaBogota(momento));
  if (!editable.ok) return editable;
  const iso = momento.toISOString();
  const validados = validarSubida(
    reglaConDosis(regla, actual.vacuna),
    { query, metadatos: archivo.metadatos ?? null },
    { hoy: fechaBogota(momento), iso },
  );
  if (!validados.ok) return validados;
  const datos = validados.valor;
  if (previo) {
    await registrarCarga(ctx, sesion, regla, { archivo: previo, vigencia: datos.vigencia });
    return terminar();
  }

  const sufijo = datos.dosis !== null ? `-d${datos.dosis}` : '';
  const path = `${carpetaSoporte(requisito, sesion.empresaId, sesion.trabajadorId)}/${requisito}${sufijo}-${hex(aleatorios(16))}.${EXTENSION[real]}`;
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
    metadatos: datos.metadatos,
  });
  if (creado === 'clave_duplicada') {
    // Dos envíos simultáneos con la misma clave: el otro ya registró el archivo y actualizó el requisito.
    await contratistas.descartarArchivo(path);
    return ok(await vista(sesion, await requisitosDelPrograma(sesion)));
  }

  await registrarCarga(ctx, sesion, regla, { archivo: creado, vigencia: datos.vigencia });
  return terminar();
}

async function noPosee(
  ctx: ContextoContratistas,
  ...[sesion, valor, motivo]: Parameters<ContratistasService['noPosee']>
): ReturnType<ContratistasService['noPosee']> {
  const { contratistas, programa, ahora, requisitosDelPrograma, requisitoDelPrograma, vista, actualDe } = ctx;
  const regla = await requisitoDelPrograma(sesion, valor);
  if (!regla.permiteNoPosee) throw errores.noPoseeNoPermitido();
  const { requisito } = regla;
  const { registro } = await actualDe(sesion, regla);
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
  return vista(sesion, await requisitosDelPrograma(sesion));
}

async function archivo(
  ctx: ContextoContratistas,
  ...[sesion, archivoId]: Parameters<ContratistasService['archivo']>
): ReturnType<ContratistasService['archivo']> {
  const { contratistas } = ctx;
  const archivo = await contratistas.findArchivo(archivoId);
  // De otra persona responde igual que uno inexistente.
  if (!archivo || archivo.trabajadorId !== sesion.trabajadorId) throw errores.archivoNoEncontrado();
  const contenido = await contratistas.descargarArchivo(archivo.path);
  if (!contenido) throw errores.archivoNoEncontrado();
  return { contenido, tipo: archivo.mime, nombre: archivo.nombreOriginal };
}

export function createContratistasService(deps: ContratistasServiceDeps): ContratistasService {
  const ctx = contextoContratistas(deps);
  return {
    documentos: (...args) => documentos(ctx, ...args),
    subir: (...args) => subir(ctx, ...args),
    noPosee: (...args) => noPosee(ctx, ...args),
    archivo: (...args) => archivo(ctx, ...args),
  };
}
