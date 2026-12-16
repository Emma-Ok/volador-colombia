/** Vacunas del contratista (0037): el estado de cada una sale de sus dosis, nunca de lo guardado en el requisito. */
import {
  ESQUEMA_VACUNAS_POR_DEFECTO,
  MARGEN_VACUNA_POR_DEFECTO,
  calcularVacuna,
  vacunaCumple,
  type ConfigVacunas,
  type DosisVacuna,
  type EstadoRequisito,
  type ReglaRequisito,
  type RequisitoContratista,
  type VacunaContratista,
  type VacunaId,
} from '@volador/shared';
import type { AvisoNuevo } from '../puertos/avisos.ts';
import type { RequisitoRegistro } from '../puertos/contratistas.ts';
import type { DosisRegistrada } from '../puertos/vacunas.ts';
import { esVacuna, sumarDias } from './contratistas.ts';
import { fechaCorta } from './tareas.ts';

export const CONFIG_VACUNAS_POR_DEFECTO: ConfigVacunas = {
  esquema: {
    vacuna_tetano: [...ESQUEMA_VACUNAS_POR_DEFECTO.vacuna_tetano],
    vacuna_fiebre_amarilla: [...ESQUEMA_VACUNAS_POR_DEFECTO.vacuna_fiebre_amarilla],
  },
  margenDias: MARGEN_VACUNA_POR_DEFECTO,
};

const NOMBRES_VACUNA: Readonly<Record<VacunaId, string>> = {
  vacuna_tetano: 'tétano',
  vacuna_fiebre_amarilla: 'fiebre amarilla',
};

/** Estado de una vacuna para el programa y el certificado, que miden requisitos. */
function estadoRequisito(vacuna: VacunaContratista): EstadoRequisito {
  if (vacunaCumple(vacuna.estado)) return 'aprobado';
  if (vacuna.estado === 'rechazada') return 'rechazado';
  // Atrasada o sin la primera dosis: le toca al contratista.
  return vacuna.estado === 'por_revisar' ? 'enviado' : 'pendiente';
}

export function cambiosDeVacuna(vacuna: VacunaContratista): { estado: EstadoRequisito; rechazoMotivo: string | null } {
  const estado = estadoRequisito(vacuna);
  const rechazada = vacuna.dosis.find((d) => d.estado === 'rechazada');
  return { estado, rechazoMotivo: estado === 'rechazado' ? (rechazada?.motivo ?? null) : null };
}

function vacunaDe(
  vacuna: VacunaId,
  dosisDelPrograma: number | null,
  dosis: readonly DosisRegistrada[],
  config: ConfigVacunas,
  ahora: Date,
): VacunaContratista {
  const dias = config.esquema[vacuna];
  // Si la versión del programa fija cuántas dosis pide, manda ella; los días siempre salen del esquema.
  const diasDesdeAnterior = Array.from({ length: dosisDelPrograma ?? dias.length }, (_, i) => dias[i] ?? null);
  const propias = dosis.filter((d) => d.vacuna === vacuna);
  const revisiones = propias.flatMap((d) => (d.revision ? [{ archivoId: d.archivoId, ...d.revision }] : []));
  return calcularVacuna({ vacuna, diasDesdeAnterior }, propias, revisiones, ahora, config.margenDias);
}

export interface RequisitosCalculados {
  /** Los registros de lo que pide el programa, con el estado de cada vacuna calculado. */
  readonly registros: readonly RequisitoRegistro[];
  readonly vacunas: ReadonlyMap<RequisitoContratista, VacunaContratista>;
}

/** Registro de la vacuna con su estado calculado; "No poseo" se respeta hasta que cargue una dosis. */
function registroCalculado(
  registro: RequisitoRegistro | undefined,
  requisito: VacunaId,
  vacuna: VacunaContratista,
  dosis: readonly DosisRegistrada[],
): RequisitoRegistro[] {
  if (registro?.estado === 'no_posee') return [registro];
  const ultima = dosis.find((d) => d.vacuna === requisito);
  const base = registro ?? (ultima && registroDeDosis(requisito, ultima));
  return base ? [{ ...base, ...cambiosDeVacuna(vacuna), fechaVigencia: null }] : [];
}

/** El archivo se guardó pero no su requisito (la petición se cortó en medio): cuenta igual. */
function registroDeDosis(requisito: VacunaId, d: DosisRegistrada): RequisitoRegistro {
  return {
    trabajadorId: d.trabajadorId,
    requisito,
    estado: 'pendiente',
    fechaVigencia: null,
    noPoseeMotivo: null,
    novedadAt: null,
    novedadAceptadaAt: null,
    rechazoMotivo: null,
    revisadoAt: null,
    enviadoAt: d.subidoAt,
    updatedAt: d.subidoAt,
  };
}

