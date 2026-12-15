/**
 * Registro de asistencia del módulo (0034): la persona responde el formulario de SU versión del programa después del
 * video. Sus datos salen siempre de la base (lo que mande el cliente se ignora) y quedan copiados en la respuesta,
 * que es inmutable. Lo que le falte al pre-registro (empresa, cargo o correo) lo completa aquí una sola vez.
 */
import {
  aFormularioPublico,
  asistenciaValida,
  barajarOpciones,
  calificarAsistencia,
  erroresDeAsistencia,
  interpolarFormulario,
  precargadosFaltantes,
  soloRespuestasDelFormulario,
  type AsistenciaModulo,
  type FormularioAsistencia,
  type PrecargadoEditable,
  type PreregistroPayload,
  type RegistrarAsistenciaPayload,
  type RegistroAsistencia,
  type SesionTrabajador,
} from '@volador/shared';
import { erroresAsistencia, primerError } from '../dominio/asistencia.ts';
import { errores } from '../dominio/errores.ts';
import { log } from '../lib/log.ts';
import type { AuditoriaRepository } from '../puertos/admin.ts';
import type {
  AsistenciaRepository,
  CambiosFicha,
  EmpresasOrigenRepository,
  FichaPersona,
  SnapshotPrecargados,
} from '../puertos/asistencia.ts';
import { json } from './contenidoComun.ts';
import type { Notificador } from './notificaciones.ts';
import type { ModuloConFormulario, ProgramaService } from './programa.ts';

export interface AsistenciaServiceDeps {
  readonly asistencias: AsistenciaRepository;
  readonly empresasOrigen: Pick<EmpresasOrigenRepository, 'listar'>;
  readonly programa: Pick<ProgramaService, 'moduloConFormulario' | 'sincronizar'>;
  readonly auditoria: AuditoriaRepository;
  readonly notificador: Pick<Notificador, 'avisarRefuerzo'>;
  readonly ahora: () => Date;
}

export interface AsistenciaService {
  /** 404 sin formulario; 409 si el módulo está bloqueado. El formulario va sin las respuestas correctas. */
  obtener(sesion: SesionTrabajador, actividadId: string): Promise<AsistenciaModulo>;
  /** 409 sin el video completo o si ya la registró. Sin aprobar un formulario bloqueante: queda el intento y puede repetir. */
  registrar(sesion: SesionTrabajador, actividadId: string, payload: RegistrarAsistenciaPayload): Promise<RegistroAsistencia>;
}

interface Contexto extends ModuloConFormulario {
  readonly ficha: FichaPersona;
  readonly faltantes: readonly PrecargadoEditable[];
}

async function contextoDe(deps: AsistenciaServiceDeps, sesion: SesionTrabajador, actividadId: string): Promise<Contexto> {
  const modulo = await deps.programa.moduloConFormulario(sesion, actividadId);
  if (!modulo) throw erroresAsistencia.sinFormulario();
  const ficha = await deps.asistencias.findFicha(sesion.trabajadorId);
  if (!ficha) throw errores.trabajadorNoEncontrado();
  const formulario = interpolarFormulario(modulo.formulario, ficha.proyecto);
  return { ...modulo, formulario, ficha, faltantes: precargadosFaltantes(formulario, ficha) };
}

async function empresasActivas(deps: AsistenciaServiceDeps, empresaId: string) {
  return (await deps.empresasOrigen.listar(empresaId)).filter((e) => e.activo).map(({ id, nombre }) => ({ id, nombre }));
}

async function obtener(deps: AsistenciaServiceDeps, sesion: SesionTrabajador, actividadId: string): Promise<AsistenciaModulo> {
  const { formulario, ficha, faltantes, registrada } = await contextoDe(deps, sesion, actividadId);
  const { nombre, documento, empresa, cargo, correo } = ficha;
  const pideEmpresa = !registrada && faltantes.includes('empresa');
  return {
    formulario: aFormularioPublico(barajarOpciones(formulario, sesion.trabajadorId)),
    precargados: { nombre, documento, empresa, cargo, correo },
    faltantes: registrada ? [] : [...faltantes],
    empresas: pideEmpresa ? await empresasActivas(deps, sesion.empresaId) : [],
    yaRespondida: registrada,
  };
}

interface Completados {
  /** Lo que se guarda en la ficha. */
  readonly cambios: CambiosFicha;
  /** Cómo queda en la copia de la respuesta. */
  readonly valores: Partial<Record<PrecargadoEditable, string>>;
}

async function resolverEmpresa(
  deps: AsistenciaServiceDeps,
  empresaId: string,
  seleccion: PreregistroPayload['empresa'],
): Promise<Completados> {
  if (!seleccion) throw erroresAsistencia.preregistroIncompleto();
  if ('otro' in seleccion) return { cambios: { empresaOrigenOtro: seleccion.otro }, valores: { empresa: seleccion.otro } };
  const elegida = (await empresasActivas(deps, empresaId)).find((e) => e.id === seleccion.empresaOrigenId);
  if (!elegida) throw erroresAsistencia.empresaNoDisponible();
  return { cambios: { empresaOrigenId: elegida.id }, valores: { empresa: elegida.nombre } };
}

