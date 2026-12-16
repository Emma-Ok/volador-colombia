/** Tablero de contratistas del panel: filas, semáforo y alertas. */
import {
  type AlertaVencimiento,
  type ColumnaContratista,
  type ContratistaFila,
  REGLAS_CONTRATISTAS,
  type RequisitoContratista,
  type Semaforo,
} from '@volador/shared';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import type { ContratistaBase } from '../puertos/contratistas.ts';
import { diasEntre } from '../dominio/certificados.ts';
import {
  aCertificadoIngreso,
  combinarSemaforos,
  documentosPendientes,
  estadoContratista,
  semaforoRequisito,
} from '../dominio/contratistas.ts';
import { calcularRequisitos, dosisAtrasadas, type DosisAtrasada } from '../dominio/vacunas.ts';
import type { ContextoAdminContratistas } from './adminContratistas.ts';
import { ahoraHoy, clavesDe, COLUMNA_DE, type Contexto } from './adminContratistasComun.ts';

/** Filas del tablero de contratistas (semáforo por requisito) y alertas de vencimiento. */
export async function filasContratistas(
  ctx: ContextoAdminContratistas,
  admin: AdminSesionActiva,
  info: Contexto | null,
): Promise<{ filas: ContratistaFila[]; alertas: AlertaVencimiento[] }> {
  const { deps, contratistas, programas, ahora } = ctx;
  const hoy = ahoraHoy(ahora);
  const formatoIds = [...new Set(info?.formatosRequeridos.map((f) => f.formatoId))];
  const [personas, registros, progreso, certs, respuestas, clases, config, dosis] = await Promise.all([
    contratistas.listContratistasEmpresa(admin.empresaId),
    contratistas.listRequisitosEmpresa(admin.empresaId),
    // La evaluación en cualquier versión (misma clave) y los certificados de todas las versiones.
    info?.evaluacionActividadId ? programas.listProgresoDeClaves(clavesDe(info, [info.evaluacionActividadId])) : Promise.resolve([]),
    contratistas.listCertificadosContratistas(admin.empresaId),
    contratistas.listFormatosEnviados(formatoIds),
    contratistas.listClasesRiesgoEmpresa(admin.empresaId),
    deps.vacunas.config(admin.empresaId),
    deps.vacunas.listDosisEmpresa(admin.empresaId),
  ]);
  const completadas = progreso.filter((p) => p.estado === 'completada');
  const requisitos = info?.requisitos ?? [];
  const reglas = [...(info?.reglas.values() ?? [])];
  const alertas: AlertaVencimiento[] = [];

  const filasCalculadas = personas.map((p: ContratistaBase): ContratistaFila => {
    const suyas = <T extends { readonly trabajadorId: string }>(filas: readonly T[]) => filas.filter((f) => f.trabajadorId === p.id);
    const calculados = calcularRequisitos(reglas, suyas(registros), suyas(dosis), config, ahora());
    const propios = new Map(calculados.registros.map((r) => [r.requisito, r]));
    const induccion = completadas.some((c) => c.trabajadorId === p.id && c.actividadId === info?.evaluacionActividadId);
    // Formatos enviados: las respuestas (inmutables), no la materialización del programa.
    const enviados = new Set(respuestas.filter((r) => r.trabajadorId === p.id).map((r) => r.formatoId)).size;
    const formatosCompletos = enviados >= formatoIds.length;
    const cert = aCertificadoIngreso(certs.find((c) => c.trabajadorId === p.id) ?? null, hoy);
    const semaforo = semaforoDe(induccion, formatosCompletos, requisitos, propios, hoy);
    alertas.push(...alertasDe(p, cert?.revocado ? null : (cert?.venceEl ?? null), propios, hoy));
    alertas.push(...alertaVacunas(p, dosisAtrasadas(calculados, config.margenDias), hoy));
    return {
      id: p.id,
      nombre: p.nombre,
      cedula: p.cedula,
      cargo: p.cargo,
      empresaContratista: p.empresaContratista,
      estado: estadoContratista({ certificado: cert, induccion, formatosCompletos, requisitos, registros: propios, hoy }),
      semaforo,
      novedades: [...propios.values()].filter((r) => r.estado === 'no_posee' && r.novedadAceptadaAt === null).length,
      formatos: { enviados, total: formatoIds.length },
      certificado: cert,
      seguridadSocialVence: venceDe(propios, 'seguridad_social'),
      claseRiesgo: clases.get(p.id) ?? null,
      documentosPendientes: documentosPendientes(requisitos, propios, hoy).length,
    };
  });
  alertas.sort((a, b) => a.dias - b.dias);
  return { filas: filasCalculadas, alertas };
}

