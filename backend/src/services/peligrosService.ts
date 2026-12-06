import type {
  IdentificacionPayloadValidado,
  IdentificacionResumen,
  PeligroCatalogo,
  RegistroPeligrosResultado,
  SesionTrabajador,
} from '@volador/shared';
import { AppError, errores } from '../lib/errors.ts';
import type {
  CertificadosRepository,
  CursosRepository,
  EvaluacionRepository,
  IdentificacionGuardada,
  PeligrosRepository,
} from '../repositories/types.ts';
import type { CertificadoService } from './certificadoService.ts';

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
  readonly certificados: CertificadosRepository;
  readonly certificado: CertificadoService;
}

export interface PeligrosService {
  catalogo(): Promise<PeligroCatalogo[]>;
  /**
   * Paso 3: exige la evaluación aprobada; se registra una sola vez (409 si ya existe). Si el curso exige la
   * identificación (`requiere_peligros`), aquí se emite el certificado.
   */
  registrar(sesion: SesionTrabajador, cursoId: string, payload: IdentificacionPayloadValidado): Promise<RegistroPeligrosResultado>;
}

export function createPeligrosService(deps: PeligrosServiceDeps): PeligrosService {
  const { cursos, evaluacion, peligros, certificados, certificado } = deps;

  return {
    async catalogo() {
      return (await peligros.listCatalogoActivo()).map(({ id, categoria, nombre }) => ({ id, categoria, nombre }));
    },

    async registrar(sesion, cursoId, payload) {
      if (payload.cursoId !== cursoId) throw new AppError(400, 'datos_invalidos', 'La identificación no corresponde a este curso.');
      const curso = await cursos.findActivoDeEmpresa(cursoId, sesion.empresaId);
      if (!curso) throw errores.cursoNoEncontrado();
      if (!curso.requierePeligros) throw errores.peligrosNoAplica();

      const [intentos, emitido, existente] = await Promise.all([
        evaluacion.listIntentosVigentes(sesion.trabajadorId, curso.id),
        certificados.findByTrabajadorCurso(sesion.trabajadorId, curso.id),
        peligros.findIdentificacion(sesion.trabajadorId, curso.id),
      ]);
      const aprobado = intentos.find((i) => i.aprobado === true);
      if (!aprobado && !emitido) throw errores.evaluacionPendiente();
      if (existente) throw errores.peligrosRegistrados();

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

      const certificadoFinal =
        emitido ??
        (aprobado && aprobado.puntaje !== null && aprobado.total !== null
          ? await certificado.emitir({
              trabajadorId: sesion.trabajadorId,
              curso,
              intento: { id: aprobado.id, puntaje: aprobado.puntaje, total: aprobado.total },
            })
          : null);
      return {
        identificacion: aIdentificacionResumen(guardada),
        certificadoCodigo: certificadoFinal && !certificadoFinal.revocado ? certificadoFinal.codigo : null,
      };
    },
  };
}
