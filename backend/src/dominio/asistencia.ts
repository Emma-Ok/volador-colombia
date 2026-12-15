/** Registro de asistencia (0034): errores, rango de fechas y las filas del panel. Sin E/S. */
import {
  interpolarProyecto,
  textoRespuesta,
  type AsistenciaRegistrada,
  type CampoFormulario,
  type FormularioPublico,
  type RangoAsistencias,
} from '@volador/shared';
import type { AsistenciaGuardada } from '../puertos/asistencia.ts';
import { ErrorConflicto, ErrorNoEncontrado, ErrorSinPermiso, ErrorValidacion } from './errores.ts';

export const erroresAsistencia = {
  sinFormulario: () =>
    new ErrorNoEncontrado('asistencia_sin_formulario', 'Este módulo registra la asistencia solo: no hay nada que responder.'),
  yaRegistrada: () => new ErrorConflicto('asistencia_registrada', 'Ya registraste tu asistencia a este módulo.'),
  respuestasInvalidas: (detalle: string) => new ErrorValidacion('respuestas_invalidas', detalle),
  preregistroIncompleto: () => new ErrorValidacion('preregistro_incompleto', 'Completa tus datos: empresa, cargo y correo.'),
  empresaNoDisponible: () => new ErrorValidacion('empresa_no_disponible', 'Esa empresa ya no está en la lista. Elige otra.'),
  cambioConcurrente: () => new ErrorConflicto('cambio_concurrente', 'Este registro cambió mientras respondías. Recarga la página.'),
  soloResponsableSst: () =>
    new ErrorSinPermiso(
      'solo_responsable_sst',
      'Tu rol es de consulta: solo el responsable SST puede ver y descargar las asistencias, corregir el pre-registro y configurar las empresas.',
    ),
  empresaDeContratista: () =>
    new ErrorConflicto(
      'empresa_contratista',
      'La empresa de un contratista es su empresa contratista: no se cambia desde el pre-registro.',
    ),
  empresaNoEncontrada: () => new ErrorNoEncontrado('empresa_origen_no_encontrada', 'Esta empresa no existe en la lista.'),
  empresaDuplicada: () => new ErrorConflicto('empresa_origen_duplicada', 'Ya hay una empresa con ese nombre.'),
} as const;

/** "«¿Quedó claro?»: Responde este campo." del primer campo con error. */
export function primerError(formulario: Pick<FormularioPublico, 'campos'>, errores: Readonly<Record<string, string>>): string | null {
  const campo = formulario.campos.find((c) => errores[c.id] !== undefined);
  return campo ? `«${campo.etiqueta}»: ${errores[campo.id] ?? ''}` : null;
}

const DIA_MS = 24 * 60 * 60 * 1000;

/** Días de Bogotá (UTC-5 todo el año), los dos incluidos → instantes `[desde, hasta)`. */
export function instantesDelRango({ desde, hasta }: RangoAsistencias): { readonly desde: string; readonly hasta: string } {
  const inicio = (dia: string) => new Date(`${dia}T00:00:00-05:00`).getTime();
  return { desde: new Date(inicio(desde)).toISOString(), hasta: new Date(inicio(hasta) + DIA_MS).toISOString() };
}

type CampoPropio = Exclude<CampoFormulario, { tipo: 'precargado' }>;
const propios = (campos: readonly CampoFormulario[]) => campos.filter((c): c is CampoPropio => c.tipo !== 'precargado');

export function aRegistrada(a: AsistenciaGuardada, proyecto: string): AsistenciaRegistrada {
  const { nombre, documento, empresa, cargo, correo } = a.datosPrecargados;
  return {
    id: a.id,
    moduloId: a.cursoId,
    moduloTitulo: a.moduloTitulo,
    version: a.programaVersion,
    ciclo: a.ciclo,
    intento: a.intento,
    fecha: a.creadoEn,
    datosPrecargados: { nombre, documento, empresa, cargo, correo },
    respuestas: propios(a.campos).map((c) => ({
      campoId: c.id,
      etiqueta: interpolarProyecto(c.etiqueta, proyecto),
      valor: textoRespuesta(a.respuestas[c.id]),
    })),
    calificacion: a.calificacion && { ...a.calificacion },
    alertas: [...a.alertas],
    valida: a.valida,
  };
}

const FECHA_HORA = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bogota', dateStyle: 'short', timeStyle: 'short' });

const ENCABEZADO = [
  'Fecha',
  'Nombre',
  'Documento',
  'Empresa',
  'Cargo',
  'Correo',
  'Modalidad',
  'Cuenta como asistencia',
  'Puntaje',
  'Aprobado',
  'Alertas',
];

/**
 * Una fila por respuesta. Las columnas de los campos salen de todas las versiones que se respondieron en el rango
 * (por su id: una versión sin ese campo deja la celda vacía), con la etiqueta de la más reciente.
 */
export function tablaAsistencias(filas: readonly AsistenciaGuardada[], proyecto: string) {
  const columnas = new Map<string, string>();
  for (const f of filas) for (const c of propios(f.campos)) columnas.set(c.id, interpolarProyecto(c.etiqueta, proyecto));
  const ids = [...columnas.keys()];
  return {
    encabezado: [...ENCABEZADO, ...columnas.values()],
    filas: filas.map((f) => {
      const d = f.datosPrecargados;
      return [
        FECHA_HORA.format(new Date(f.creadoEn)),
        d.nombre,
        d.documento,
        d.empresa,
        d.cargo,
        d.correo,
        d.modalidad,
        f.valida,
        f.calificacion?.puntaje ?? null,
        f.calificacion?.aprobado ?? null,
        f.alertas.join(' | '),
        ...ids.map((id) => textoRespuesta(f.respuestas[id])),
      ];
    }),
  };
}
