/** Detalle de un trabajador en el panel (caso de uso `detalle` de `AdminService`). */
import { aIdentificacionResumen } from '../dominio/peligros.ts';
import {
  type Actividad,
  type ActividadAdmin,
  type FormatoAdmin,
  tieneDatosSensibles,
  type TrabajadorDetalle,
  audienciaDeTipo,
} from '@volador/shared';
import type { AdminSesionActiva } from '../puertos/admin.ts';
import { certificadoDeReferencia, estadoTrabajador } from '../dominio/admin.ts';
import { fechaBogota } from '../dominio/certificados.ts';
import type { Certificado } from '../puertos/certificados.ts';
import { aBasico, aCursoAdmin, aProgramaAdmin, personaDe } from './adminMapeos.ts';
import type { ContextoAdmin } from './admin.ts';

/** Detalle de un trabajador para el panel: avance por actividad, video, intentos, peligros, formatos y certificado. */
export async function detalleTrabajador(ctx: ContextoAdmin, admin: AdminSesionActiva, trabajadorId: string): Promise<TrabajadorDetalle> {
  const { programa, trabajadorDe, contexto, versionDe } = ctx;
  const trabajador = await trabajadorDe(admin, trabajadorId);
  const { curso, version: publicada } = await contexto(admin.empresaId);
  const [calculo, situacion, { registro, intentos, identificacion, revision }, version, certificados] = await Promise.all([
    programa.consultar(personaDe(trabajador)),
    ctx.situacion.de(admin, trabajador.id),
    curso ? lecturasDelCurso(ctx, trabajador.id, curso.id) : SIN_CURSO,
    versionDe(trabajador.id, curso, publicada),
    ctx.certificados.listDeTrabajador(trabajador.id),
  ]);
  const emitido = calculo?.certificado ?? null;
  // Vencido y en reinducción: se sigue mostrando el último, hasta que tenga el nuevo.
  const certificado = certificadoDeReferencia(emitido, certificados, audienciaDeTipo(trabajador.tipo));
  const formatosDelPrograma = await formatosDe(ctx, trabajador.id, admin.empresaId, calculo?.actividades ?? []);
  const actividades = actividadesAdmin(calculo);
  return {
    trabajador: aBasico(trabajador),
    situacion,
    programa: aProgramaAdmin(calculo?.programa ?? null),
    actividades,
    curso: aCursoAdmin(curso, version),
    estado: estadoTrabajador({
      actividadIniciada: actividades.some((a) => a.estado !== 'pendiente'),
      progreso: registro,
      intentos,
      identificacion: identificacion !== null,
      certificado,
      delCicloActual: emitido !== null,
      hoy: fechaBogota(ctx.ahora()),
    }),
    progreso: registro && {
      porcentaje: registro.porcentaje,
      segundosVistos: registro.segundosVistos,
      completadoAt: registro.completadoAt,
      actualizadoAt: registro.updatedAt,
    },
    intentos: intentos
      .filter((i) => i.finalizadoAt !== null || !i.archivado)
      .map((i) => ({
        id: i.id,
        iniciadoAt: i.iniciadoAt,
        finalizadoAt: i.finalizadoAt,
        puntaje: i.puntaje,
        total: i.total,
        aprobado: i.aprobado,
        archivado: i.archivado,
      })),
    revision: revision.map(({ preguntaId, enunciado, texto, opciones, respondidaAt }) => ({
      preguntaId,
      enunciado,
      texto,
      opciones: [...opciones],
      respondidaAt,
    })),
    identificacion: identificacion && aIdentificacionResumen(identificacion),
    formatos: formatosDelPrograma,
    certificado: certificado && certificadoAdmin(certificado),
    certificadosAnteriores: certificados.filter((c) => c.id !== certificado?.id).map(certificadoAdmin),
  };
}

type Calculo = Awaited<ReturnType<ContextoAdmin['programa']['consultar']>>;

/** Lo que el trabajador hizo en el curso de la evaluación: video, intentos, peligros y respuestas por revisar. */
async function lecturasDelCurso(ctx: ContextoAdmin, trabajadorId: string, cursoId: string) {
  const { progreso, evaluacion, peligros } = ctx;
  const [registro, intentos, identificacion, revision] = await Promise.all([
    progreso.find(trabajadorId, cursoId),
    evaluacion.listIntentos(trabajadorId, cursoId),
    peligros.findIdentificacion(trabajadorId, cursoId),
    evaluacion.listRespuestasParaRevision(trabajadorId, cursoId),
  ]);
  return { registro, intentos, identificacion, revision };
}

/** Sin curso de evaluación en la empresa: nada leído. */
const SIN_CURSO: Awaited<ReturnType<typeof lecturasDelCurso>> = { registro: null, intentos: [], identificacion: null, revision: [] };

/** Avance por actividad del programa, con su sección. */
function actividadesAdmin(calculo: Calculo): ActividadAdmin[] {
  if (!calculo) return [];
  const seccionDe = new Map(calculo.programa.secciones.flatMap((s) => s.actividades.map((a) => [a.id, s.nombre] as const)));
  const estadoDe = new Map(calculo.estados.map((e) => [e.actividadId, e]));
  return calculo.actividades.map((a) => {
    const e = estadoDe.get(a.id);
    return {
      id: a.id,
      seccion: seccionDe.get(a.id) ?? '',
      codigo: a.codigo,
      titulo: a.titulo,
      tipo: a.tipo,
      estado: e?.estado ?? 'pendiente',
      bloqueada: e?.bloqueada ?? false,
      completadaAt: e?.completadaAt ?? null,
      pasos: e?.pasos ?? null,
    };
  });
}

function certificadoAdmin(emitido: Certificado) {
  return {
    codigo: emitido.codigo,
    fecha: emitido.datos.fecha,
    venceEl: emitido.venceEl,
    emitidoAt: emitido.emitidoAt,
    puntaje: emitido.datos.puntaje,
    total: emitido.datos.total,
    revocado: emitido.revocado,
    revocadoAt: emitido.revocadoAt,
    revocadoMotivo: emitido.revocadoMotivo,
  };
}

/** Formatos digitales del programa con la fecha de envío (nunca las respuestas: esas van solo en el PDF). */
async function formatosDe(
  ctx: ContextoAdmin,
  trabajadorId: string,
  empresaId: string,
  actividades: readonly Actividad[],
): Promise<FormatoAdmin[]> {
  const { formatos } = ctx;
  const ids = [...new Set(actividades.flatMap((a) => (a.tipo === 'formato' && a.formatoId ? [a.formatoId] : [])))];
  const enviados = new Map((ids.length > 0 ? await formatos.listEnviados(trabajadorId) : []).map((e) => [e.formatoId, e]));
  const filas = await Promise.all(
    ids.map(async (id) => {
      const [definicion, respuesta] = await Promise.all([
        formatos.findFormato(id, empresaId),
        enviados.has(id) ? formatos.findRespuesta(trabajadorId, id) : Promise.resolve(null),
      ]);
      return (
        definicion && {
          formatoId: definicion.id,
          codigo: definicion.codigo,
          titulo: definicion.titulo,
          sensible: tieneDatosSensibles(definicion.esquema),
          enviadoAt: respuesta?.enviadoAt ?? null,
          hash: respuesta?.hashSha256 ?? null,
          firmaTipo: respuesta && definicion.esquema.firma ? respuesta.firmaTipo : null,
        }
      );
    }),
  );
  return filas.filter((f): f is FormatoAdmin => f !== null);
}
