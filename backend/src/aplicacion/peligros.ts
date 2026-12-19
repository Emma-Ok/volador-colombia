import {
  audienciaDeTipo,
  type DatosPersonaPeligros,
  type EnvioPeligrosValidado,
  type IdentificacionPayloadValidado,
  type IdentificacionAbiertaValidada,
  type PeligroCatalogo,
  type RegistroPeligrosResultado,
  type SesionTrabajador,
} from '@volador/shared';
import type { NuevaIdentificacion } from '../puertos/peligros.ts';
import { ErrorValidacion, errores, type ErrorConflicto } from '../dominio/errores.ts';
import { err, ok, type Result } from '../dominio/resultado.ts';
import type { PeligrosRepository } from '../puertos/peligros.ts';
import type { EvaluacionRepository } from '../puertos/evaluacion.ts';
import type { CursosRepository } from '../puertos/cursos.ts';
import type { ProgramaService } from './programa.ts';
import type { EmpresasRepository, TrabajadoresRepository } from '../puertos/acceso.ts';
import { aIdentificacionResumen } from '../dominio/peligros.ts';
import { notificadorNulo, type Notificador } from './notificaciones.ts';

/** `area` y `actividad` son obligatorias en la tabla; en modo abierta no se piden. */
const ETIQUETA_AREA_ABIERTA = 'No aplica';
const ETIQUETA_ACTIVIDAD_ABIERTA = 'Preguntas abiertas de la inducción';

export interface PeligrosServiceDeps {
  readonly cursos: CursosRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly peligros: PeligrosRepository;
  /** Datos precargados de la persona (modo `abierta`). */
  readonly trabajadores: Pick<TrabajadoresRepository, 'findParaCertificado'>;
  readonly empresas: Pick<EmpresasRepository, 'findParaCertificado'>;
  /** Programa del trabajador: la actividad de peligros debe existir y estar disponible. */
  readonly programa: Pick<ProgramaService, 'sincronizar' | 'verificarDisponible' | 'asegurarCurso'>;
  /** Aviso `reporte_riesgo_nuevo` a los admins (nunca lanza; sin el área ni los peligros reportados). */
  readonly notificador?: Notificador;
}

export interface PeligrosService {
  catalogo(): Promise<PeligroCatalogo[]>;
  /** Datos de solo lectura que se muestran y se copian al enviar en modo `abierta` (0041). */
  datosPersona(sesion: SesionTrabajador): Promise<DatosPersonaPeligros>;
  /**
   * Exige la evaluación aprobada y que el programa tenga la actividad de peligros de ese curso; se registra una
   * sola vez (409 si ya existe). Si con esto el programa queda completo, se emite el certificado.
   */
  /** Curso que no coincide, peligro retirado del catálogo o identificación ya registrada: errores esperados. */
  registrar(
    sesion: SesionTrabajador,
    cursoId: string,
    payload: EnvioPeligrosValidado,
  ): Promise<Result<RegistroPeligrosResultado, ErrorValidacion | ErrorConflicto>>;
}

type Actividad = NonNullable<Awaited<ReturnType<ProgramaService['verificarDisponible']>>>;

const esAbierta = (actividad: Actividad): boolean => actividad.tipo === 'modulo' && actividad.config.peligrosModo === 'abierta';

/** Identificación del catálogo GTC 45 (el modo por defecto): los peligros deben seguir activos en el catálogo. */
async function nuevaDeCatalogo(
  peligros: PeligrosRepository,
  cursoId: string,
  trabajadorId: string,
  actividad: Actividad,
  payload: IdentificacionPayloadValidado,
): Promise<Result<NuevaIdentificacion, ErrorValidacion>> {
  if (esAbierta(actividad)) return err(errores.peligroInvalido());
  const activos = new Set((await peligros.listCatalogoActivo()).map((p) => p.id));
  if (payload.items.some((item) => !activos.has(item.peligroId))) return err(errores.peligroInvalido());
  return ok({
    trabajadorId,
    cursoId,
    area: payload.area,
    actividad: payload.actividad,
    observaciones: payload.observaciones ?? null,
    items: payload.items.map((item) => ({
      peligroId: item.peligroId,
      descripcion: item.descripcion ?? null,
      nivelPercibido: item.nivelPercibido,
      controlSugerido: item.controlSugerido ?? null,
    })),
  });
}

