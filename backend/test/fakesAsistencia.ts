import type { EmpresaOrigen } from '@volador/shared';
import type { TrabajadorCertificado } from '../src/puertos/certificados.ts';
import type { AsistenciaNueva, AsistenciaRepository, EmpresasOrigenRepository } from '../src/puertos/asistencia.ts';
import type { ProgramaEmpresa } from '../src/puertos/programa.ts';
import type { CiclosEnMemoria } from './fakesCiclos.ts';
import type { SituacionesEnMemoria } from './fakesSituacion.ts';

interface Preregistro {
  readonly empresaOrigenId?: string;
  readonly empresaOrigenOtro?: string;
  readonly correo?: string;
}

/** Doble en memoria de las asistencias (0034), con las restricciones únicas de la tabla. */
export function crearAsistenciasEnMemoria(fuentes: {
  readonly empresaId: string;
  readonly trabajadores: TrabajadorCertificado[];
  readonly situaciones: SituacionesEnMemoria;
  readonly ciclos: CiclosEnMemoria;
  readonly programas: readonly ProgramaEmpresa[];
  readonly empresaContratistaDe: (trabajadorId: string) => string | null;
  readonly proyecto: () => string;
}) {
  const { trabajadores, situaciones, ciclos, programas } = fuentes;
  const guardadas: (AsistenciaNueva & { id: string; ciclo: number })[] = [];
  const preregistros = new Map<string, Preregistro>();
  const nombres = ['Volador Colombia S.A.S.', 'Kluane', 'Visitante'];
  const empresas: (EmpresaOrigen & { empresaId: string })[] = nombres.map((nombre, i) => ({
    id: `abababab-0000-4000-8000-${String(i + 1).padStart(12, '0')}`,
    empresaId: fuentes.empresaId,
    nombre,
    orden: i + 1,
    activo: true,
  }));

  const aGuardada = (g: (typeof guardadas)[number]) => {
    const programa = programas.find((p) => p.claves[g.actividadId] !== undefined);
    return {
      ...g,
      moduloTitulo: programa?.secciones.flatMap((s) => s.actividades).find((a) => a.id === g.actividadId)?.titulo ?? '',
      programaVersion: programa?.version ?? 1,
      campos: programa?.formularios[g.actividadId]?.campos ?? [],
    };
  };

  const repo: AsistenciaRepository = {
    async findFicha(trabajadorId) {
      const t = trabajadores.find((x) => x.id === trabajadorId);
      if (!t) return null;
      const p = preregistros.get(t.id) ?? {};
      return {
        trabajadorId: t.id,
        empresaId: t.empresaId,
        nombre: t.nombre,
        documento: t.cedula,
        empresa:
          fuentes.empresaContratistaDe(t.id) ?? empresas.find((e) => e.id === p.empresaOrigenId)?.nombre ?? p.empresaOrigenOtro ?? null,
        empresaContratista: fuentes.empresaContratistaDe(t.id),
        empresaOrigenId: p.empresaOrigenId ?? null,
        empresaOrigenOtro: p.empresaOrigenOtro ?? null,
        cargo: t.cargo,
        correo: p.correo ?? null,
        modalidad: null,
        ciclo: ciclos.de(t.id).ciclo,
        proyecto: fuentes.proyecto(),
      };
    },
    async completarFicha(trabajadorId, { cargo, ...cambios }) {
      const i = trabajadores.findIndex((t) => t.id === trabajadorId);
      const t = trabajadores[i];
      const actual = preregistros.get(trabajadorId) ?? {};
      if (!t || (cargo !== undefined && t.cargo) || Object.keys(cambios).some((k) => k in actual)) return false;
      if (cargo !== undefined) trabajadores[i] = { ...t, cargo };
      preregistros.set(trabajadorId, { ...actual, ...cambios });
      return true;
    },
    async corregirFicha(trabajadorId, empresaId, { cargo, correo, empresaOrigenId, empresaOrigenOtro }) {
      const i = trabajadores.findIndex((t) => t.id === trabajadorId && t.empresaId === empresaId);
      const t = trabajadores[i];
      if (!t) return;
      if (cargo !== undefined) trabajadores[i] = { ...t, cargo };
      const actual = preregistros.get(t.id) ?? {};
      const empresa = empresaOrigenId ?? empresaOrigenOtro;
      const { empresaOrigenId: _id, empresaOrigenOtro: _otro, ...sinEmpresa } = actual;
      preregistros.set(t.id, {
        ...(empresa === undefined ? actual : sinEmpresa),
        ...(empresaOrigenId === undefined ? {} : { empresaOrigenId }),
        ...(empresaOrigenOtro === undefined ? {} : { empresaOrigenOtro }),
        ...(correo === undefined ? {} : { correo }),
      });
    },
    async listIntentos(trabajadorId, actividadIds) {
      const { ciclo } = ciclos.de(trabajadorId);
      return guardadas.filter((g) => g.trabajadorId === trabajadorId && g.ciclo === ciclo && actividadIds.includes(g.actividadId));
    },
    async guardar(nueva) {
      const { ciclo } = ciclos.de(nueva.trabajadorId);
      const mismas = guardadas.filter(
        (g) => g.trabajadorId === nueva.trabajadorId && g.actividadId === nueva.actividadId && g.ciclo === ciclo,
      );
      if (mismas.some((g) => g.intento === nueva.intento || (g.valida && nueva.valida))) return 'duplicada';
      const id = crypto.randomUUID();
      guardadas.push({ ...structuredClone(nueva), id, ciclo });
      return { id };
    },
    async listDePersona(trabajadorId) {
      return guardadas
        .filter((g) => g.trabajadorId === trabajadorId)
        .map(aGuardada)
        .reverse();
    },
    async listDeModulo(empresaId, cursoId, desde, hasta) {
      return guardadas
        .filter((g) => g.empresaId === empresaId && g.cursoId === cursoId && g.creadoEn >= desde && g.creadoEn < hasta)
        .filter((g) => !situaciones.esPrueba(g.trabajadorId))
        .map(aGuardada);
    },
  };

  const publica = ({ id, nombre, orden, activo }: EmpresaOrigen): EmpresaOrigen => ({ id, nombre, orden, activo });
  const repetida = (empresaId: string, nombre: string, id?: string) =>
    empresas.some((e) => e.empresaId === empresaId && e.id !== id && e.nombre.toLowerCase() === nombre.toLowerCase());
  const empresasRepo: EmpresasOrigenRepository = {
    async listar(empresaId) {
      return empresas
        .filter((e) => e.empresaId === empresaId)
        .sort((a, b) => a.orden - b.orden)
        .map(publica);
    },
    async crear(empresaId, nombre, orden) {
      if (repetida(empresaId, nombre)) return 'duplicada';
      const nueva = { id: crypto.randomUUID(), empresaId, nombre, orden, activo: true };
      empresas.push(nueva);
      return publica(nueva);
    },
    async actualizar(id, empresaId, cambios) {
      const i = empresas.findIndex((e) => e.id === id && e.empresaId === empresaId);
      const actual = empresas[i];
      if (!actual) return 'ok';
      if (cambios.nombre && repetida(empresaId, cambios.nombre, id)) return 'duplicada';
      empresas[i] = { ...actual, ...cambios };
      return 'ok';
    },
  };

  return { repo, empresasRepo, guardadas, preregistros, empresas };
}
