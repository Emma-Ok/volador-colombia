import type { AvisoTrabajador, TipoTrabajador } from '@volador/shared';
import { PLAZOS_POR_DEFECTO } from '@volador/shared';
import { fechaBogota, diasEntre, venceTras } from '../src/dominio/certificados.ts';
import type { AvisoNuevo, AvisosRepository } from '../src/puertos/avisos.ts';
import type { Certificado, TrabajadorCertificado } from '../src/puertos/certificados.ts';
import type { AjustesPlazos, PlazosRepository } from '../src/puertos/plazos.ts';
import type { TareasRepository } from '../src/puertos/tareas.ts';
import type { CiclosEnMemoria } from './fakesCiclos.ts';
import type { SituacionesEnMemoria } from './fakesSituacion.ts';

/** Avance de una persona en su ciclo actual (lo calcula `fakes.ts` con sus mapas). */
export interface AvancePersona {
  readonly programaId: string | null;
  readonly programa: string;
  readonly completado: boolean;
  readonly faltanObligatorias: boolean;
  readonly ultimoAvance: string;
}

interface Fuentes {
  readonly ahora: () => Date;
  readonly empresas: readonly { readonly id: string }[];
  readonly trabajadores: readonly TrabajadorCertificado[];
  readonly situaciones: Pick<SituacionesEnMemoria, 'vigente'>;
  readonly ciclos: CiclosEnMemoria;
  readonly certificados: readonly Certificado[];
  readonly avanceDe: (t: TrabajadorCertificado) => AvancePersona;
  /** Avance en la inducción (0041); `null` si la persona no está inscrita. */
  readonly avanceInduccionDe: (t: TrabajadorCertificado) => AvancePersona | null;
  readonly inscribir: (trabajadorId: string) => void;
}

export type AvisoGuardado = AvisoNuevo & { readonly id: string; leidoEn: string | null; readonly creadoEn: string };

const sumarDias = (iso: string, dias: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10);