/** `registros` y `dosis` (del más reciente al más antiguo), de una sola persona. */
export function calcularRequisitos(
  reglas: readonly ReglaRequisito[],
  registros: readonly RequisitoRegistro[],
  dosis: readonly DosisRegistrada[],
  config: ConfigVacunas,
  ahora: Date,
): RequisitosCalculados {
  const vacunas = new Map<RequisitoContratista, VacunaContratista>();
  const calculados: RequisitoRegistro[] = [];
  for (const { requisito, dosis: delPrograma } of reglas) {
    if (!esVacuna(requisito)) continue;
    const vacuna = vacunaDe(requisito, delPrograma, dosis, config, ahora);
    vacunas.set(requisito, vacuna);
    const registro = registros.find((r) => r.requisito === requisito);
    calculados.push(...registroCalculado(registro, requisito, vacuna, dosis));
  }
  // Un requisito que ya no se pide (hepatitis B, 0038) no cuenta como novedad ni como pendiente de revisión.
  const documentos = new Set<RequisitoContratista>(reglas.map((r) => r.requisito).filter((r) => !esVacuna(r)));
  return { registros: [...registros.filter((r) => documentos.has(r.requisito)), ...calculados], vacunas };
}

/** Para el contratista: las advertencias son para quien revisa. */
export function sinAdvertencias(vacuna: VacunaContratista): VacunaContratista {
  return { ...vacuna, dosis: vacuna.dosis.map((d) => ({ ...d, advertencias: [] })) };
}

/** Para el rol consulta: solo los estados, sin fechas, archivos ni motivos (dato de salud). */
export function soloEstadoVacuna({ vacuna, estado, dosis }: VacunaContratista): VacunaContratista {
  const vacia = { archivoId: null, fechaAplicacion: null, fechaEstimada: null, motivo: null, advertencias: [] };
  return { vacuna, estado, dosis: dosis.map((d) => ({ dosis: d.dosis, estado: d.estado, ...vacia })) };
}

export interface DosisAtrasada {
  readonly requisito: VacunaId;
  readonly dosis: number;
  readonly fechaEstimada: string;
  /** Último día del margen, `aaaa-mm-dd`. */
  readonly limite: string;
}

/** Dosis atrasadas de una persona (una vacuna con la novedad "No poseo" no cuenta). */
export function dosisAtrasadas({ registros, vacunas }: RequisitosCalculados, margenDias: number): DosisAtrasada[] {
  const noPosee = new Set(registros.filter((r) => r.estado === 'no_posee').map((r) => r.requisito));
  return [...vacunas].flatMap(([requisito, vacuna]) => {
    if (!esVacuna(requisito) || noPosee.has(requisito)) return [];
    return vacuna.dosis.flatMap(({ dosis, estado, fechaEstimada }: DosisVacuna) =>
      estado === 'atrasada' && fechaEstimada !== null
        ? [{ requisito, dosis, fechaEstimada, limite: sumarDias(fechaEstimada, margenDias) }]
        : [],
    );
  });
}

interface Destinatario {
  readonly empresaId: string;
  readonly trabajadorId: string;
  /** Día de Bogotá. */
  readonly dia: string;
}

/** Uno por dosis: la clave no lleva fecha, así la tarea diaria no lo repite. */
export function avisoAtrasada(a: Destinatario, d: DosisAtrasada): AvisoNuevo {
  return {
    ...a,
    evento: 'vacuna_atrasada',
    clave: `vacuna_atrasada:${d.requisito}:${d.dosis}`,
    titulo: 'Tienes una dosis de vacuna atrasada',
    mensaje: `Te toca la dosis ${d.dosis} de ${NOMBRES_VACUNA[d.requisito]} desde ${fechaCorta(d.fechaEstimada)}. Cuando te la apliquen, carga el carné.`,
    enlace: '/contratistas',
  };
}

/** Uno por archivo rechazado. */
export function avisoRechazada(
  a: Destinatario,
  d: { readonly archivoId: string; readonly requisito: VacunaId; readonly dosis: number; readonly motivo: string },
): AvisoNuevo {
  return {
    ...a,
    evento: 'vacuna_dosis_rechazada',
    clave: `vacuna_dosis_rechazada:${d.archivoId}`,
    titulo: 'Debes volver a cargar una dosis de vacuna',
    mensaje: `El responsable SST rechazó la dosis ${d.dosis} de ${NOMBRES_VACUNA[d.requisito]}. Motivo: ${d.motivo}`,
    enlace: '/contratistas',
  };
}
