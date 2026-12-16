/** Detalle de un contratista en el panel. */
import { type ContratistaDetalle, type RequisitoAdmin, type RequisitoContratista, tieneDatosSensibles } from '@volador/shared';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import {
  aCertificadoIngreso,
  aRequisitoEstado,
  documentosPendientes,
  estadoContratista,
  faltantesCertificado,
  NOMBRES_REQUISITO,
  reglaPorDefecto,
} from '../dominio/contratistas.ts';
import { claseRiesgoDe } from '../dominio/soportesContratista.ts';
import { soloEstado } from './adminContratistasSensibles.ts';
import type { ContextoAdminContratistas } from './adminContratistas.ts';
import { requisitosCalculados } from './vacunas.ts';
import { ahoraHoy } from './adminContratistasComun.ts';
import type { RequisitosCalculados } from '../dominio/vacunas.ts';

/** Detalle de un contratista: evaluación, formatos, requisitos con su estado, certificado de ingreso y faltantes. */
export async function detalleContratista(
  ctx: ContextoAdminContratistas,
  admin: AdminSesionActiva,
  trabajadorId: string,
): Promise<ContratistaDetalle> {
  const { deps, contratistas, formatos, correo, ahora, contratistaDe, contexto, aprobadoDe } = ctx;
  const t = await contratistaDe(admin, trabajadorId);
  const info = await contexto(admin.empresaId, t.id);
  const hoy = ahoraHoy(ahora);
  const [situacion, registros, archivos, intentos, enviados, cert, empresaContratista] = await Promise.all([
    deps.situacion.de(admin, t.id),
    contratistas.listRequisitos(t.id),
    contratistas.listArchivos(t.id),
    intentosDe(ctx, t.id, info),
    formatos.listEnviados(t.id),
    certificadoDe(ctx, t.id, info),
    deps.empresasContratistas.findDeTrabajador(t.id),
  ]);
  const reglas = [...(info?.reglas.values() ?? [])];
  const calculados = await requisitosCalculados(deps, { empresaId: admin.empresaId, trabajadorId: t.id }, reglas, registros);
  const porRequisito = new Map(calculados.registros.map((r) => [r.requisito, r]));
  const aprobado = aprobadoDe(intentos);
  const cerrados = intentos.filter((i) => i.finalizadoAt !== null && !i.archivado);
  const enviadoDe = new Map(enviados.map((e) => [e.formatoId, e.enviadoAt]));
  const formatosFilas = await formatosDelContratista(ctx, admin.empresaId, info, enviadoDe);
  const requisitos = info?.requisitos ?? [];
  const certificadoIngreso = aCertificadoIngreso(cert, hoy);
  const induccion = aprobado !== undefined;
  const formatosPendientes = (info?.formatosRequeridos ?? []).filter((f) => !enviadoDe.has(f.formatoId)).map((f) => f.codigo);
  return {
    id: t.id,
    nombre: t.nombre,
    cedula: t.cedula,
    cargo: t.cargo,
    empresaContratista,
    situacion,
    estado: estadoContratista({
      certificado: certificadoIngreso,
      induccion,
      formatosCompletos: formatosPendientes.length === 0,
      requisitos,
      registros: porRequisito,
      hoy,
    }),
    evaluacion: resumenEvaluacion(induccion, aprobado ?? cerrados.at(-1), cerrados.length),
    formatos: formatosFilas,
    requisitos: requisitos.map((r) => {
      const requisito = requisitoAdmin(r, info, calculados, archivos);
      return admin.rol === 'sst' ? requisito : soloEstado(requisito);
    }),
    claseRiesgo: claseRiesgoDe(archivos),
    documentosPendientes: documentosPendientes(requisitos, porRequisito, hoy).map((r) => NOMBRES_REQUISITO[r]),
    certificado: certificadoIngreso,
    // Vigente: nada falta. Sin certificado, o vencido / revocado (para renovarlo): lo que falta para emitir uno.
    faltantes: certificadoIngreso?.vigente ? [] : faltantesCertificado(induccion, formatosPendientes, requisitos, porRequisito, hoy),
    correoHabilitado: correo.habilitado,
  };
}

const resumenEvaluacion = (
  aprobado: boolean,
  ultimo: { readonly puntaje: number | null; readonly total: number | null } | undefined,
  intentos: number,
): ContratistaDetalle['evaluacion'] => ({ aprobado, puntaje: ultimo?.puntaje ?? null, total: ultimo?.total ?? null, intentos });

type Info = Awaited<ReturnType<ContextoAdminContratistas['contexto']>>;

function intentosDe(ctx: ContextoAdminContratistas, trabajadorId: string, info: Info) {
  return info?.cursoId ? ctx.evaluacion.listIntentos(trabajadorId, info.cursoId) : Promise.resolve([]);
}

function certificadoDe(ctx: ContextoAdminContratistas, trabajadorId: string, info: Info) {
  return info ? ctx.certificados.findByTrabajadorPrograma(trabajadorId, info.programa.id) : Promise.resolve(null);
}

/** Formatos digitales del programa con la fecha de envío del contratista (si lo envió). */
async function formatosDelContratista(
  ctx: ContextoAdminContratistas,
  empresaId: string,
  info: Info,
  enviadoDe: ReadonlyMap<string, string>,
) {
  const filas = await Promise.all(
    (info?.formatoActividades ?? []).map(async (a) => {
      const def = a.formatoId ? await ctx.formatos.findFormato(a.formatoId, empresaId) : null;
      if (!def) return null;
      return {
        formatoId: def.id,
        codigo: def.codigo,
        titulo: def.titulo,
        sensible: tieneDatosSensibles(def.esquema),
        enviadoAt: enviadoDe.get(def.id) ?? null,
      };
    }),
  );
  return filas.filter((f) => f !== null);
}

/** Estado de un requisito para el panel, con el historial de revisión (el motivo aunque ya haya vuelto a subir). */
function requisitoAdmin(
  r: RequisitoContratista,
  info: Info,
  { registros, vacunas }: RequisitosCalculados,
  archivos: Parameters<typeof aRequisitoEstado>[2],
): RequisitoAdmin {
  const registro = registros.find((x) => x.requisito === r);
  return {
    ...aRequisitoEstado(info?.reglas.get(r) ?? reglaPorDefecto(r), registro, archivos, vacunas.get(r) ?? null),
    rechazoMotivo: registro?.rechazoMotivo ?? null,
    novedadAt: registro?.novedadAt ?? null,
    revisadoAt: registro?.revisadoAt ?? null,
    enviadoAt: registro?.enviadoAt ?? null,
  };
}
