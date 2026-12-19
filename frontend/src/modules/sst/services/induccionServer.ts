import type { ProgramaTrabajador, CursoDetalle } from '@volador/shared';
import type { AudienciaPersona } from '@volador/shared/reglas';
import { RECORRIDOS } from '@modules/sst/lib/recorrido';
import { loadCurso, loadPrograma, type ApiLoad } from '@modules/sst/services/capacitacionServer';

/** Lo que carga la página de la inducción general (`/sst/induccion`, `/contratistas/induccion`). */
export type InduccionCargada =
  | { readonly kind: 'ok'; readonly programa: ProgramaTrabajador; readonly induccion: ProgramaTrabajador; readonly curso?: CursoDetalle }
  | { readonly kind: 'sin-induccion' }
  | Exclude<ApiLoad<never>, { kind: 'ok' }>;

/**
 * Programa del recorrido de la persona (el sidebar) y programa de la audiencia `induccion` con el curso de su módulo.
 * Si la audiencia no está publicada para la empresa, `GET /programa` no trae `induccion` y no se pide nada más.
 */
export async function cargarInduccion(request: Request, audiencia: AudienciaPersona): Promise<InduccionCargada> {
  const principal = await loadPrograma(request, RECORRIDOS[audiencia].api);
  if (principal.kind !== 'ok') return principal;
  if (!principal.data.induccion) return { kind: 'sin-induccion' };
  const { api } = RECORRIDOS.induccion;
  const induccion = await loadPrograma(request, api);
  if (induccion.kind !== 'ok') return induccion.kind === 'not-found' ? { kind: 'sin-induccion' } : induccion;
  const modulo = induccion.data.programa.secciones.flatMap((s) => s.actividades).find((a) => a.tipo === 'modulo');
  const curso = modulo?.tipo === 'modulo' ? await loadCurso(request, modulo.cursoId, api) : undefined;
  if (curso?.kind === 'unauthenticated') return curso;
  return { kind: 'ok', programa: principal.data, induccion: induccion.data, ...(curso?.kind === 'ok' ? { curso: curso.data } : {}) };
}
