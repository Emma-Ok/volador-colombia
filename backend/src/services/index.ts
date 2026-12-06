import type { Repositories } from '../repositories/types.ts';
import { createAuthService, type AuthService } from './authService.ts';
import { createCursosService, type CursosService } from './cursosService.ts';
import { createProgresoService, type ProgresoService } from './progresoService.ts';

export interface Services {
  readonly auth: AuthService;
  readonly cursos: CursosService;
  readonly progreso: ProgresoService;
}

/** Composición de servicios sobre cualquier implementación de los repositorios (Supabase o dobles de prueba). */
export function createServices(repos: Repositories, ahora: () => Date = () => new Date()): Services {
  const progreso = createProgresoService({ cursos: repos.cursos, progreso: repos.progreso, ahora });
  return {
    auth: createAuthService({ empresas: repos.empresas, trabajadores: repos.trabajadores, sesiones: repos.sesiones, ahora }),
    cursos: createCursosService({ cursos: repos.cursos, progreso }),
    progreso,
  };
}