/** Identificación con preguntas abiertas (0041): solo si la versión del módulo está en ese modo. */
async function nuevaAbierta(
  deps: PeligrosServiceDeps,
  sesion: SesionTrabajador,
  cursoId: string,
  actividad: Actividad,
  payload: IdentificacionAbiertaValidada,
): Promise<Result<NuevaIdentificacion, ErrorValidacion>> {
  if (!esAbierta(actividad)) return err(errores.peligroInvalido());
  // Los datos de la persona se copian al enviar (snapshot): lo que se certificó no cambia si luego se corrigen.
  const datosPersona = await datosDeLaPersona(deps.trabajadores, deps.empresas, sesion);
  return ok({
    trabajadorId: sesion.trabajadorId,
    cursoId,
    area: ETIQUETA_AREA_ABIERTA,
    actividad: ETIQUETA_ACTIVIDAD_ABIERTA,
    observaciones: null,
    items: [],
    respuestas: payload.respuestas,
    datosPersona,
  });
}

/** Nombre, documento, vinculación, cargo y empresa de origen (si no tiene otra, la de la empresa). */
async function datosDeLaPersona(
  trabajadores: PeligrosServiceDeps['trabajadores'],
  empresas: PeligrosServiceDeps['empresas'],
  sesion: SesionTrabajador,
): Promise<DatosPersonaPeligros> {
  const persona = await trabajadores.findParaCertificado(sesion.trabajadorId);
  if (!persona) throw errores.baseDeDatos();
  const empresa = persona.empresaOrigen ?? (await empresas.findParaCertificado(persona.empresaId))?.nombre ?? null;
  return {
    nombre: persona.nombre,
    documento: persona.cedula,
    tipoVinculacion: audienciaDeTipo(persona.tipo) === 'contratista' ? 'Contratista' : 'Trabajador',
    cargo: persona.cargo,
    empresaOrigen: empresa,
  };
}

export function createPeligrosService(deps: PeligrosServiceDeps): PeligrosService {
  const { cursos, evaluacion, peligros, programa, trabajadores, empresas } = deps;
  const notificador = deps.notificador ?? notificadorNulo;

  return {
    async catalogo() {
      return (await peligros.listCatalogoActivo()).map(({ id, categoria, nombre }) => ({ id, categoria, nombre }));
    },

    async datosPersona(sesion) {
      return datosDeLaPersona(trabajadores, empresas, sesion);
    },

    async registrar(sesion, cursoId, payload) {
      if (payload.cursoId !== cursoId) return err(new ErrorValidacion('datos_invalidos', 'La identificación no corresponde a este curso.'));
      const curso = await cursos.findActivoDeEmpresa(cursoId, sesion.empresaId);
      if (!curso) throw errores.cursoNoEncontrado();
      await programa.asegurarCurso(sesion, curso.id);

      const [intentos, existente] = await Promise.all([
        evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id),
        peligros.findIdentificacion(sesion.trabajadorId, curso.id),
      ]);
      if (!intentos.some((i) => i.aprobado === true)) throw errores.evaluacionPendiente();
      if (existente) return err(errores.peligrosRegistrados());
      // Sin la actividad de peligros en el programa no aplica; si está bloqueada, 409 `actividad_bloqueada`.
      const actividad = await programa.verificarDisponible(sesion, 'peligros', curso.id);
      if (!actividad) throw errores.peligrosNoAplica();

      const nueva =
        'modo' in payload
          ? await nuevaAbierta(deps, sesion, curso.id, actividad, payload)
          : await nuevaDeCatalogo(peligros, curso.id, sesion.trabajadorId, actividad, payload);
      if (!nueva.ok) return err(nueva.error);
      const guardada = await peligros.crearIdentificacion(nueva.valor);
      // Otra pestaña la guardó a la vez.
      if (!guardada) return err(errores.peligrosRegistrados());

      // El aviso al panel va antes de sincronizar: si la emisión del certificado fallara, no se pierde (lo guardado ya existe).
      await notificador.notificar('reporte_riesgo_nuevo', {
        trabajadorId: sesion.trabajadorId,
        valores: { curso: curso.titulo },
        entidad: { tipo: 'identificacion_peligros', id: guardada.id },
      });
      const codigo = await programa.sincronizar(sesion);
      return ok({
        identificacion: aIdentificacionResumen(guardada),
        certificadoCodigo: codigo,
      });
    },
  };
}
