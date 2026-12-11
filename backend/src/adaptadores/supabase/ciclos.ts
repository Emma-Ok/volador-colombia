import type { Db } from './cliente.ts';
import { fallo } from './comun.ts';

/** Ciclo actual de la persona (0032) y desde cuál cuentan sus formatos firmados. */
export interface CicloPersona {
  readonly ciclo: number;
  readonly cicloFormatos: number;
}

export type CicloDe = (trabajadorId: string) => Promise<CicloPersona>;

/**
 * Lector del ciclo actual (`trabajadores.ciclo`). Los repositorios del recorrido leen y escriben SOLO la evidencia de
 * ese ciclo: así lo del año pasado se conserva sin contar en la reinducción. Los repositorios se crean por petición
 * (`createApp`), de modo que recordar la lectura evita repetirla sin quedar desactualizada.
 */
export function crearCicloDe(db: Db): CicloDe {
  const leidos = new Map<string, Promise<CicloPersona>>();
  async function leer(trabajadorId: string): Promise<CicloPersona> {
    const { data, error } = await db.from('trabajadores').select('ciclo, ciclo_formatos').eq('id', trabajadorId).maybeSingle();
    if (error) fallo('ciclos.cicloDe', error);
    return { ciclo: data?.ciclo ?? 1, cicloFormatos: data?.ciclo_formatos ?? 1 };
  }
  return (trabajadorId) => {
    const previo = leidos.get(trabajadorId);
    if (previo) return previo;
    const lectura = leer(trabajadorId);
    leidos.set(trabajadorId, lectura);
    return lectura;
  };
}
