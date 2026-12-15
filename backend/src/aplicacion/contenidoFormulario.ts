/**
 * Formulario de asistencia de un módulo en el gestor de contenido (0034): se guarda como JSON validado y SOLO en el
 * borrador (la base también lo exige). Quien ya empezó sigue con el de su versión.
 */
import { leerFormularioAsistencia, type Audiencia, type FormularioAsistencia, type ProgramaContenido } from '@volador/shared';
import { ErrorValidacion } from '../dominio/errores.ts';
import type { AdminSesionActiva, AuditoriaRepository } from '../puertos/admin.ts';
import type { ContenidoRepository } from '../puertos/contenido.ts';
import { erroresContenido, exigirEditor, json } from './contenidoComun.ts';
import type { ContenidoProgramasService } from './contenidoProgramas.ts';

export interface ContenidoFormularioDeps {
  readonly contenidoProgramas: Pick<ContenidoProgramasService, 'detalle'>;
  readonly contenido: Pick<ContenidoRepository, 'guardarFormularioAsistencia'>;
  readonly auditoria: AuditoriaRepository;
}

export interface ContenidoFormularioService {
  /** `null` lo quita (la asistencia vuelve a registrarse sola). 400 con todos los errores, uno por línea. */
  guardar(admin: AdminSesionActiva, audiencia: Audiencia, actividadId: string, entrada: unknown): Promise<ProgramaContenido>;
}

function leer(entrada: unknown): FormularioAsistencia | null {
  if (entrada === null) return null;
  const r = leerFormularioAsistencia(entrada);
  if (!r.ok) throw new ErrorValidacion('formulario_invalido', r.errores.join('\n'));
  return r.formulario;
}

export function createContenidoFormularioService(deps: ContenidoFormularioDeps): ContenidoFormularioService {
  return {
    async guardar(admin, audiencia, actividadId, entrada) {
      exigirEditor(admin);
      const { borrador } = await deps.contenidoProgramas.detalle(admin, audiencia);
      if (!borrador) throw erroresContenido.sinBorrador();
      const actividad = borrador.secciones.flatMap((s) => s.actividades).find((a) => a.id === actividadId);
      if (!actividad) throw erroresContenido.actividadNoEncontrada();
      if (actividad.tipo !== 'modulo') throw erroresContenido.cambiosNoAplican('Solo los módulos llevan formulario de asistencia.');
      const formulario = leer(entrada);
      if (!(await deps.contenido.guardarFormularioAsistencia(actividad.id, formulario))) throw erroresContenido.versionCambio();
      await deps.auditoria.registrar({
        adminId: admin.adminId,
        empresaId: admin.empresaId,
        accion: 'contenido_formulario_asistencia',
        entidad: 'actividad',
        entidadId: actividad.id,
        detalle: {
          programa: borrador.id,
          antes: json(borrador.formulariosAsistencia[actividad.id] ?? null),
          despues: json(formulario),
        },
      });
      return deps.contenidoProgramas.detalle(admin, audiencia);
    },
  };
}
