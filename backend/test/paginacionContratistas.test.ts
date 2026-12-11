import { describe, expect, it } from 'vitest';
import type { Db } from '../src/adaptadores/supabase/cliente.ts';
import { createSupabaseRepositories } from '../src/adaptadores/supabase/index.ts';

/**
 * Lecturas de toda la empresa del panel de contratistas: PostgREST corta cada respuesta en `max_rows` (1000 por
 * defecto), así que se piden por páginas con `.order().range()`. Un doble mínimo del cliente sirve cada tabla por
 * rangos y registra la consulta.
 */

interface Consulta {
  readonly tabla: string;
  select: string;
  readonly filtros: string[];
  readonly orden: string[];
  readonly rangos: [number, number][];
}

function clienteFalso(filas: Readonly<Record<string, readonly unknown[]>>) {
  const consultas: Consulta[] = [];
  const db = {
    from(tabla: string) {
      const consulta: Consulta = { tabla, select: '', filtros: [], orden: [], rangos: [] };
      consultas.push(consulta);
      const builder = {
        select(columnas: string) {
          consulta.select = columnas;
          return builder;
        },
        eq(columna: string, valor: unknown) {
          consulta.filtros.push(`${columna}=${String(valor)}`);
          return builder;
        },
        in(columna: string, valores: readonly unknown[]) {
          consulta.filtros.push(`${columna} in ${valores.length}`);
          return builder;
        },
        is(columna: string, valor: unknown) {
          consulta.filtros.push(`${columna} is ${String(valor)}`);
          return builder;
        },
        order(columna: string) {
          consulta.orden.push(columna);
          return builder;
        },
        range(desde: number, hasta: number) {
          consulta.rangos.push([desde, hasta]);
          return Promise.resolve({ data: (filas[tabla] ?? []).slice(desde, hasta + 1), error: null });
        },
      };
      return builder;
    },
  };
  // Solo se ejercen las lecturas del panel de contratistas (el resto del cliente no se usa).
  const repos = createSupabaseRepositories(db as unknown as Db, () => db as unknown as Db);
  /** Cada página es una consulta nueva (`db.from`): los rangos pedidos, en orden. */
  const rangos = () => consultas.flatMap((c) => c.rangos);
  return { repos, consultas, rangos };
}

const N = 2_345; // más de dos páginas de 1000
const contratistas = Array.from({ length: N }, (_, i) => ({
  id: `t${i}`,
  cedula: `${7_000_000_000 + i}`,
  nombre: `Persona ${i}`,
  cargo: 'Ayudante',
  empresas_contratistas: null,
}));
const requisitos = Array.from({ length: N }, (_, i) => ({
  trabajador_id: `t${i}`,
  requisito: 'cedula',
  estado: 'enviado',
  fecha_vigencia: null,
  no_posee_motivo: null,
  novedad_at: null,
  novedad_aceptada_at: null,
  rechazo_motivo: null,
  revisado_at: null,
  enviado_at: '2026-12-06T15:00:00.000Z',
  updated_at: '2026-12-06T15:00:00.000Z',
}));
const respuestas = Array.from({ length: N }, (_, i) => ({ trabajador_id: `t${i}`, formato_id: 'f1' }));

describe('panel de contratistas: lecturas paginadas', () => {
  it('listContratistasEmpresa trae todas las páginas, con orden total (nombre, id)', async () => {
    const { repos, consultas, rangos } = clienteFalso({ trabajadores: contratistas });
    const lista = await repos.contratistas.listContratistasEmpresa('e1');
    expect(lista).toHaveLength(N);
    const [c] = consultas;
    expect(rangos()).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
    expect(c?.orden).toEqual(['nombre', 'id']);
    expect(c?.filtros).toEqual(['empresa_id=e1', 'tipo=Contratista', 'vigente=true']);
  });

  it('listRequisitosEmpresa trae todas las páginas ordenadas por id', async () => {
    const { repos, consultas, rangos } = clienteFalso({ contratista_requisitos: requisitos });
    expect(await repos.contratistas.listRequisitosEmpresa('e1')).toHaveLength(N);
    expect(consultas[0]?.orden).toEqual(['id']);
    expect(rangos()).toHaveLength(3);
  });

  it('listFormatosEnviados: todas las páginas y solo respuestas de contratistas', async () => {
    const { repos, consultas, rangos } = clienteFalso({ formatos_respuestas: respuestas });
    expect(await repos.contratistas.listFormatosEnviados(['f1', 'f2'])).toHaveLength(N);
    const [c] = consultas;
    expect(c?.select).toContain('trabajadores!inner(tipo)');
    expect(c?.filtros).toEqual(['formato_id in 2', 'trabajadores.tipo=Contratista']);
    expect(c?.orden).toEqual(['id']);
    expect(rangos()).toHaveLength(3);
  });

  it('una página exacta de 1000 pide una más (vacía) y se detiene', async () => {
    const { repos, rangos } = clienteFalso({ trabajadores: contratistas.slice(0, 1000) });
    expect(await repos.contratistas.listContratistasEmpresa('e1')).toHaveLength(1000);
    expect(rangos()).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });
});