/** Solo lo que falta: lo que ya está en la ficha no se toca aunque el cliente lo mande. */
async function leerPreregistro(
  deps: AsistenciaServiceDeps,
  { ficha, faltantes }: Contexto,
  enviado: PreregistroPayload = {},
): Promise<Completados> {
  const { cambios, valores } = faltantes.includes('empresa')
    ? await resolverEmpresa(deps, ficha.empresaId, enviado.empresa)
    : { cambios: {}, valores: {} };
  const textos: { cargo?: string; correo?: string } = {};
  for (const clave of ['cargo', 'correo'] as const) {
    if (!faltantes.includes(clave)) continue;
    const valor = enviado[clave];
    if (!valor) throw erroresAsistencia.preregistroIncompleto();
    textos[clave] = valor;
  }
  return { cambios: { ...cambios, ...textos }, valores: { ...valores, ...textos } };
}

async function completarFicha(
  deps: AsistenciaServiceDeps,
  { ficha, faltantes }: Contexto,
  { cambios, valores }: Completados,
): Promise<void> {
  if (faltantes.length === 0) return;
  if (!(await deps.asistencias.completarFicha(ficha.trabajadorId, cambios))) throw erroresAsistencia.cambioConcurrente();
  await deps.auditoria.registrar({
    adminId: null,
    trabajadorId: ficha.trabajadorId,
    empresaId: ficha.empresaId,
    accion: 'completar_preregistro',
    entidad: 'trabajadores',
    entidadId: ficha.trabajadorId,
    detalle: { antes: json(Object.fromEntries(faltantes.map((f) => [f, ficha[f]]))), despues: json(valores) },
  });
}

function validarRespuestas(formulario: FormularioAsistencia, payload: RegistrarAsistenciaPayload) {
  const error = primerError(formulario, erroresDeAsistencia(formulario, payload.respuestas));
  if (error) throw erroresAsistencia.respuestasInvalidas(error);
  return soloRespuestasDelFormulario(formulario, payload.respuestas);
}

function copiaDe(ficha: FichaPersona, valores: Completados['valores']): SnapshotPrecargados {
  const { nombre, documento, empresa, cargo, correo, modalidad } = ficha;
  return { nombre, documento, empresa, cargo, correo, modalidad, ...valores };
}

async function registrar(
  deps: AsistenciaServiceDeps,
  ...[sesion, actividadId, payload]: Parameters<AsistenciaService['registrar']>
): Promise<RegistroAsistencia> {
  const ctx = await contextoDe(deps, sesion, actividadId);
  const { formulario, ficha, modulo } = ctx;
  if (!ctx.videoCompleto) throw errores.videoPendiente();
  if (ctx.registrada) throw erroresAsistencia.yaRegistrada();
  // Todo se valida antes de escribir: un envío con errores no deja la ficha a medias.
  const respuestas = validarRespuestas(formulario, payload);
  const completados = await leerPreregistro(deps, ctx, payload.preregistro);

  const resultado = calificarAsistencia(formulario, respuestas);
  const valida = asistenciaValida(formulario, resultado);
  const previos = await deps.asistencias.listIntentos(sesion.trabajadorId, [modulo.id]);
  await completarFicha(deps, ctx, completados);
  const guardada = await deps.asistencias.guardar({
    empresaId: sesion.empresaId,
    trabajadorId: sesion.trabajadorId,
    cursoId: modulo.cursoId,
    actividadId: modulo.id,
    intento: Math.max(0, ...previos.map((p) => p.intento)) + 1,
    datosPrecargados: copiaDe(ficha, completados.valores),
    respuestas,
    calificacion:
      formulario.calificacion && resultado.puntaje !== null && resultado.aprobado !== null
        ? { ...formulario.calificacion, puntaje: resultado.puntaje, aprobado: resultado.aprobado }
        : null,
    alertas: resultado.alertas,
    valida,
    creadoEn: deps.ahora().toISOString(),
  });
  // Dos envíos a la vez (doble toque): el otro ya quedó guardado.
  if (guardada === 'duplicada') throw erroresAsistencia.cambioConcurrente();
  log.info('asistencia_registrada', { asistenciaId: guardada.id, valida, alertas: resultado.alertas.length });

  if (valida) await deps.programa.sincronizar(sesion);
  if (resultado.alertas.length > 0) {
    await deps.notificador.avisarRefuerzo({
      trabajadorId: sesion.trabajadorId,
      modulo: modulo.titulo,
      asistenciaId: guardada.id,
      // Una por persona, módulo y ciclo: repetir el formulario no llena la bandeja.
      clave: `asistencia_refuerzo:${sesion.trabajadorId}:${modulo.id}:${ficha.ciclo}`,
    });
  }
  return { ...resultado, registrada: valida };
}

export function createAsistenciaService(deps: AsistenciaServiceDeps): AsistenciaService {
  return {
    obtener: (...args) => obtener(deps, ...args),
    registrar: (...args) => registrar(deps, ...args),
  };
}
