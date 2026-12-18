import { pasoActual } from '@volador/shared/reglas';
import type { ActividadModulo, EstadoActividad, EstadoPaso, InduccionResumen } from '@volador/shared';
import type { Certificado } from '../puertos/certificados.ts';
import type { ProgramaEmpresa } from '../puertos/programa.ts';
import type { ProgresoRepository } from '../puertos/cursos.ts';

type PasoSinCertificado = Exclude<InduccionResumen['paso'], 'completada'>;

/** Paso en que va el módulo según sus pasos (`pendiente` si el video ni siquiera empezó). */
function pasoDelModulo(pasos: readonly EstadoPaso[] | null | undefined): PasoSinCertificado {
  const actual = pasos ? pasoActual(pasos) : 'video';
  if (actual === 'evaluacion' || actual === 'peligros') return actual;
  return pasos?.find((p) => p.paso === 'video')?.estado === 'en_progreso' ? 'video' : 'pendiente';
}

/**
 * Dónde va una persona en la inducción general (audiencia `induccion`), para el sidebar del recorrido. Es solo
 * lectura: no inscribe, no guarda avance ni emite nada (eso lo hace su propio recorrido, `/api/induccion`).
 */
export async function resumenInduccion(
  progreso: Pick<ProgresoRepository, 'find'>,
  trabajadorId: string,
  programa: ProgramaEmpresa,
  calculo: { readonly estados: readonly EstadoActividad[]; readonly certificado: Certificado | null },
): Promise<InduccionResumen> {
  const { certificado } = calculo;
  if (certificado && !certificado.revocado) return { paso: 'completada', certificadoCodigo: certificado.codigo };
  const modulo = programa.secciones.flatMap((s) => s.actividades).find((a): a is ActividadModulo => a.tipo === 'modulo');
  const paso = pasoDelModulo(calculo.estados.find((e) => e.actividadId === modulo?.id)?.pasos);
  if (paso !== 'video' || !modulo) return { paso, certificadoCodigo: null };
  const registro = await progreso.find(trabajadorId, modulo.cursoId);
  return { paso, porcentajeVideo: Math.min(100, Math.max(0, Math.round(registro?.porcentaje ?? 0))), certificadoCodigo: null };
}