/** Dobles de plazos, avisos y tareas: las mismas condiciones que las funciones SQL de la 0032. */
export function crearTareasEnMemoria(fuentes: Fuentes) {
  const { ahora, empresas, trabajadores, situaciones, ciclos, certificados, avanceDe, avanceInduccionDe, inscribir } = fuentes;
  const ajustes = new Map<string, AjustesPlazos & { actualizadoEn: string }>();
  const avisos: AvisoGuardado[] = [];
  /** `certificado_vencimientos`: el certificado emitido sin fecha no se toca. */
  const vencimientos = new Map<string, string>();
  /** Empresas cuya tarea falla (para probar que las demás siguen). */
  const fallanEmpresas = new Set<string>();

  const conVencimiento = (c: Certificado): Certificado => ({ ...c, venceEl: c.venceEl ?? vencimientos.get(c.id) ?? null });
  const vigentesDe = (empresaId: string) => trabajadores.filter((t) => t.empresaId === empresaId && situaciones.vigente(t.id));
  const tieneAviso = (trabajadorId: string, clave: string) => avisos.some((a) => a.trabajadorId === trabajadorId && a.clave === clave);
  const actualDe = (t: TrabajadorCertificado) => {
    const c = certificados.find(
      (x) => x.trabajadorId === t.id && x.ciclo === ciclos.de(t.id).ciclo && !x.revocado && x.archivadoAt === null,
    );
    return c ? conVencimiento(c) : null;
  };
  const persona = (t: TrabajadorCertificado) => ({ trabajadorId: t.id, nombre: t.nombre, sede: null, tipo: t.tipo as TipoTrabajador });

  const plazosRepo: PlazosRepository = {
    async find(empresaId) {
      return ajustes.get(empresaId) ?? null;
    },
    async guardar(empresaId, nuevos, _adminId, updatedAt) {
      ajustes.set(empresaId, { ...nuevos, actualizadoEn: updatedAt });
    },
  };

  const avisosRepo: AvisosRepository = {
    async crear(nuevos) {
      const creados: string[] = [];
      for (const a of nuevos) {
        if (tieneAviso(a.trabajadorId, a.clave)) continue;
        avisos.push({ ...a, id: crypto.randomUUID(), leidoEn: null, creadoEn: ahora().toISOString() });
        creados.push(a.trabajadorId);
      }
      return creados;
    },
    async listar(trabajadorId, limite) {
      return avisos
        .filter((a) => a.trabajadorId === trabajadorId)
        .reverse()
        .slice(0, limite)
        .map(({ id, evento, titulo, mensaje, enlace, leidoEn, creadoEn }): AvisoTrabajador => ({
          id,
          evento,
          titulo,
          mensaje,
          enlace,
          leidoEn,
          creadoEn,
        }));
    },
    async contarNoLeidos(trabajadorId) {
      return avisos.filter((a) => a.trabajadorId === trabajadorId && a.leidoEn === null).length;
    },
    async marcarLeido(trabajadorId, id, momento) {
      const a = avisos.find((x) => x.id === id && x.trabajadorId === trabajadorId);
      if (!a) return false;
      a.leidoEn ??= momento;
      return true;
    },
    async marcarTodos(trabajadorId, momento) {
      for (const a of avisos) if (a.trabajadorId === trabajadorId) a.leidoEn ??= momento;
    },
  };

  /** `plazos` (0033) lo completa `fakes.ts` con el doble del plazo de la capacitación. */
  const tareasRepo: Omit<TareasRepository, 'plazos'> = {
    async listEmpresas() {
      return empresas.map((e) => e.id);
    },
    async fijarVencimientos() {
      for (const c of certificados) {
        if (c.venceEl === null && !vencimientos.has(c.id)) vencimientos.set(c.id, venceTras(fechaBogota(new Date(c.emitidoAt)), 12));
      }
    },
    async vencimientos(empresaId, hoy, diasAviso) {
      if (fallanEmpresas.has(empresaId)) throw new Error('fallo simulado de la base');
      return vigentesDe(empresaId).flatMap((t) => {
        const c = actualDe(t);
        if (!c?.venceEl || c.venceEl > sumarDias(hoy, diasAviso)) return [];
        const vencido = c.venceEl < hoy;
        if (tieneAviso(t.id, `${vencido ? 'certificado_vencido' : 'certificado_por_vencer'}:${c.id}`)) return [];
        return [{ ...persona(t), certificadoId: c.id, programa: c.datos.curso, venceEl: c.venceEl, vencido }];
      });
    },
    async recordatorios(empresaId, hoy, dias, cadaDias) {
      /** Misma condición de las dos funciones SQL; cada programa mira solo sus propios avisos (clave `…:induccion:…`). */
      const pendiente = (t: TrabajadorCertificado, avance: AvancePersona, deInduccion: boolean) => {
        const sinAvanzar = diasEntre(fechaBogota(new Date(avance.ultimoAvance)), hoy);
        if (avance.completado || !avance.programaId || !avance.faltanObligatorias || sinAvanzar < dias) return [];
        const reciente = avisos.some(
          (a) =>
            a.trabajadorId === t.id &&
            a.evento === 'recordatorio_pendientes' &&
            a.clave.includes(':induccion:') === deInduccion &&
            a.creadoEn > avance.ultimoAvance &&
            a.dia > sumarDias(hoy, -cadaDias),
        );
        if (reciente) return [];
        const base = { ...persona(t), programa: avance.programa, dias: sinAvanzar };
        return [deInduccion ? { ...base, audiencia: 'induccion' as const } : base];
      };
      const vigentes = vigentesDe(empresaId);
      return [
        ...vigentes.flatMap((t) => pendiente(t, avanceDe(t), false)),
        ...vigentes.flatMap((t) => {
          const avance = avanceInduccionDe(t);
          return avance ? pendiente(t, avance, true) : [];
        }),
      ];
    },
    async abrirReinducciones(empresaId, hoy) {
      const vencidos = vigentesDe(empresaId).filter((t) => {
        const vence = t.tipo === 'Trabajador' ? actualDe(t)?.venceEl : null;
        return vence != null && vence < hoy;
      });
      const refirma = (ajustes.get(empresaId) ?? PLAZOS_POR_DEFECTO).refirmarFormatos;
      for (const t of vencidos) {
        const actual = ciclos.de(t.id);
        const ciclo = actual.ciclo + 1;
        ciclos.personas.set(t.id, { ciclo, cicloFormatos: refirma ? ciclo : actual.cicloFormatos });
        inscribir(t.id);
      }
      return vencidos.length;
    },
  };

  return { plazosRepo, avisosRepo, tareasRepo, ajustes, avisos, vencimientos, fallanEmpresas, conVencimiento };
}