type Registros = Parameters<typeof estadoContratista>[0]['registros'];

/** Semáforo por columna: inducción y formatos, y cada requisito (las vacunas se combinan en una columna). */
function semaforoDe(
  induccion: boolean,
  formatosCompletos: boolean,
  requisitos: readonly RequisitoContratista[],
  propios: Registros,
  hoy: string,
): Record<ColumnaContratista, Semaforo> {
  const semaforo: Record<ColumnaContratista, Semaforo> = {
    induccion: induccion ? 'ok' : 'pendiente',
    formatos: formatosCompletos ? 'ok' : 'pendiente',
    cedula: 'pendiente',
    seguridad_social: 'pendiente',
    arl_afiliacion: 'pendiente',
    aptitud_medica: 'pendiente',
    entrega_epp: 'pendiente',
    induccion_empresa: 'pendiente',
    vacunas: 'pendiente',
  };
  const porColumna = new Map<ColumnaContratista, Semaforo[]>();
  for (const r of requisitos) {
    const col = COLUMNA_DE[r];
    porColumna.set(col, [...(porColumna.get(col) ?? []), semaforoRequisito(propios.get(r), hoy)]);
  }
  for (const [col, valores] of porColumna) semaforo[col] = combinarSemaforos(valores);
  return semaforo;
}

/** Documentos con fecha de vencimiento que entran a las alertas. */
const DOCUMENTOS_CON_ALERTA = ['seguridad_social', 'arl_afiliacion', 'aptitud_medica'] as const;

/** Último día de vigencia del documento (`null` si no tiene o declaró que no lo posee). */
function venceDe(propios: Registros, requisito: RequisitoContratista): string | null {
  const registro = propios.get(requisito);
  return registro && registro.estado !== 'no_posee' ? registro.fechaVigencia : null;
}

/** Alertas de vencimiento próximo (≤ `diasAlerta`) del certificado de ingreso (no revocado) y de los documentos. */
function alertasDe(
  p: { readonly id: string; readonly nombre: string },
  certificadoVence: string | null,
  propios: Registros,
  hoy: string,
): AlertaVencimiento[] {
  const fechas = [['certificado', certificadoVence] as const, ...DOCUMENTOS_CON_ALERTA.map((r) => [r, venceDe(propios, r)] as const)];
  return fechas.flatMap(([tipo, venceEl]) => {
    if (!venceEl) return [];
    const dias = diasEntre(hoy, venceEl);
    return dias <= REGLAS_CONTRATISTAS.diasAlerta ? [{ trabajadorId: p.id, nombre: p.nombre, tipo, venceEl, dias }] : [];
  });
}

/** Una por persona, la dosis más atrasada. Sin decir cuál vacuna: la lista también la ve el rol consulta. */
function alertaVacunas(
  p: { readonly id: string; readonly nombre: string },
  atrasadas: readonly DosisAtrasada[],
  hoy: string,
): AlertaVencimiento[] {
  const [primera] = atrasadas.map((d) => d.limite).sort((a, b) => a.localeCompare(b));
  if (primera === undefined) return [];
  return [{ trabajadorId: p.id, nombre: p.nombre, tipo: 'vacuna_atrasada', venceEl: primera, dias: diasEntre(hoy, primera) }];
}
