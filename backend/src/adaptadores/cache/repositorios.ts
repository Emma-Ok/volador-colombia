import type { ContenidoRepository } from '../../puertos/contenido.ts';
import type { EvaluacionRepository, EvaluacionVersion, PreguntaConOpciones } from '../../puertos/evaluacion.ts';
import type { FormatoDefinicion, FormatosRepository } from '../../puertos/formatos.ts';
import type { Repositories } from '../../puertos/index.ts';
import type { MarcaRepository } from '../../puertos/marca.ts';
import type { PeligroCatalogo, PeligrosRepository } from '../../puertos/peligros.ts';
import type { ProgramaEmpresa, ProgramasRepository } from '../../puertos/programa.ts';
import { crearMemoria, recordar, type Memoria } from './memoria.ts';

/**
 * Caché del contenido que casi no cambia, delante de los repositorios. **Solo contenido**: sesiones, permisos, avance,
 * intentos, respuestas, inscripciones y certificados se leen siempre de la base (retirar a alguien o revocar un
 * certificado se nota en la siguiente petición).
 *
 * - Lo publicado no se edita desde el panel, pero algunas migraciones sí lo tocan (0036): por eso vence al minuto.
 * - La versión **publicada** de un programa o evaluación (`findActivoDeEmpresa`, `findVersionPublicada`) nunca se toma de
 *   aquí: con un dato viejo alguien quedaría inscrito para siempre en una versión archivada.
 * - Los borradores no se guardan, y el gestor de contenido trabaja sin caché (`delGestor`).
 */
const SEGUNDO = 1000;
const MINUTO = 60 * SEGUNDO;
const HORA = 60 * MINUTO;
/** Un logo o una firma más grande no se guarda (el isolate tiene 128 MB para todo). */
const MAX_IMAGEN_BYTES = 512 * 1024;

export interface MemoriasContenido {
  /** Por id de versión. */
  readonly programas: Memoria<ProgramaEmpresa>;
  readonly versiones: Memoria<EvaluacionVersion>;
  /** Preguntas activas por versión, y cada pregunta por su id. Con las claves: nunca salen del backend. */
  readonly preguntasDeVersion: Memoria<readonly PreguntaConOpciones[]>;
  readonly preguntas: Memoria<PreguntaConOpciones>;
  /** Por formato y empresa. */
  readonly formatos: Memoria<FormatoDefinicion>;
  readonly catalogo: Memoria<readonly PeligroCatalogo[]>;
  /** Por ruta: cada cambio de logo o firma es un archivo nuevo. */
  readonly imagenes: Memoria<Uint8Array>;
}

export function crearMemoriasContenido(ahora?: () => number): MemoriasContenido {
  return {
    programas: crearMemoria({ vidaMs: MINUTO, maximo: 100, ahora }),
    versiones: crearMemoria({ vidaMs: MINUTO, maximo: 100, ahora }),
    preguntasDeVersion: crearMemoria({ vidaMs: 5 * MINUTO, maximo: 50, ahora }),
    preguntas: crearMemoria({ vidaMs: 5 * MINUTO, maximo: 1000, ahora }),
    formatos: crearMemoria({ vidaMs: MINUTO, maximo: 100, ahora }),
    catalogo: crearMemoria({ vidaMs: HORA, maximo: 1, ahora }),
    imagenes: crearMemoria({ vidaMs: HORA, maximo: 20, ahora }),
  };
}

const noEsBorrador = (version: { readonly estado: string }) => version.estado !== 'borrador';

function programasConCache(programas: ProgramasRepository, m: MemoriasContenido): ProgramasRepository {
  return {
    ...programas,
    async findActivoDeEmpresa(empresaId, audiencia) {
      const publicado = await programas.findActivoDeEmpresa(empresaId, audiencia);
      // Recién leído: sirve a quien pida esta versión por id.
      if (publicado) m.programas.guardar(publicado.id, publicado);
      return publicado;
    },
    findPorId: (id) => recordar(m.programas, id, () => programas.findPorId(id), noEsBorrador),
  };
}

