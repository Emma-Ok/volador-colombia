/** CSV de cumplimiento del panel: trabajadores y contratistas, cada uno con las actividades de su programa. */
import type { Actividad, EstadoActividad, EstadoTrabajador, TipoTrabajador } from '@volador/shared';
import { escribirCsv } from '../lib/csv.ts';
import type { FilaCumplimiento } from '../puertos/admin.ts';
import type { ProgramaEmpresa, RegistroActividad } from '../puertos/programa.ts';
import { fechaBogota } from './certificados.ts';

const ETIQUETA_ESTADO: Record<EstadoTrabajador, string> = {
  sin_iniciar: 'Sin iniciar',
  en_progreso: 'En progreso',
  completado: 'Completado',
  vencido: 'Vencido',
};

const ETIQUETA_ACTIVIDAD: Record<Exclude<EstadoActividad['estado'], 'completada'>, string> = {
  pendiente: 'Pendiente',
  en_progreso: 'En progreso',
};

/** Encabezado de la columna de una actividad: "SST-FOR-093 Formato de evaluación". */
export function columnaActividad(actividad: Pick<Actividad, 'codigo' | 'titulo'>): string {
  return actividad.codigo ? `${actividad.codigo} ${actividad.titulo}` : actividad.titulo;
}

/** Programa publicado de un tipo de persona, con sus actividades (columnas) y el avance de quienes lo siguen. */
export interface GrupoCumplimiento {
  readonly tipo: TipoTrabajador;
  readonly programa: Pick<ProgramaEmpresa, 'nombre' | 'proyecto'> | null;
  readonly actividades: readonly Actividad[];
  readonly registros: readonly RegistroActividad[];
}

function indicePorPersona(registros: readonly RegistroActividad[]): Map<string, Map<string, RegistroActividad>> {
  const porPersona = new Map<string, Map<string, RegistroActividad>>();
  for (const r of registros) {
    const propios = porPersona.get(r.trabajadorId) ?? new Map<string, RegistroActividad>();
    propios.set(r.actividadId, r);
    porPersona.set(r.trabajadorId, propios);
  }
  return porPersona;
}

function celdaActividad(r: RegistroActividad | undefined): string {
  if (r?.estado === 'completada' && r.completadaAt) return fechaBogota(new Date(r.completadaAt));
  return ETIQUETA_ACTIVIDAD[r?.estado === 'en_progreso' ? 'en_progreso' : 'pendiente'];
}

const nombreDe = (g: GrupoCumplimiento) => (g.programa ? [g.programa.nombre, g.programa.proyecto].filter(Boolean).join(' · ') : '');

/**
 * Una fila por persona, agrupadas por tipo en el orden de `grupos` (dentro, el orden de la consulta). Columnas: las
 * actividades de cada programa ("Trabajador · …", "Contratista · …"); a cada persona solo se le llenan las de su
 * programa (fecha de completado en Bogotá, "En progreso" o "Pendiente").
 */
export function csvCumplimiento(filas: readonly FilaCumplimiento[], grupos: readonly GrupoCumplimiento[]): string {
  const indices = new Map(grupos.map((g) => [g.tipo, indicePorPersona(g.registros)]));
  const ordenadas = grupos.flatMap((g) => filas.filter((f) => f.tipo === g.tipo).map((f) => ({ f, g })));
  return escribirCsv(
    [
      'Cédula',
      'Nombre',
      'Cargo',
      'Tipo',
      'Empresa',
      'Fecha de registro',
      'Programa',
      'Audiencia',
      'Estado',
      'Actividades completadas',
      ...grupos.flatMap((g) => g.actividades.map((a) => `${g.tipo} · ${columnaActividad(a)}`)),
      '% video',
      'Intentos usados',
      'Mejor puntaje',
      'Identificación de peligros',
      'Código certificado',
      'Fecha certificado',
      'Vence el',
      'Certificado revocado',
    ],
    ordenadas.map(({ f, g: propio }) => {
      const registros = indices.get(propio.tipo)?.get(f.trabajadorId);
      return [
        f.cedula,
        f.nombre,
        f.cargo,
        f.tipo,
        f.empresaContratista,
        fechaBogota(new Date(f.registradoAt)),
        nombreDe(propio),
        propio.tipo === 'Contratista' ? 'contratista' : 'trabajador',
        ETIQUETA_ESTADO[f.estado],
        `${f.actividadesCompletadas}/${f.actividadesTotal}`,
        ...grupos.flatMap((g) => g.actividades.map((a) => (g === propio ? celdaActividad(registros?.get(a.id)) : ''))),
        // Coma decimal, como lo espera Excel en español.
        String(f.porcentajeVideo).replace('.', ','),
        f.intentosUsados,
        f.mejorPuntaje !== null && f.totalPreguntas !== null ? `${f.mejorPuntaje}/${f.totalPreguntas}` : '',
        f.peligros,
        f.certificadoCodigo,
        f.certificadoFecha,
        f.certificadoVenceEl,
        f.certificadoCodigo ? f.certificadoRevocado : '',
      ];
    }),
  );
}
