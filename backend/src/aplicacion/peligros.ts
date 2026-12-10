import type { IdentificacionPayloadValidado, PeligroCatalogo, RegistroPeligrosResultado, SesionTrabajador } from '@volador/shared';
import { ErrorValidacion, errores, type ErrorConflicto } from '../dominio/errores.ts';
import { err, ok, type Result } from '../dominio/resultado.ts';
import type { PeligrosRepository } from '../puertos/peligros.ts';
import type { EvaluacionRepository } from '../puertos/evaluacion.ts';
import type { CursosRepository } from '../puertos/cursos.ts';
import type { ProgramaService } from './programa.ts';
import { aIdentificacionResumen } from '../dominio/peligros.ts';
import { notificadorNulo, type Notificador } from './notificaciones.ts';

export interface PeligrosServiceDeps {
  readonly cursos: CursosRepository;
  readonly evaluacion: EvaluacionRepository;
  readonly peligros: PeligrosRepository;
  /** Programa del trabajador: la actividad de peligros debe existir y estar disponible. */
  readonly programa: Pick<ProgramaService, 'sincronizar' | 'verificarDisponible' | 'asegurarCurso'>;
  /** Aviso `reporte_riesgo_nuevo` a los admins (nunca lanza; sin el área ni los peligros reportados). */
  readonly notificador?: Notificador;
}

export interface PeligrosService {
  catalogo(): Promise<PeligroCatalogo[]>;
  /**
   * Exige la evaluación aprobada y que el programa tenga la actividad de peligros de ese curso; se registra una
   * sola vez (409 si ya existe). Si con esto el programa queda completo, se emite el certificado.
   */
  /** Curso que no coincide, peligro retirado del catálogo o identificación ya registrada: errores esperados. */
  registrar(
    sesion: SesionTrabajador,
    cursoId: string,
    payload: IdentificacionPayloadValidado,
  ): Promise<Result<RegistroPeligrosResultado, ErrorValidacion | ErrorConflicto>>;
}

export function createPeligrosService(deps: PeligrosServiceDeps): PeligrosService {
  const { cursos, evaluacion, peligros, programa } = deps;
  const notificador = deps.notificador ?? notificadorNulo;

  return {
    async catalogo() {
      return (await peligros.listCatalogoActivo()).map(({ id, categoria, nombre }) => ({ id, categoria, nombre }));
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
      if (!(await programa.verificarDisponible(sesion, 'peligros', curso.id))) throw errores.peligrosNoAplica();

      const activos = new Set((await peligros.listCatalogoActivo()).map((p) => p.id));
      if (payload.items.some((item) => !activos.has(item.peligroId))) return err(errores.peligroInvalido());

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
      if (!guardada) return err(errores.peligrosRegistrados());

      const codigo = await programa.sincronizar(sesion);
      await notificador.notificar('reporte_riesgo_nuevo', {
        trabajadorId: sesion.trabajadorId,
        valores: { curso: curso.titulo },
        entidad: { tipo: 'identificacion_peligros', id: guardada.id },
      });
      return ok({
        identificacion: aIdentificacionResumen(guardada),
        certificadoCodigo: codigo,
      });
    },
  };
}