function evaluacionConCache(evaluacion: EvaluacionRepository, m: MemoriasContenido): EvaluacionRepository {
  return {
    ...evaluacion,
    findVersion: (id) => recordar(m.versiones, id, () => evaluacion.findVersion(id), noEsBorrador),
    async listPreguntasActivas(versionId) {
      const lista = await recordar(
        m.preguntasDeVersion,
        versionId,
        () => evaluacion.listPreguntasActivas(versionId),
        (preguntas) => preguntas.length > 0,
      );
      return lista ?? [];
    },
    async findPreguntas(ids) {
      const guardadas = new Map(ids.map((id) => [id, m.preguntas.leer(id)] as const));
      const faltan = ids.filter((id) => guardadas.get(id) === undefined);
      const leidas = faltan.length > 0 ? await evaluacion.findPreguntas(faltan) : [];
      for (const p of leidas) m.preguntas.guardar(p.id, p);
      return [...[...guardadas.values()].filter((p) => p !== undefined), ...leidas];
    },
  };
}

function formatosConCache(formatos: FormatosRepository, m: MemoriasContenido): FormatosRepository {
  return {
    ...formatos,
    findFormato: (id, empresaId) => recordar(m.formatos, `${empresaId}:${id}`, () => formatos.findFormato(id, empresaId)),
  };
}

function peligrosConCache(peligros: PeligrosRepository, m: MemoriasContenido): PeligrosRepository {
  return {
    ...peligros,
    async listCatalogoActivo() {
      const catalogo = await recordar(
        m.catalogo,
        'activo',
        () => peligros.listCatalogoActivo(),
        (lista) => lista.length > 0,
      );
      return catalogo ?? [];
    },
  };
}

function marcaConCache(marca: MarcaRepository, m: MemoriasContenido): MarcaRepository {
  return {
    ...marca,
    async descargarImagen(path) {
      const imagen = await recordar(
        m.imagenes,
        path,
        () => marca.descargarImagen(path),
        (bytes) => bytes.byteLength <= MAX_IMAGEN_BYTES,
      );
      // Copia: los bytes no se pueden congelar y quien arma el PDF podría tocarlos.
      return imagen && imagen.slice();
    },
  };
}

/** Repositorios del portal y del panel con el contenido en memoria. */
export function conCache(repos: Repositories, m: MemoriasContenido): Repositories {
  return {
    ...repos,
    programas: programasConCache(repos.programas, m),
    evaluacion: evaluacionConCache(repos.evaluacion, m),
    formatos: formatosConCache(repos.formatos, m),
    peligros: peligrosConCache(repos.peligros, m),
    marca: marcaConCache(repos.marca, m),
  };
}

/**
 * Repositorios del gestor de contenido: leen siempre de la base y, al cambiar algo ya publicado, vacían la memoria de
 * este isolate (en los demás, lo anterior dura lo que le quede de vida).
 */
export function delGestor(repos: Repositories, m: MemoriasContenido): Repositories {
  async function vaciando<T>(operacion: Promise<T>): Promise<T> {
    try {
      return await operacion;
    } finally {
      for (const memoria of [m.programas, m.versiones, m.preguntasDeVersion, m.preguntas, m.formatos]) memoria.vaciar();
    }
  }
  const { contenido } = repos;
  const conVaciado: ContenidoRepository = {
    ...contenido,
    publicarPrograma: (...args) => vaciando(contenido.publicarPrograma(...args)),
    publicarEvaluacion: (...args) => vaciando(contenido.publicarEvaluacion(...args)),
    guardarEsquemaFormato: (...args) => vaciando(contenido.guardarEsquemaFormato(...args)),
  };
  return { ...repos, contenido: conVaciado };
}
