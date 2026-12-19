import type { IdentificacionResumen } from '@volador/shared';
import type { IdentificacionGuardada, IdentificacionConTrabajador } from '../puertos/peligros.ts';
import { CATEGORIAS_PELIGRO, NIVELES_PELIGRO, type CategoriaPeligro, type ConsolidadoPeligros, type NivelPeligro } from '@volador/shared';

/** Vista de una identificación guardada (trabajador y admin). */
export function aIdentificacionResumen(identificacion: IdentificacionGuardada): IdentificacionResumen {
  return {
    area: identificacion.area,
    actividad: identificacion.actividad,
    observaciones: identificacion.observaciones,
    fecha: identificacion.createdAt,
    ...(identificacion.respuestas ? { respuestas: identificacion.respuestas, datosPersona: identificacion.datosPersona } : {}),
    items: identificacion.items.map((i) => ({
      peligroId: i.peligroId,
      categoria: i.categoria,
      peligro: i.peligro,
      descripcion: i.descripcion,
      nivelPercibido: i.nivelPercibido,
      controlSugerido: i.controlSugerido,
    })),
  };
}

const PESO_NIVEL: Record<NivelPeligro, number> = { bajo: 1, medio: 2, alto: 3 };

/** El más reportado; en empate, el más alto (criterio conservador para la matriz). */
export function nivelPredominante(niveles: Readonly<Record<NivelPeligro, number>>): NivelPeligro {
  return [...NIVELES_PELIGRO].sort((a, b) => niveles[b] - niveles[a] || PESO_NIVEL[b] - PESO_NIVEL[a])[0] ?? 'bajo';
}

/** Consolidado por categoría (orden GTC 45) y peligro (más reportado primero), y la lista de reportes. */
export function consolidarPeligros(identificaciones: readonly IdentificacionConTrabajador[]): Omit<ConsolidadoPeligros, 'curso'> {
  const porPeligro = new Map<
    string,
    { categoria: CategoriaPeligro; nombre: string; conteo: number; niveles: Record<NivelPeligro, number> }
  >();
  for (const identificacion of identificaciones) {
    for (const item of identificacion.items) {
      const actual = porPeligro.get(item.peligroId) ?? {
        categoria: item.categoria,
        nombre: item.peligro,
        conteo: 0,
        niveles: { bajo: 0, medio: 0, alto: 0 },
      };
      actual.conteo++;
      actual.niveles[item.nivelPercibido]++;
      porPeligro.set(item.peligroId, actual);
    }
  }
  const categorias = CATEGORIAS_PELIGRO.map((categoria) => {
    const peligros = [...porPeligro.entries()]
      .filter(([, p]) => p.categoria === categoria)
      .map(([peligroId, p]) => ({
        peligroId,
        nombre: p.nombre,
        conteo: p.conteo,
        niveles: p.niveles,
        nivelPredominante: nivelPredominante(p.niveles),
      }))
      .sort((a, b) => b.conteo - a.conteo || a.nombre.localeCompare(b.nombre, 'es'));
    return { categoria, total: peligros.reduce((suma, p) => suma + p.conteo, 0), peligros };
  }).filter((c) => c.total > 0);

  return {
    totalReportes: identificaciones.length,
    categorias,
    reportes: identificaciones.map((i) => ({
      trabajadorId: i.trabajadorId,
      nombre: i.trabajador.nombre,
      cedula: i.trabajador.cedula,
      cargo: i.trabajador.cargo,
      area: i.area,
      actividad: i.actividad,
      fecha: i.createdAt,
      peligros: i.items.length,
      nivelMaximo: i.items.reduce<NivelPeligro>(
        (max, item) => (PESO_NIVEL[item.nivelPercibido] > PESO_NIVEL[max] ? item.nivelPercibido : max),
        'bajo',
      ),
    })),
  };
}
