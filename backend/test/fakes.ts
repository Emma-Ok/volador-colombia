import type { Curso, RegistroProgreso, Repositories, Trabajador } from '../src/repositories/types.ts';

export const EMPRESA = { id: '11111111-1111-4111-8111-111111111111', nombre: 'Volador Colombia SAS' } as const;
export const OTRA_EMPRESA_ID = '99999999-9999-4999-8999-999999999999';
export const CODIGO = 'VOLADOR';
export const CEDULA = '123456789';
export const TRABAJADOR: Trabajador & { readonly cedula: string } = {
  id: '22222222-2222-4222-8222-222222222222',
  empresaId: EMPRESA.id,
  nombre: 'Andrés Felipe Castañeda',
  cedula: CEDULA,
};
const TRABAJADORES = [TRABAJADOR];

export const CURSO: Curso = {
  id: '33333333-3333-4333-8333-333333333333',
  empresaId: EMPRESA.id,
  titulo: 'Tu trabajo tiene riesgos.',
  subtitulo: 'Tu voz puede evitar el próximo accidente.',
  videoUrl: 'https://media.w3.org/2010/05/sintel/trailer.mp4',
  duracionSeg: 100,
  porcentajeMinimo: 95,
};

/** Reloj controlable para las pruebas. */
export function relojEn(iso: string) {
  let actual = new Date(iso);
  return {
    ahora: () => new Date(actual),
    avanzar(segundos: number) {
      actual = new Date(actual.getTime() + segundos * 1000);
    },
  };
}

/** Repositorios en memoria con el mismo contrato que los de Supabase. */
export function crearRepositoriosEnMemoria(ahora: () => Date, cursos: readonly Curso[] = [CURSO]) {
  const sesiones = new Map<string, { trabajadorId: string; expiresAt: string }>();
  const progresos = new Map<string, RegistroProgreso>();
  let secuencia = 0;

  const repos: Repositories = {
    empresas: {
      async findByCodigoAcceso(codigo) {
        return codigo === CODIGO ? { id: EMPRESA.id, nombre: EMPRESA.nombre } : null;
      },
    },
    trabajadores: {
      async findByEmpresaYCedula(empresaId, cedula) {
        const t = TRABAJADORES.find((x) => x.empresaId === empresaId && x.cedula === cedula);
        return t ? { id: t.id, empresaId: t.empresaId, nombre: t.nombre } : null;
      },
    },
    sesiones: {
      async create({ trabajadorId, tokenHash, expiresAt }) {
        sesiones.set(tokenHash, { trabajadorId, expiresAt });
      },
      async findActivaPorHash(tokenHash, momento) {
        const s = sesiones.get(tokenHash);
        const t = s && TRABAJADORES.find((x) => x.id === s.trabajadorId);
        if (!s || !t || s.expiresAt <= momento) return null;
        return { trabajadorId: t.id, empresaId: t.empresaId, nombre: t.nombre };
      },
      async deleteByHash(tokenHash) {
        sesiones.delete(tokenHash);
      },
      async deleteVencidas(trabajadorId, momento) {
        for (const [hash, s] of sesiones) if (s.trabajadorId === trabajadorId && s.expiresAt <= momento) sesiones.delete(hash);
      },
    },
    cursos: {
      async findActivoDeEmpresa(cursoId, empresaId) {
        return cursos.find((c) => c.id === cursoId && c.empresaId === empresaId) ?? null;
      },
      async listActivosDeEmpresa(empresaId) {
        return cursos.filter((c) => c.empresaId === empresaId);
      },
    },
    progreso: {
      async find(trabajadorId, cursoId) {
        return progresos.get(`${trabajadorId}:${cursoId}`) ?? null;
      },
      async ensure(trabajadorId, cursoId) {
        const clave = `${trabajadorId}:${cursoId}`;
        const existente = progresos.get(clave);
        if (existente) return existente;
        const nuevo: RegistroProgreso = {
          id: `progreso-${++secuencia}`,
          trabajadorId,
          cursoId,
          segundosVistos: 0,
          maxPosicion: 0,
          porcentaje: 0,
          completadoAt: null,
          updatedAt: ahora().toISOString(),
        };
        progresos.set(clave, nuevo);
        return nuevo;
      },
      async updateSiNoCambio(id, versionLeida, cambios) {
        const [clave, actual] = [...progresos].find(([, p]) => p.id === id) ?? [];
        if (!clave || !actual || actual.updatedAt !== versionLeida) return null;
        const actualizado: RegistroProgreso = { ...actual, ...cambios };
        progresos.set(clave, actualizado);
        return actualizado;
      },
    },
  };

  return { repos, sesiones, progresos };
}
