/** Conversión de registros a los contratos del panel (`@volador/shared`). */
import { audienciaDeTipo, type CursoAdmin, type ProgramaAdmin, type TrabajadorBasico } from '@volador/shared';
import type { ProgramaEmpresa } from '../puertos/programa.ts';
import type { TrabajadorCertificado } from '../puertos/certificados.ts';
import type { EvaluacionVersion } from '../puertos/evaluacion.ts';
import type { Curso } from '../puertos/cursos.ts';
import type { Persona } from './programa.ts';
import { tipoValido } from '../dominio/admin.ts';

/** Curso de la evaluación con la configuración de una versión (la publicada o la del trabajador). */
export function aCursoAdmin(curso: Curso | null, version: EvaluacionVersion | null): CursoAdmin | null {
  return (
    curso && {
      id: curso.id,
      titulo: curso.titulo,
      maxIntentos: version?.maxIntentos ?? 0,
      notaMinima: version?.notaMinima ?? 0,
      preguntasPorIntento: version?.preguntasPorIntento ?? 0,
      requierePeligros: curso.requierePeligros,
    }
  );
}

export function aProgramaAdmin(programa: ProgramaEmpresa | null): ProgramaAdmin | null {
  return (
    programa && {
      id: programa.id,
      nombre: programa.nombre,
      proyecto: programa.proyecto,
      actividades: programa.secciones.reduce((n, s) => n + s.actividades.length, 0),
    }
  );
}

/** El trabajador visto desde el panel, con su audiencia (programa) según su tipo. */
export function personaDe(t: TrabajadorCertificado): Persona {
  return { trabajadorId: t.id, empresaId: t.empresaId, audiencia: audienciaDeTipo(t.tipo) };
}

export function aBasico(t: TrabajadorCertificado): TrabajadorBasico {
  return {
    id: t.id,
    cedula: t.cedula,
    nombre: t.nombre,
    cargo: t.cargo,
    tipo: tipoValido(t.tipo),
    fechaExpedicion: t.fechaExpedicion,
  };
}
