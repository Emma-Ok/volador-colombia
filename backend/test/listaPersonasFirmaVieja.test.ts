import { describe, expect, it } from 'vitest';
import type { Db } from '../src/adaptadores/supabase/cliente.ts';
import { consultasAdminRepository } from '../src/adaptadores/supabase/admin.ts';
import { EMPRESA } from './fakes.ts';

/**
 * Despliegue sin corte (0041): `admin_listar_personas_ciclo` ganó `p_induccion`, con valor por defecto en la base. El Worker
 * que sigue en QA mientras corre la migración llama sin ese parámetro, y el nuevo solo lo envía si se filtra por inducción.
 */
function clienteQueRegistra() {
  const llamadas: { nombre: string; params: Record<string, unknown> }[] = [];
  const db = {
    rpc(nombre: string, params: Record<string, unknown>) {
      llamadas.push({ nombre, params });
      return Promise.resolve({ data: [], error: null });
    },
  } as unknown as Db;
  return { db, llamadas };
}

const CONSULTA = { empresaId: EMPRESA.id, programas: { trabajador: null, contratista: null } } as const;

describe('lista del panel: compatibilidad con la firma anterior', () => {
  it('sin filtrar por inducción, la llamada es la de antes: ningún parámetro nuevo', async () => {
    const { db, llamadas } = clienteQueRegistra();
    await consultasAdminRepository(db).listar({ ...CONSULTA, buscar: 'ana', estado: 'en_progreso' });
    expect(llamadas).toHaveLength(1);
    expect(Object.keys(llamadas[0]?.params ?? {}).sort()).toEqual(
      ['p_buscar', 'p_empresa_id', 'p_estado', 'p_limite', 'p_offset', 'p_programa_contratistas', 'p_programa_trabajadores'].sort(),
    );
  });

  it('con el filtro de inducción envía `p_induccion`', async () => {
    const { db, llamadas } = clienteQueRegistra();
    await consultasAdminRepository(db).listar({ ...CONSULTA, induccion: 'pendiente' });
    expect(llamadas[0]?.params['p_induccion']).toBe('pendiente');
  });
});
