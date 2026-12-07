import {
  REGLAS_DOCUMENTOS,
  reglasDeActividad,
  requisitoEditable,
  type ReglaRequisito,
  type DocumentosContratista,
  type RequisitoContratista,
  type SesionTrabajador,
  type SubidaQuery,
  type TipoArchivoDocumento,
} from '@volador/shared';
import { errores } from '../lib/errors.ts';
import type { ContratistasRepository } from '../puertos/contratistas.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import type { Persona, ProgramaService } from './programa.ts';
import {
  tipoPorFirma,
  EXTENSION,
  esRequisito,
  aRequisitoEstado,
  limpiarNombre,
  validarSubida,
  estadoTrasSubir,
} from '../dominio/contratistas.ts';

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
