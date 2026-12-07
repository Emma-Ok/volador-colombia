import type {
  IdentificacionPayloadValidado,
  IdentificacionResumen,
  PeligroCatalogo,
  RegistroPeligrosResultado,
  SesionTrabajador,
} from '@volador/shared';
import { AppError, errores } from '../lib/errors.ts';
import type { IdentificacionGuardada, PeligrosRepository } from '../puertos/index.ts';
import type { EvaluacionRepository } from '../puertos/evaluacion.ts';
import type { CursosRepository } from '../puertos/cursos.ts';
import type { ProgramaService } from './programaService.ts';

/** Vista de una identificación guardada (trabajador y admin). */
export function aIdentificacionResumen(identificacion: IdentificacionGuardada): IdentificacionResumen {
  return {
    area: identificacion.area,
    actividad: identificacion.actividad,
    observaciones: identificacion.observaciones,
    fecha: identificacion.createdAt,
    items: identificacion.items.map((i) => ({
      peligroId: i.peligroId,
      categoria: i.categoria,
      peligro: i.peligro,
      descripcion: i.descripcion,
      nivelPercibido: i.nivelPercibido,
      controlSugerido: i.controlSugerido,
    })),
  };
}

export interface PeligrosServiceDeps {
  readonly cursos: CursosRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly peligros: PeligrosRepository;
  /** Programa del trabajador: la actividad de peligros debe existir y estar disponible. */
  readonly programa: Pick<ProgramaService, 'sincronizar' | 'verificarDisponible' | 'asegurarCurso'>;
}

export interface PeligrosService {
  catalogo(): Promise<PeligroCatalogo[]>;
  /**
   * Exige la evaluación aprobada y que el programa tenga la actividad de peligros de ese curso; se registra una
   * sola vez (409 si ya existe). Si con esto el programa queda completo, se emite el certificado.
   */
  registrar(sesion: SesionTrabajador, cursoId: string, payload: IdentificacionPayloadValidado): Promise<RegistroPeligrosResultado>;
}

export function createPeligrosService(deps: PeligrosServiceDeps): PeligrosService {
  const { cursos, evaluacion, peligros, programa } = deps;

  return {
    async catalogo() {
      return (await peligros.listCatalogoActivo()).map(({ id, categoria, nombre }) => ({ id, categoria, nombre }));
    },

    async registrar(sesion, cursoId, payload) {
      if (payload.cursoId !== cursoId) throw new AppError(400, 'datos_invalidos', 'La identificación no corresponde a este curso.');
      const curso = await cursos.findActivoDeEmpresa(cursoId, sesion.empresaId);
      if (!curso) throw errores.cursoNoEncontrado();
      await programa.asegurarCurso(sesion, curso.id);

      const [intentos, existente] = await Promise.all([
        evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id),
        peligros.findIdentificacion(sesion.trabajadorId, curso.id),
      ]);
      if (!intentos.some((i) => i.aprobado === true)) throw errores.evaluacionPendiente();
      if (existente) throw errores.peligrosRegistrados();
      // Sin la actividad de peligros en el programa no aplica; si está bloqueada, 409 `actividad_bloqueada`.
      if (!(await programa.verificarDisponible(sesion, 'peligros', curso.id))) throw errores.peligrosNoAplica();

      const activos = new Set((await peligros.listCatalogoActivo()).map((p) => p.id));
      if (payload.items.some((item) => !activos.has(item.peligroId))) throw errores.peligroInvalido();

      const guardada = await peligros.crearIdentificacion({
        trabajadorId: sesion.trabajadorId,
        cursoId: curso.id,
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
      // Otra pestaña la guardó a la vez.
      if (!guardada) throw errores.peligrosRegistrados();

      const codigo = await programa.sincronizar(sesion);
      return {
        identificacion: aIdentificacionResumen(guardada),
        certificadoCodigo: codigo,
      };
    },
  };
}
