import { audienciaDeTipo, calcularFechaLimite, diaBogota, estadoPlazo, fechaDeIso, isoDeFecha } from '@volador/shared';
import type { Audiencia, ConfigPlazoCapacitacion } from '@volador/shared';
import type { TrabajadorCertificado } from '../src/puertos/certificados.ts';
import type { ConfigPlazoGuardada, PlazoCapacitacionRepository } from '../src/puertos/plazoCapacitacion.ts';
import type { PlazoPendiente } from '../src/puertos/tareas.ts';
import type { CiclosEnMemoria } from './fakesCiclos.ts';
import type { AvancePersona, AvisoGuardado } from './fakesTareas.ts';

interface Fuentes {
  readonly ahora: () => Date;
  readonly trabajadores: readonly TrabajadorCertificado[];
  readonly situaciones: { readonly vigente: (id: string) => boolean };
  readonly ciclos: CiclosEnMemoria;
  /** `trabajador:audiencia[#ciclo]` → programa. */
  readonly inscripciones: ReadonlyMap<string, string>;
  readonly avanceDe: (t: TrabajadorCertificado) => AvancePersona;
  /** Los avisos de la bandeja (se crean después que este doble). */
  readonly avisos: () => readonly AvisoGuardado[];
}

/** Doble del plazo de la capacitación (0033): las mismas condiciones que `plazo_personas` y `tareas_plazos`. */
export function crearPlazoCapacitacionEnMemoria(fuentes: Fuentes) {
  const { ahora, trabajadores, situaciones, ciclos, inscripciones, avanceDe } = fuentes;
  const configs = new Map<string, ConfigPlazoGuardada>();
  /** `programa_inscripciones.fecha_limite`, por la misma clave de la inscripción. */
  const fechas = new Map<string, string | null>();
  const avisoDe = (empresaId: string) => configs.get(empresaId)?.avisoDiasAntes ?? 3;

  /** Lo que hace el trigger al insertar la inscripción. */
  function alInscribir(trabajadorId: string, audiencia: Audiencia): void {
    const clave = ciclos.clave(trabajadorId, audiencia);
    if (fechas.has(clave)) return;
    const empresaId = trabajadores.find((t) => t.id === trabajadorId)?.empresaId ?? '';
    const fecha = calcularFechaLimite(ahora(), configs.get(empresaId)?.diasParaCompletar ?? null);
    fechas.set(clave, fecha && isoDeFecha(fecha));
  }

  /** `plazo_personas`: inscritas en su ciclo actual. */
  function personas(empresaId: string) {
    return trabajadores.flatMap((t) => {
      if (t.empresaId !== empresaId) return [];
      const audiencia = audienciaDeTipo(t.tipo);
      const clave = ciclos.clave(t.id, audiencia);
      if (!inscripciones.has(clave)) return [];
      const fechaLimite = fechas.get(clave) ?? null;
      const completado = !avanceDe(t).faltanObligatorias;
      const estado = estadoPlazo(fechaLimite === null ? null : fechaDeIso(fechaLimite), completado, ahora(), avisoDe(empresaId));
      return [{ t, audiencia, clave, ciclo: ciclos.de(t.id).ciclo, fechaLimite, completado, estado }];
    });
  }
  const vigentes = (empresaId: string) => personas(empresaId).filter((p) => situaciones.vigente(p.t.id));

  const repo: PlazoCapacitacionRepository = {
    async findConfig(empresaId) {
      return configs.get(empresaId) ?? null;
    },
    async guardarConfig(empresaId, config: ConfigPlazoCapacitacion, _adminId, updatedAt) {
      configs.set(empresaId, { ...config, actualizadoEn: updatedAt });
    },
    async contarPendientesSinFecha(empresaId) {
      return vigentes(empresaId).filter((p) => p.estado === 'sin_plazo').length;
    },
    async aplicarPendientes(empresaId, fechaLimite) {
      const pendientes = vigentes(empresaId).filter((p) => p.estado === 'sin_plazo');
      for (const p of pendientes) fechas.set(p.clave, fechaLimite);
      return pendientes.length;
    },
    async dePersona(empresaId, trabajadorId) {
      const p = personas(empresaId).find((x) => x.t.id === trabajadorId);
      return p ? { audiencia: p.audiencia, ciclo: p.ciclo, fechaLimite: p.fechaLimite, completado: p.completado } : null;
    },
    async ampliar(trabajadorId, { audiencia }, fechaLimite) {
      const clave = ciclos.clave(trabajadorId, audiencia);
      if (!inscripciones.has(clave)) return false;
      fechas.set(clave, fechaLimite);
      return true;
    },
    async resumen(empresaId) {
      const lista = vigentes(empresaId);
      return {
        porVencer: lista.filter((p) => p.estado === 'por_vencer').length,
        vencidos: lista.filter((p) => p.estado === 'vencido').length,
      };
    },
  };

  /** `tareas_plazos`: vigentes por vencer o vencidas, sin el aviso de esa inscripción. */
  async function tareasPlazos(empresaId: string, hoy: string): Promise<PlazoPendiente[]> {
    return vigentes(empresaId).flatMap((p) => {
      if ((p.estado !== 'por_vencer' && p.estado !== 'vencido') || !p.fechaLimite) return [];
      const vencido = p.estado === 'vencido';
      const clave = `${vencido ? 'plazo_vencido' : 'plazo_por_vencer'}:${p.audiencia}:${p.ciclo}`;
      if (fuentes.avisos().some((a) => a.trabajadorId === p.t.id && a.clave === clave)) return [];
      return [
        {
          trabajadorId: p.t.id,
          nombre: p.t.nombre,
          sede: null,
          tipo: p.t.tipo ?? null,
          audiencia: p.audiencia,
          ciclo: p.ciclo,
          programa: avanceDe(p.t).programa,
          fechaLimite: p.fechaLimite,
          diasRestantes: Math.round((fechaDeIso(p.fechaLimite).getTime() - fechaDeIso(hoy).getTime()) / 86_400_000),
          vencido,
        },
      ];
    });
  }

  /** Estado del plazo de una persona (filtro `plazo_*` de la lista), o `null` sin inscripción. */
  const estadoDe = (trabajadorId: string, empresaId: string) => personas(empresaId).find((p) => p.t.id === trabajadorId)?.estado ?? null;

  return { repo, tareasPlazos, alInscribir, estadoDe, configs, fechas, hoy: () => diaBogota(ahora()) };
}
