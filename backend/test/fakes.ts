import {
  PLAZOS_POR_DEFECTO,
  audienciaDeTipo,
  type Actividad,
  type ActividadDocumentoRequisito,
  type Audiencia,
  type DatosFormato,
  type EsquemaFormato,
  type IntentoActivo,
  type PreguntaPayload,
  type PreguntaPublica,
  type TipoTrabajador,
} from '@volador/shared';
import type { Repositories } from '../src/puertos/index.ts';
import type { AdminCuenta, EntradaAuditoria, FilaCumplimiento, ProgramasPorAudiencia, TipoEventoOtp } from '../src/puertos/admin.ts';
import { crearVacunasEnMemoria } from './fakesVacunas.ts';
import type { ArchivoContratista, RequisitoRegistro, EmpresaContratista } from '../src/puertos/contratistas.ts';
import type { FormatoDefinicion, RespuestaFormato, PerfilLaboral } from '../src/puertos/formatos.ts';
import type { VideoRegistro } from '../src/puertos/contenido.ts';
import type { ProgramaEmpresa, RegistroActividad } from '../src/puertos/programa.ts';
import type { IdentificacionGuardada, PeligroCatalogo } from '../src/puertos/peligros.ts';
import type { Certificado, EmpresaCertificado, TrabajadorCertificado } from '../src/puertos/certificados.ts';
import type { ConfigEvaluacion, EvaluacionVersion, Intento, PreguntaConOpciones, RespuestaCalificada } from '../src/puertos/evaluacion.ts';
import type { Curso, RegistroProgreso } from '../src/puertos/cursos.ts';
import type { FalloLogin } from '../src/puertos/acceso.ts';
import { PERFIL_LABORAL_VACIO } from '../src/puertos/formatos.ts';
import { ACTIVIDADES_DOCUMENTO, VACUNAS, type ConfigDocumento, type ModoNota } from '@volador/shared/reglas';
import { certificadoDeReferencia, estadoTrabajador } from '../src/dominio/admin.ts';
import { diasEntre, fechaBogota } from '../src/dominio/certificados.ts';
import { actividadesEnOrden } from '../src/dominio/programa.ts';
import type { Err, Result } from '../src/dominio/resultado.ts';
import { crearNotificacionesEnMemoria, type AdminPrueba } from './fakesNotificaciones.ts';
import { crearSituacionesEnMemoria } from './fakesSituacion.ts';
import { crearCiclosEnMemoria } from './fakesCiclos.ts';
import { crearTareasEnMemoria, type AvancePersona } from './fakesTareas.ts';
import { crearAsistenciasEnMemoria } from './fakesAsistencia.ts';
import { crearMarcaEnMemoria } from './fakesMarca.ts';
import { crearReportesEnMemoria } from './fakesReportes.ts';
import { crearRespuestasEvaluacionEnMemoria } from './fakesRespuestas.ts';
import { crearPlazoCapacitacionEnMemoria } from './fakesPlazoCapacitacion.ts';

export const EMPRESA: EmpresaCertificado = {
  id: '11111111-1111-4111-8111-111111111111',
  nombre: 'Volador Colombia SAS',
  nit: '900.123.456-7',
  proyectoNombre: 'Cobrasco',
  responsableSst: 'Carolina Muñoz Peña',
  representanteLegal: 'Jorge Iván Rodríguez',
  responsableSstCargo: null,
  representanteLegalCargo: null,
  imagenes: { logo: null, firma_sst: null, firma_representante: null },
  vigenciaMeses: 12,
};
export const OTRA_EMPRESA_ID = '99999999-9999-4999-8999-999999999999';
export const CODIGO = 'VOLADOR';
export const CEDULA = '123456789';
export const CEDULA_OTRO = '1020300777';
/** Fechas de expedición (ficticias, las mismas del seed de dev). */
export const FECHA = '2010-03-15';
export const FECHA_OTRO = '2015-07-22';
/** Alta de todos los trabajadores del fake (la lista del panel la muestra como fecha de registro). */
export const REGISTRO_FALSO = '2026-01-10T15:00:00.000Z';
export const TRABAJADOR: TrabajadorCertificado = {
  id: '22222222-2222-4222-8222-222222222222',
  empresaId: EMPRESA.id,
  nombre: 'Andrés Felipe Castañeda',
  cedula: CEDULA,
  cargo: 'Auxiliar de Gestión SST',
  tipo: 'Trabajador',
  fechaExpedicion: FECHA,
};
export const OTRO_TRABAJADOR: TrabajadorCertificado = {
  id: '44444444-4444-4444-8444-444444444444',
  empresaId: EMPRESA.id,
  nombre: 'Laura Peña Ruiz',
  cedula: CEDULA_OTRO,
  cargo: 'Auxiliar de obra',
  tipo: 'Trabajador',
  fechaExpedicion: FECHA_OTRO,
};
/** Otra empresa, para probar el aislamiento del panel admin. */
/** Contratista de VOLADOR (audiencia `contratista`, 0012): su programa es el de ingreso de contratistas. */
export const CEDULA_CONTRATISTA = '7012345678';
export const FECHA_CONTRATISTA = '2011-04-18';
export const CONTRATISTA: TrabajadorCertificado = {
  id: '88888888-8888-4888-8888-888888888888',
  empresaId: EMPRESA.id,
  nombre: 'Julián Ríos Mena',
  cedula: CEDULA_CONTRATISTA,
  cargo: 'Técnico de perforación',
  tipo: 'Contratista',
  fechaExpedicion: FECHA_CONTRATISTA,
};

export const OTRA_EMPRESA = { id: '99999999-9999-4999-8999-999999999999', nombre: 'Otra Empresa SAS', codigo: 'OTRA' } as const;
export const TRABAJADOR_OTRA_EMPRESA: TrabajadorCertificado = {
  id: '55555555-5555-4555-8555-555555555555',
  empresaId: OTRA_EMPRESA.id,
  nombre: 'Pedro Gómez',
  cedula: '5550001',
  cargo: 'Operario',
  tipo: 'Trabajador',
  fechaExpedicion: '2001-01-01',
};

export const ADMIN: AdminCuenta = {
  id: '66666666-6666-4666-8666-666666666666',
  empresaId: EMPRESA.id,
  email: 'sst@volador.test',
  nombre: 'Carolina Muñoz',
};
export const ADMIN_OTRA_EMPRESA: AdminCuenta = {
  id: '77777777-7777-4777-8777-777777777777',
  empresaId: OTRA_EMPRESA.id,
  email: 'sst@otra.test',
  nombre: 'Responsable Otra',
};
/** Fecha de expedición de una cédula de los datos de prueba (`2000-01-01` si no es de nadie). */
export function fechaDe(cedula: string): string {
  if (cedula === CEDULA_CONTRATISTA) return FECHA_CONTRATISTA;
  const limpia = cedula.replace(/\D/g, '');
  return [TRABAJADOR, OTRO_TRABAJADOR, TRABAJADOR_OTRA_EMPRESA].find((t) => t.cedula === limpia)?.fechaExpedicion ?? '2000-01-01';
}

/** Código que acepta el doble de Supabase Auth. */
export const CODIGO_OTP_VALIDO = '123456';
/** `code` del enlace que acepta el doble de Supabase Auth (con el verificador que entregó al enviar). */
export const CODE_ENLACE_VALIDO = 'a1b2c3d4-0000-4000-8000-00000000c0de';

/**
 * Curso de prueba con la configuración de su evaluación (en la BD va en `evaluacion_versiones`): el doble crea la
 * versión 1 publicada de cada curso con estos valores.
 */
export type CursoPrueba = Curso & Omit<ConfigEvaluacion, 'modoNota'> & { readonly modoNota?: ModoNota };

export const CURSO: CursoPrueba = {
  id: '33333333-3333-4333-8333-333333333333',
  empresaId: EMPRESA.id,
  titulo: 'Tu trabajo tiene riesgos.',
  subtitulo: 'Tu voz puede evitar el próximo accidente.',
  videoUrl: 'https://media.w3.org/2010/05/sintel/trailer.mp4',
  streamId: null,
  videoId: null,
  duracionSeg: 100,
  porcentajeMinimo: 95,
  preguntasPorIntento: 10,
  notaMinima: 8,
  maxIntentos: 3,
  requierePeligros: false,
  ordenFijo: false,
};

/** Curso de solo video (una socialización del programa). */
export const CURSO_POLITICAS: CursoPrueba = {
  ...CURSO,
  id: '33333333-3333-4333-8333-000000000002',
  titulo: 'Socialización de políticas',
  subtitulo: null,
};

/** Curso del recorrido de contratistas: "Inducción de seguridad para visitantes" (video + evaluación). */
export const CURSO_VISITANTES: CursoPrueba = {
  ...CURSO,
  id: '33333333-3333-4333-8333-000000000003',
  titulo: 'Inducción de seguridad para visitantes',
  subtitulo: null,
};

/** Curso del programa de inducción de trabajadores y contratistas (0040): video → evaluación → peligros. */
export const CURSO_INDUCCION: CursoPrueba = {
  ...CURSO,
  id: '33333333-3333-4333-8333-000000000004',
  maxIntentos: 20,
  requierePeligros: true,
};

/** Ids de las actividades del programa de prueba (`act(n)`). */
const act = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const ACT = {
  formato1: act(1),
  formato2: act(2),
  video: act(3),
  videoPoliticas: act(4),
  peligros: act(5),
  enlace: act(6),
  evaluacion: act(7),
  asistenciaVideo: act(8),
  asistenciaPoliticas: act(9),
  asistenciaPeligros: act(10),
} as const;

const base = { descripcion: null, obligatoria: true, dependeDe: null, codigo: null } as const;

/** Versión 1 publicada (las claves vacías se completan en el doble: clave = id de la actividad). */
const VERSION_1 = { version: 1, estado: 'publicado', publicadoAt: null, claves: {}, formularios: {} } as const;

/**
 * Programa de prueba con la forma del real: formatos, videos, peligros (depende de la evaluación), un enlace
 * opcional, la evaluación (depende del video) y tres asistencias. 10 actividades, 9 obligatorias.
 */
export const PROGRAMA: ProgramaEmpresa = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  empresaId: EMPRESA.id,
  audiencia: 'trabajador',
  nombre: 'Inducción SG-SST',
  proyecto: 'Proyecto Cobrasco',
  ...VERSION_1,
  secciones: [
    {
      id: 'cccccccc-0000-4000-8000-000000000001',
      nombre: 'Formatos',
      descripcion: 'Descarga cada formato, diligéncialo y fírmalo.',
      orden: 1,
      actividades: [1, 2].map((n) => ({
        ...base,
        id: n === 1 ? ACT.formato1 : ACT.formato2,
        seccionId: 'cccccccc-0000-4000-8000-000000000001',
        codigo: `SST-FOR-00${n}`,
        titulo: `Formato ${n}`,
        orden: n,
        tipo: 'formato' as const,
        formatoId: null,
        config: {
          archivoUrl: `/docs/sst/formato-${n}.docx`,
          formato: 'docx' as const,
          peso: 1000,
          requiereFirma: true,
          modalidad: 'download-sign-email' as const,
          duracion: 3,
          nombreArchivo: `Formato ${n}.docx`,
        },
      })),
    },
    {
      id: 'cccccccc-0000-4000-8000-000000000002',
      nombre: 'Capacitación',
      descripcion: null,
      orden: 2,
      actividades: [
        {
          ...base,
          id: ACT.video,
          seccionId: 'cccccccc-0000-4000-8000-000000000002',
          titulo: 'Inducción',
          orden: 1,
          tipo: 'video',
          cursoId: CURSO.id,
        },
        {
          ...base,
          id: ACT.videoPoliticas,
          seccionId: 'cccccccc-0000-4000-8000-000000000002',
          titulo: 'Socialización de políticas',
          orden: 2,
          tipo: 'video',
          cursoId: CURSO_POLITICAS.id,
        },
        {
          ...base,
          id: ACT.peligros,
          seccionId: 'cccccccc-0000-4000-8000-000000000002',
          titulo: 'Reporte de actos y condiciones inseguras',
          orden: 3,
          tipo: 'peligros',
          cursoId: CURSO.id,
          dependeDe: ACT.evaluacion,
        },
        {
          ...base,
          id: ACT.enlace,
          seccionId: 'cccccccc-0000-4000-8000-000000000002',
          titulo: 'Lectura opcional',
          orden: 4,
          tipo: 'enlace',
          obligatoria: false,
          config: { url: 'https://example.com/lectura' },
        },
      ],
    },
    {
      id: 'cccccccc-0000-4000-8000-000000000003',
      nombre: 'Evaluación',
      descripcion: null,
      orden: 3,
      actividades: [
        {
          ...base,
          id: ACT.evaluacion,
          seccionId: 'cccccccc-0000-4000-8000-000000000003',
          titulo: 'Evaluación de conocimientos SG-SST',
          orden: 1,
          tipo: 'evaluacion',
          cursoId: CURSO.id,
          dependeDe: ACT.video,
        },
        ...(
          [
            [ACT.asistenciaVideo, 'Asistencia – Inducción', ACT.video],
            [ACT.asistenciaPoliticas, 'Asistencia – Políticas', ACT.videoPoliticas],
            [ACT.asistenciaPeligros, 'Asistencia – Actos y condiciones', ACT.peligros],
          ] as const
        ).map(([id, titulo, origen], i) => ({
          ...base,
          id,
          seccionId: 'cccccccc-0000-4000-8000-000000000003',
          titulo,
          orden: i + 2,
          tipo: 'asistencia' as const,
          config: { actividadOrigenId: origen },
        })),
      ],
    },
  ],
};

/** UUID v4 válido y legible para pruebas: `uuid(5, 2)` → 00000005-0000-4000-8000-000000000002. */
/** Ids del programa v2 (`mod(n)`): 2 formatos + 2 módulos (0008). */
const mod = (n: number) => `dddddddd-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const MOD = {
  formato1: mod(1),
  formato2: mod(2),
  induccion: mod(3),
  politicas: mod(4),
} as const;

/** Programa «Inducción de trabajadores y contratistas» (0040): un módulo con video, evaluación y peligros. */
export const ACTIVIDAD_INDUCCION = 'aaaaaaaa-0000-4000-8000-0000000000e1';
export const PROGRAMA_INDUCCION: ProgramaEmpresa = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-0000000000e1',
  empresaId: EMPRESA.id,
  audiencia: 'induccion',
  nombre: 'Inducción de trabajadores y contratistas',
  proyecto: 'Proyecto Cobrasco',
  intensidadHoras: 1,
  ...VERSION_1,
  secciones: [
    {
      id: 'cccccccc-0000-4000-8000-0000000000e1',
      nombre: 'Inducción',
      descripcion: null,
      orden: 1,
      actividades: [
        {
          ...base,
          id: ACTIVIDAD_INDUCCION,
          seccionId: 'cccccccc-0000-4000-8000-0000000000e1',
          titulo: 'Tu trabajo tiene riesgos.',
          orden: 1,
          tipo: 'modulo',
          cursoId: CURSO_INDUCCION.id,
          config: { evaluacion: true, peligros: true },
        },
      ],
    },
  ],
};

/**
 * Programa v2 (recorrido guiado): formatos y módulos. El de inducción recorre video → evaluación → peligros →
 * asistencia; el de políticas, video → asistencia. 4 actividades.
 */
export const PROGRAMA_MODULOS: ProgramaEmpresa = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-00000000000d',
  empresaId: EMPRESA.id,
  audiencia: 'trabajador',
  nombre: 'Inducción SG-SST',
  proyecto: 'Proyecto Cobrasco',
  ...VERSION_1,
  secciones: [
    {
      id: 'cccccccc-0000-4000-8000-0000000000d1',
      nombre: 'Formatos',
      descripcion: null,
      orden: 1,
      actividades: [MOD.formato1, MOD.formato2].map((id, i) => ({
        ...base,
        id,
        seccionId: 'cccccccc-0000-4000-8000-0000000000d1',
        codigo: `SST-FOR-00${i + 1}`,
        titulo: `Formato ${i + 1}`,
        orden: i + 1,
        tipo: 'formato' as const,
        formatoId: null,
        config: {
          archivoUrl: `/docs/sst/formato-${i + 1}.docx`,
          formato: 'docx' as const,
          peso: 1000,
          requiereFirma: true,
          modalidad: null,
          duracion: null,
          nombreArchivo: null,
        },
      })),
    },
    {
      id: 'cccccccc-0000-4000-8000-0000000000d2',
      nombre: 'Módulos',
      descripcion: null,
      orden: 2,
      actividades: [
        {
          ...base,
          id: MOD.induccion,
          seccionId: 'cccccccc-0000-4000-8000-0000000000d2',
          titulo: 'Inducción y reinducción SG-SST',
          orden: 1,
          tipo: 'modulo',
          cursoId: CURSO.id,
          config: { evaluacion: true, peligros: true },
        },
        {
          ...base,
          id: MOD.politicas,
          seccionId: 'cccccccc-0000-4000-8000-0000000000d2',
          titulo: 'Socialización de políticas',
          orden: 2,
          tipo: 'modulo',
          cursoId: CURSO_POLITICAS.id,
          config: { evaluacion: false, peligros: false },
        },
      ],
    },
  ],
};

const ctr = (n: number) => `eeeeeeee-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** Ids del programa de contratistas de prueba. */
export const CTR = {
  seccion: ctr(1),
  modulo: ctr(2),
  documentos: ctr(3),
  cedula: ctr(4),
  seguridadSocial: ctr(5),
  vacunas: ctr(6),
  formatos: ctr(7),
} as const;

/** Formatos digitales del programa de contratistas: actividad y formato (`formatoId`) por código. */
export const CTR_FORMATOS = [
  { actividadId: ctr(8), formatoId: ctr(18), codigo: 'TH-FOR-011' },
  { actividadId: ctr(9), formatoId: ctr(19), codigo: 'SST-FOR-057' },
  { actividadId: ctr(10), formatoId: ctr(20), codigo: 'SST-FOR-065' },
  { actividadId: ctr(11), formatoId: ctr(21), codigo: 'SST-FOR-106' },
] as const;

/** Programa de contratistas con los dos documentos de la 0036, en el orden de la migración. */
export function conDocumentos0036(programa: ProgramaEmpresa): ProgramaEmpresa {
  return {
    ...programa,
    secciones: programa.secciones.map((s) => {
      if (s.id !== CTR.documentos) return s;
      const [cedula, seguridad, ...resto] = s.actividades;
      const nuevos = [
        { ...documento(ctr(30), 0, 'Certificado de afiliación ARL', 'arl_afiliacion'), config: configDocumento('arl_afiliacion', 30) },
        {
          ...documento(ctr(31), 0, 'Concepto de aptitud médica laboral', 'aptitud_medica'),
          config: configDocumento('aptitud_medica', 365),
        },
      ];
      const todas = [cedula, seguridad, ...nuevos, ...resto].filter((a) => a !== undefined);
      return { ...s, actividades: todas.map((a, i) => ({ ...a, orden: i + 1 })) };
    }),
  };
}

const configDocumento = (requisito: ActividadDocumentoRequisito, vigenciaDias: number) => ({
  requisito,
  vigenciaDias,
  permiteNoPosee: false,
  dosis: null,
});

const documento = (id: string, orden: number, titulo: string, requisito: ActividadDocumentoRequisito) => ({
  id,
  seccionId: CTR.documentos,
  codigo: null,
  titulo,
  descripcion: null,
  orden,
  obligatoria: true,
  dependeDe: null,
  tipo: 'documento' as const,
  config: { requisito, vigenciaDias: null, permiteNoPosee: true, dosis: null },
});

/** Programa de ingreso de contratistas (audiencia `contratista`): el módulo de visitantes (video → evaluación). */
export const PROGRAMA_CONTRATISTAS: ProgramaEmpresa = {
  id: 'bbbbbbbb-bbbb-4bbb-8bbb-0000000000c7',
  empresaId: EMPRESA.id,
  audiencia: 'contratista',
  nombre: 'Ingreso de contratistas',
  proyecto: 'Proyecto Cobrasco',
  ...VERSION_1,
  secciones: [
    {
      id: CTR.seccion,
      nombre: 'Inducción',
      descripcion: null,
      orden: 1,
      actividades: [
        {
          id: CTR.modulo,
          seccionId: CTR.seccion,
          codigo: null,
          titulo: 'Inducción de seguridad para visitantes',
          descripcion: null,
          orden: 1,
          obligatoria: true,
          dependeDe: null,
          tipo: 'modulo',
          cursoId: CURSO_VISITANTES.id,
          config: { evaluacion: true, peligros: false },
        },
      ],
    },
    {
      id: CTR.formatos,
      nombre: 'Formatos',
      descripcion: null,
      orden: 2,
      actividades: CTR_FORMATOS.map((f, i) => ({
        id: f.actividadId,
        seccionId: CTR.formatos,
        codigo: f.codigo,
        titulo: f.codigo,
        descripcion: null,
        orden: i + 1,
        obligatoria: true,
        dependeDe: null,
        tipo: 'formato' as const,
        formatoId: f.formatoId,
        config: {
          archivoUrl: `/docs/sst/${f.codigo.toLowerCase()}.docx`,
          formato: 'docx' as const,
          peso: 1000,
          requiereFirma: true,
          modalidad: 'download-sign-email' as const,
          duracion: 5,
          nombreArchivo: null,
        },
      })),
    },
    {
      id: CTR.documentos,
      nombre: 'Documentos',
      descripcion: null,
      orden: 3,
      actividades: [
        documento(CTR.cedula, 1, 'Cédula', 'cedula'),
        documento(CTR.seguridadSocial, 2, 'Seguridad social', 'seguridad_social'),
        documento(CTR.vacunas, 3, 'Esquema de vacunación', 'vacunas'),
      ],
    },
  ],
};

/** Pregunta guardada a partir del payload del editor (opciones con ids nuevos), como la función SQL. */
function preguntaDePayload(id: string, p: PreguntaPayload): PreguntaConOpciones {
  return {
    id,
    enunciado: p.enunciado,
    tipo: p.tipo,
    ayuda: p.ayuda,
    seleccionar: p.tipo === 'multiple_n' ? p.seleccionar : null,
    grupos: p.tipo === 'grupos' ? p.grupos : null,
    califica: p.tipo === 'abierta' ? false : p.califica,
    puntos: p.puntos,
    opciones: p.opciones.map((o) => ({ id: crypto.randomUUID(), texto: o.texto, esCorrecta: o.esCorrecta, grupo: o.grupo, fija: o.fija })),
  };
}

/** Id de la versión 1 (publicada) de la evaluación de un curso de prueba. */
export function versionUnoDe(cursoId: string): string {
  return `${cursoId.slice(0, 24)}ffff00000001`;
}

export function uuid(pregunta: number, opcion = 0): string {
  return `${String(pregunta).padStart(8, '0')}-0000-4000-8000-${String(opcion).padStart(12, '0')}`;
}

/** 12 preguntas de 4 opciones (más que las 10 por intento); la correcta de cada una es `uuid(n, 1)`. */
export const PREGUNTAS: readonly PreguntaConOpciones[] = Array.from({ length: 12 }, (_, i) => i + 1).map((n) => ({
  id: uuid(n),
  enunciado: `Pregunta ${n}`,
  opciones: [1, 2, 3, 4].map((o) => ({ id: uuid(n, o), texto: `Opción ${n}.${o}`, esCorrecta: o === 1 })),
}));

const CORRECTA = new Map(PREGUNTAS.map((p) => [p.id, p.opciones.find((o) => o.esCorrecta)?.id ?? '']));
const INCORRECTA = new Map(PREGUNTAS.map((p) => [p.id, p.opciones.find((o) => !o.esCorrecta)?.id ?? '']));

/** Catálogo GTC 45 de prueba (uno inactivo). */
export const CATALOGO: readonly (PeligroCatalogo & { readonly activo: boolean })[] = [
  { id: uuid(700, 1), categoria: 'Físico', nombre: 'Ruido', orden: 1, activo: true },
  { id: uuid(700, 2), categoria: 'Biomecánico', nombre: 'Posturas prolongadas', orden: 1, activo: true },
  { id: uuid(700, 3), categoria: 'Condiciones de seguridad', nombre: 'Trabajo en alturas', orden: 1, activo: true },
  { id: uuid(700, 4), categoria: 'Químico', nombre: 'Asbesto (retirado del catálogo)', orden: 9, activo: false },
];

/** Respuestas para el intento con `aciertos` correctas (las primeras) y el resto incorrectas. */
export function respuestasPara(intento: IntentoActivo, aciertos: number) {
  return {
    intentoId: intento.intentoId,
    respuestas: intento.preguntas.map((p, i) => ({
      preguntaId: p.id,
      opcionIds: [(i < aciertos ? CORRECTA : INCORRECTA).get(p.id) ?? ''],
    })),
  };
}

/** Reloj controlable para las pruebas. */
export function relojEn(iso: string) {
  let actual = new Date(iso);
  return {
    ahora: () => new Date(actual),
    avanzar(segundos: number) {
      actual = new Date(actual.getTime() + segundos * 1000);
    },
  };
}

/** Repositorios en memoria con el mismo contrato que los de Supabase. */
export function crearRepositoriosEnMemoria(
  ahora: () => Date,
  cursos: readonly CursoPrueba[] = [CURSO, CURSO_POLITICAS, CURSO_VISITANTES],
  preguntas: readonly PreguntaConOpciones[] = PREGUNTAS,
  programa: ProgramaEmpresa | null = PROGRAMA,
  programaContratistas: ProgramaEmpresa | null = PROGRAMA_CONTRATISTAS,
  programaInduccion: ProgramaEmpresa | null = null,
) {
  const registrosActividad = new Map<string, RegistroActividad>();
  /** Ciclo de cada persona (0032) y cuándo se abrió su reinducción. */
  const ciclos = crearCiclosEnMemoria();
  const reinducciones = new Map<string, string>();
  /** Versiones de la evaluación (la 1 publicada por curso, con las preguntas de prueba) y sus preguntas. */
  const versiones: EvaluacionVersion[] = cursos.map((c) => ({
    id: versionUnoDe(c.id),
    cursoId: c.id,
    version: 1,
    estado: 'publicado',
    preguntasPorIntento: c.preguntasPorIntento,
    notaMinima: c.notaMinima,
    modoNota: c.modoNota ?? 'puntaje',
    maxIntentos: c.maxIntentos,
    ordenFijo: c.ordenFijo,
    basadaEn: null,
    publicadoAt: null,
    publicadoPor: null,
    updatedAt: ahora().toISOString(),
  }));
  const preguntasDe = new Map<string, PreguntaConOpciones[]>(versiones.map((v) => [v.id, [...preguntas]]));
  const esBorrador = (versionId: string) => versiones.some((v) => v.id === versionId && v.estado === 'borrador');
  const asignaciones = new Map<string, string>();
  /** Esquemas de formato guardados por el gestor (textos de ayuda). */
  const esquemasGuardados = new Map<string, EsquemaFormato>();
  /** Videos de Stream (0018) y el video asignado a cada curso. */
  const videos: VideoRegistro[] = [];
  const videoDeCurso = new Map<string, string | null>();
  /** Curso con su video efectivo, como `toCurso` del repositorio de Supabase. */
  const conVideo = (c: CursoPrueba): CursoPrueba => {
    const videoId = videoDeCurso.has(c.id) ? (videoDeCurso.get(c.id) ?? null) : c.videoId;
    const v = videos.find((x) => x.id === videoId && x.estado === 'listo' && x.duracionSeg !== null);
    return {
      ...c,
      videoId,
      streamId: v?.streamUid ?? null,
      duracionSeg: v?.duracionSeg ?? c.duracionSeg,
      porcentajeMinimo: v?.porcentajeMinimo ?? c.porcentajeMinimo,
    };
  };
  /** Versiones de los programas (las publicadas de prueba) e inscripciones (`trabajador:audiencia` → programa). */
  const conClaves = (p: ProgramaEmpresa): ProgramaEmpresa =>
    Object.keys(p.claves).length > 0 ? p : { ...p, claves: Object.fromEntries(actividadesEnOrden(p).map((a) => [a.id, a.id])) };
  const programas: ProgramaEmpresa[] = [programa, programaContratistas, programaInduccion].flatMap((p) => (p ? [conClaves(p)] : []));
  const inscripciones = new Map<string, string>();
  const claveDe = (actividadId: string) => programas.map((p) => p.claves[actividadId]).find((c) => c !== undefined);
  const sesiones = new Map<string, { trabajadorId: string; expiresAt: string }>();
  const progresos = new Map<string, RegistroProgreso>();
  const intentos: Intento[] = [];
  const respuestas: (RespuestaCalificada & { intentoId: string })[] = [];
  const certificados: Certificado[] = [];
  const induccionCompletada = (id: string) =>
    certificados.some(
      (c) => c.trabajadorId === id && !c.revocado && c.archivadoAt === null && c.datos.clase === 'induccion_trabajadores_contratistas',
    );
  /** Filtro «Programa» del panel (`p_induccion`). */
  const coincideInduccion = (id: string, filtro: string | undefined): boolean => {
    const asignada = inscripciones.has(ciclos.clave(id, 'induccion'));
    const completa = induccionCompletada(id);
    return { asignada, sin_asignar: !asignada, completada: completa, pendiente: asignada && !completa, '': true }[filtro ?? ''] ?? true;
  };
  const archivos = new Map<string, Uint8Array>();
  const trabajadores: TrabajadorCertificado[] = [TRABAJADOR, OTRO_TRABAJADOR, TRABAJADOR_OTRA_EMPRESA, CONTRATISTA];
  /** Empresa contratista de cada contratista (`trabajadores.empresa_contratista_id`). */
  const empresaContratistaDe = new Map<string, string>();
  const requisitos: RequisitoRegistro[] = [];
  const archivosContratistas: ArchivoContratista[] = [];
  const bucketContratistas = new Map<string, Uint8Array>();
  const empresasContratistas: (EmpresaContratista & { empresaId: string })[] = [];
  const identificaciones: IdentificacionGuardada[] = [];
  const admins: AdminPrueba[] = [ADMIN, ADMIN_OTRA_EMPRESA];
  /** Formatos digitales (las pruebas agregan los suyos), respuestas, archivos del bucket y perfiles laborales. */
  const formatos: FormatoDefinicion[] = [];
  const formatosRespuestas: RespuestaFormato[] = [];
  const archivosFormatos = new Map<string, { contenido: Uint8Array; tipo: string }>();
  const perfiles = new Map<string, PerfilLaboral>();
  const adminSesiones = new Map<string, { adminId: string; autenticadoEn: string; expiresAt: string }>();
  const otpEventos: { email: string; tipo: TipoEventoOtp; createdAt: string }[] = [];
  const loginFallos: (FalloLogin & { createdAt: string })[] = [];
  const correosEnviados: string[] = [];
  /** Cada envío con su URL de retorno y el verificador PKCE que "generó" Supabase. */
  const enlacesEnviados: { email: string; redirectTo: string; codeVerifier: string }[] = [];
  const enlacesAdmin = new Map<string, { email: string; codeVerifier: string; expiresAt: string }>();
  const auditoria: EntradaAuditoria[] = [];
  const empresas = [
    { id: EMPRESA.id, nombre: EMPRESA.nombre, codigo: CODIGO },
    { id: OTRA_EMPRESA.id, nombre: OTRA_EMPRESA.nombre, codigo: OTRA_EMPRESA.codigo },
  ];
  let secuencia = 0;
  /** Activas, retiradas y de prueba (0031). */
  const situaciones = crearSituacionesEnMemoria({ trabajadores, admins });
  /** Notificaciones del panel (0028): reglas por defecto de cada empresa y bandeja. */
  const notificaciones = crearNotificacionesEnMemoria({ ahora, empresas, trabajadores, admins, perfiles, situaciones });
  /** Reportes de actos y condiciones inseguras (0029): categorías y canal por defecto, reportes, historial y fotos. */
  const marca = crearMarcaEnMemoria(EMPRESA);
  /** Formularios de asistencia y empresas de origen (0034). */
  const asistencias = crearAsistenciasEnMemoria({
    empresaId: EMPRESA.id,
    trabajadores,
    situaciones,
    ciclos,
    programas,
    empresaContratistaDe: (id) => empresasContratistas.find((e) => e.id === empresaContratistaDe.get(id))?.nombre ?? null,
    proyecto: () => marca.empresa.proyectoNombre,
  });
  const reportes = crearReportesEnMemoria({ ahora, empresas, trabajadores, admins, perfiles, situaciones });
  /** Plazo de la capacitación (0033): la fecha se fija al inscribir, como el trigger de la base. */
  const plazoCapacitacion = crearPlazoCapacitacionEnMemoria({
    ahora,
    trabajadores,
    situaciones,
    ciclos,
    inscripciones,
    avanceDe,
    avisos: () => tareas.avisos,
  });
  /** Plazos, avisos a la persona y tarea diaria (0032). */
  const tareas = crearTareasEnMemoria({
    ahora,
    empresas,
    trabajadores,
    situaciones,
    ciclos,
    certificados,
    avanceDe,
    avanceInduccionDe,
    inscribir(trabajadorId) {
      const activo = programas.find((p) => p.audiencia === 'trabajador' && p.estado === 'publicado');
      if (activo) inscripciones.set(ciclos.clave(trabajadorId, 'trabajador'), activo.id);
      if (activo) plazoCapacitacion.alInscribir(trabajadorId, 'trabajador');
      reinducciones.set(trabajadorId, ahora().toISOString());
    },
  });

  /** Filtro `estado` de la lista: los estados, `por_vencer` del certificado y el plazo de la capacitación (0033). */
  function coincideEstado(t: TrabajadorCertificado, f: FilaCumplimiento, estado: string | undefined): boolean {
    if (!estado) return true;
    if (estado === 'por_vencer') return f.porVencer;
    if (estado === 'plazo_por_vencer') return plazoCapacitacion.estadoDe(t.id, t.empresaId) === 'por_vencer';
    if (estado === 'plazo_vencido') return plazoCapacitacion.estadoDe(t.id, t.empresaId) === 'vencido';
    return f.estado === estado;
  }

  /** Lo que mira `tareas_recordatorios`: pendientes obligatorias y la fecha del último avance en el ciclo actual. */
  function avanceDe(t: TrabajadorCertificado): AvancePersona {
    const publicado = (audiencia: Audiencia) =>
      programas.find((p) => p.empresaId === t.empresaId && p.audiencia === audiencia && p.estado === 'publicado')?.id ?? null;
    const ids = { trabajador: publicado('trabajador'), contratista: publicado('contratista') };
    const activo = programaDePersona(t, ids);
    const hechas = (activo ? actividadesEnOrden(activo) : []).map((a) => ({ a, r: registrosActividad.get(ciclos.clave(t.id, a.id)) }));
    const fechas = [
      REGISTRO_FALSO,
      reinducciones.get(t.id),
      ...hechas.map(({ r }) => r?.completadaAt),
      ...[...progresos].filter(([k]) => ciclos.claveActual(k, t.id)).map(([, p]) => p.updatedAt),
      ...intentos.filter((i) => i.trabajadorId === t.id && ciclos.esActual(t.id, i.id)).flatMap((i) => [i.iniciadoAt, i.finalizadoAt]),
    ];
    return {
      programaId: activo?.id ?? null,
      programa: [activo?.nombre, activo?.proyecto].filter(Boolean).join(' · '),
      completado: filaCumplimiento(t, ids).estado === 'completado',
      faltanObligatorias: hechas.some(({ a, r }) => a.obligatoria && r?.estado !== 'completada'),
      ultimoAvance:
        fechas
          .flatMap((f) => (f ? [f] : []))
          .sort()
          .at(-1) ?? REGISTRO_FALSO,
    };
  }

  /** Lo que mira `tareas_recordatorios_induccion` (0041): solo quien está inscrito en la inducción en su ciclo actual. */
  function avanceInduccionDe(t: TrabajadorCertificado): AvancePersona | null {
    const inscrito = inscripciones.get(ciclos.clave(t.id, 'induccion'));
    const activo = programas.find((p) => p.id === inscrito && p.audiencia === 'induccion') ?? null;
    if (!activo) return null;
    const hechas = actividadesEnOrden(activo).map((a) => ({ a, r: registrosActividad.get(ciclos.clave(t.id, a.id)) }));
    const fechas = [
      REGISTRO_FALSO,
      ...hechas.map(({ r }) => r?.completadaAt),
      ...[...progresos].filter(([k]) => ciclos.claveActual(k, t.id)).map(([, p]) => p.updatedAt),
      ...intentos.filter((i) => i.trabajadorId === t.id && ciclos.esActual(t.id, i.id)).flatMap((i) => [i.iniciadoAt, i.finalizadoAt]),
    ];
    return {
      programaId: activo.id,
      programa: [activo.nombre, activo.proyecto].filter(Boolean).join(' · '),
      completado: !hechas.some(({ a, r }) => a.obligatoria && r?.estado !== 'completada'),
      faltanObligatorias: hechas.some(({ a, r }) => a.obligatoria && r?.estado !== 'completada'),
      ultimoAvance:
        fechas
          .flatMap((f) => (f ? [f] : []))
          .sort()
          .at(-1) ?? REGISTRO_FALSO,
    };
  }

  /** Programa con el que se mide a la persona: el publicado de su audiencia (como `admin_estado_personas`, 0025). */
  function programaDePersona(t: TrabajadorCertificado, programas: ProgramasPorAudiencia): ProgramaEmpresa | null {
    const [propio, id] = t.tipo === 'Contratista' ? [programaContratistas, programas.contratista] : [programa, programas.trabajador];
    return propio && propio.id === id ? propio : null;
  }

  /** Misma condición que `p_formatos_pendientes` de `admin_listar_personas`: los formatos de su programa. */
  function formatosPendientesDe(trabajadorId: string, activo: ProgramaEmpresa | null): boolean {
    const ids = activo ? actividadesEnOrden(activo).flatMap((a) => (a.tipo === 'formato' && a.formatoId ? [a.formatoId] : [])) : [];
    return ids.some(
      (id) =>
        !formatosRespuestas.some((r) => r.trabajadorId === trabajadorId && r.formatoId === id && ciclos.cuentaFormato(trabajadorId, r.id)),
    );
  }

  /** Curso principal: la primera evaluación del programa (sola o dentro de un módulo). */
  const cursoPrincipalDe = (actividades: readonly Actividad[]) =>
    actividades.flatMap((a) => (a.tipo === 'evaluacion' || (a.tipo === 'modulo' && a.config.evaluacion) ? [a.cursoId] : []))[0] ?? null;

  /** Misma lógica que la función SQL `admin_estado_personas` (para el panel en memoria). */
  function filaCumplimiento(t: TrabajadorCertificado, programas: ProgramasPorAudiencia): FilaCumplimiento {
    const activo = programaDePersona(t, programas);
    const programaId = activo?.id ?? null;
    const actividades = activo ? actividadesEnOrden(activo) : [];
    const cursoId = cursoPrincipalDe(actividades);
    const registros = actividades.flatMap((a) => {
      const r = registrosActividad.get(ciclos.clave(t.id, a.id));
      return r ? [r] : [];
    });
    const progreso = cursoId ? (progresos.get(ciclos.clave(t.id, cursoId)) ?? null) : null;
    const propios = intentos.filter((i) => i.trabajadorId === t.id && i.cursoId === cursoId && ciclos.esActual(t.id, i.id));
    const mejor = [...propios].filter((i) => i.puntaje !== null).sort((a, b) => (b.puntaje ?? 0) - (a.puntaje ?? 0))[0];
    const identificacion = identificaciones.some((i) => i.trabajadorId === t.id && i.cursoId === cursoId && ciclos.esActual(t.id, i.id));
    const propiosCert = certificados.filter((c) => c.trabajadorId === t.id).map(tareas.conVencimiento);
    const ciclo = ciclos.de(t.id).ciclo;
    const actual = propiosCert.find((c) => c.programaId === programaId && c.ciclo === ciclo && c.archivadoAt === null) ?? null;
    const previos = propiosCert.filter((c) => c.ciclo < ciclo).reverse();
    const certificado = certificadoDeReferencia(actual, previos, audienciaDeTipo(t.tipo));
    const hoy = fechaBogota(ahora());
    const estado = estadoTrabajador({
      actividadIniciada: registros.length > 0,
      progreso,
      intentos: propios,
      identificacion,
      certificado,
      delCicloActual: actual !== null,
      hoy,
    });
    const aviso = (tareas.ajustes.get(t.empresaId) ?? PLAZOS_POR_DEFECTO).avisoVencimientoDias;
    return {
      trabajadorId: t.id,
      cedula: t.cedula,
      nombre: t.nombre,
      cargo: t.cargo,
      tipo: t.tipo === 'Trabajador' || t.tipo === 'Contratista' ? t.tipo : null,
      empresaContratista: empresasContratistas.find((e) => e.id === empresaContratistaDe.get(t.id))?.nombre ?? null,
      registradoAt: REGISTRO_FALSO,
      sinFechaExpedicion: t.fechaExpedicion === null,
      programaId,
      actividadesCompletadas: registros.filter((r) => r.estado === 'completada').length,
      actividadesTotal: actividades.length,
      porcentajeVideo: progreso?.porcentaje ?? 0,
      videoCompletado: progreso?.completadoAt != null,
      intentosUsados: propios.filter((i) => !i.archivado && i.finalizadoAt !== null).length,
      mejorPuntaje: mejor?.puntaje ?? null,
      totalPreguntas: mejor?.total ?? null,
      peligros: identificacion,
      certificadoCodigo: certificado?.codigo ?? null,
      certificadoFecha: certificado?.datos.fecha ?? null,
      certificadoRevocado: certificado?.revocado ?? false,
      estado,
      ciclo,
      certificadoVenceEl: certificado?.venceEl ?? null,
      porVencer: estado === 'completado' && certificado?.venceEl != null && diasEntre(hoy, certificado.venceEl) <= aviso,
      ...situaciones.de(t.id),
    };
  }

  const actualizarIntento = (id: string, cambios: Partial<Intento>) => {
    const i = intentos.findIndex((x) => x.id === id);
    const actual = intentos[i];
    if (actual) intentos[i] = { ...actual, ...cambios };
  };

  const vacunas = crearVacunasEnMemoria({
    archivos: archivosContratistas,
    auditoria,
    vigentes: (empresaId) =>
      new Set(
        trabajadores.filter((t) => t.empresaId === empresaId && t.tipo === 'Contratista' && situaciones.vigente(t.id)).map((t) => t.id),
      ),
  });

  const repos: Repositories = {
    plazoCapacitacion: plazoCapacitacion.repo,
    respuestasEvaluacion: crearRespuestasEvaluacionEnMemoria({
      intentos,
      respuestas,
      versiones,
      preguntasDe,
      tituloDe: (cursoId) => cursos.find((c) => c.id === cursoId)?.titulo ?? '',
    }),
    notificaciones: notificaciones.repo,
    reportes: reportes.repo,
    marca: marca.repo,
    asistencias: asistencias.repo,
    empresasOrigen: asistencias.empresasRepo,
    vacunas: vacunas.repo,
    plazos: tareas.plazosRepo,
    avisos: tareas.avisosRepo,
    tareas: { ...tareas.tareasRepo, plazos: plazoCapacitacion.tareasPlazos },
    empresas: {
      async findByCodigoAcceso(codigo) {
        if (codigo === CODIGO) return { id: EMPRESA.id, nombre: EMPRESA.nombre };
        // La otra empresa (sin programa ni cursos): para las pruebas de aislamiento (IDOR).
        return codigo === OTRA_EMPRESA.codigo ? { id: OTRA_EMPRESA.id, nombre: OTRA_EMPRESA.nombre } : null;
      },
      async findParaCertificado(empresaId) {
        const vigenciaMeses = (tareas.ajustes.get(empresaId) ?? PLAZOS_POR_DEFECTO).vigenciaMeses;
        return empresaId === EMPRESA.id ? { ...marca.empresa, vigenciaMeses } : null;
      },
    },
    trabajadores: {
      async findByEmpresaYCedula(empresaId, cedula) {
        const t = trabajadores.find((x) => x.empresaId === empresaId && x.cedula === cedula);
        return t
          ? {
              id: t.id,
              empresaId: t.empresaId,
              nombre: t.nombre,
              fechaExpedicion: t.fechaExpedicion,
              tipo: t.tipo ?? 'Trabajador',
              situacion: situaciones.de(t.id).situacion,
            }
          : null;
      },
      async findParaCertificado(trabajadorId) {
        return trabajadores.find((t) => t.id === trabajadorId) ?? null;
      },
      async findDeEmpresa(id, empresaId) {
        return trabajadores.find((t) => t.id === id && t.empresaId === empresaId) ?? null;
      },
      async crear(empresaId, datos) {
        if (trabajadores.some((t) => t.empresaId === empresaId && t.cedula === datos.cedula)) return 'cedula_duplicada';
        const nuevo: TrabajadorCertificado = { id: uuid(5000 + trabajadores.length), empresaId, ...datos };
        trabajadores.push(nuevo);
        return nuevo;
      },
      async actualizar(id, empresaId, cambios) {
        const i = trabajadores.findIndex((t) => t.id === id && t.empresaId === empresaId);
        const actual = trabajadores[i];
        if (!actual) return null;
        if (cambios.cedula && trabajadores.some((t) => t.empresaId === empresaId && t.cedula === cambios.cedula && t.id !== id)) {
          return 'cedula_duplicada';
        }
        const actualizado = { ...actual, ...cambios };
        trabajadores[i] = actualizado;
        // Como `aColumnasTrabajador`: volver a Trabajador suelta la empresa contratista.
        if (cambios.tipo === 'Trabajador') empresaContratistaDe.delete(id);
        return actualizado;
      },
      async listCedulas(empresaId) {
        return new Set(trabajadores.filter((t) => t.empresaId === empresaId).map((t) => t.cedula));
      },
      async upsertMuchos(empresaId, filas) {
        for (const fila of filas) {
          const i = trabajadores.findIndex((t) => t.empresaId === empresaId && t.cedula === fila.cedula);
          const actual = trabajadores[i];
          const fechaExpedicion = fila.fechaExpedicion ?? actual?.fechaExpedicion ?? null;
          const { perfil, ...datos } = fila;
          const id = actual?.id ?? uuid(5000 + trabajadores.length);
          if (actual) trabajadores[i] = { ...actual, ...datos, fechaExpedicion };
          else trabajadores.push({ id, empresaId, ...datos, fechaExpedicion });
          if (fila.empresaContratistaId) empresaContratistaDe.set(id, fila.empresaContratistaId);
          // Como `filaUpsertTrabajador`: una fila Trabajador suelta la empresa contratista.
          if (fila.tipo === 'Trabajador') empresaContratistaDe.delete(id);
          if (perfil) {
            const limpio = Object.fromEntries(Object.entries(perfil).filter(([, v]) => v !== undefined));
            perfiles.set(id, { ...(perfiles.get(id) ?? PERFIL_LABORAL_VACIO), ...limpio });
          }
        }
      },
    },
    situaciones: situaciones.repo,
    sesiones: {
      async create({ trabajadorId, tokenHash, expiresAt }) {
        sesiones.set(tokenHash, { trabajadorId, expiresAt });
      },
      async findActivaPorHash(tokenHash, momento) {
        const s = sesiones.get(tokenHash);
        const t = s && trabajadores.find((x) => x.id === s.trabajadorId);
        if (!s || !t || s.expiresAt <= momento || situaciones.retirada(t.id)) return null;
        return { trabajadorId: t.id, empresaId: t.empresaId, nombre: t.nombre, audiencia: audienciaDeTipo(t.tipo) };
      },
      async deleteByHash(tokenHash) {
        sesiones.delete(tokenHash);
      },
      async deleteDeTrabajador(trabajadorId) {
        for (const [hash, s] of sesiones) if (s.trabajadorId === trabajadorId) sesiones.delete(hash);
      },
      async deleteVencidas(trabajadorId, momento) {
        for (const [hash, s] of sesiones) if (s.trabajadorId === trabajadorId && s.expiresAt <= momento) sesiones.delete(hash);
      },
    },
    cursos: {
      async findActivoDeEmpresa(cursoId, empresaId) {
        const curso = cursos.find((c) => c.id === cursoId && c.empresaId === empresaId);
        return curso ? conVideo(curso) : null;
      },
      async listActivosDeEmpresa(empresaId) {
        return cursos.filter((c) => c.empresaId === empresaId).map(conVideo);
      },
    },
    videos: {
      async listar(empresaId) {
        return videos.filter((v) => v.empresaId === empresaId);
      },
      async find(id, empresaId) {
        return videos.find((v) => v.id === id && v.empresaId === empresaId) ?? null;
      },
      async crear({ creadoPor: _creadoPor, ...v }) {
        if (videos.some((x) => x.empresaId === v.empresaId && x.streamUid === v.streamUid)) return 'duplicado';
        const nuevo: VideoRegistro = { ...v, id: crypto.randomUUID(), createdAt: ahora().toISOString() };
        videos.push(nuevo);
        return nuevo;
      },
      async actualizar(id, cambios) {
        const i = videos.findIndex((v) => v.id === id);
        const actual = videos[i];
        if (!actual) throw new Error('video inexistente');
        videos[i] = { ...actual, ...cambios };
        return videos[i] ?? actual;
      },
      async asignarACurso(cursoId, videoId) {
        videoDeCurso.set(cursoId, videoId);
      },
    },
    progreso: {
      async find(trabajadorId, cursoId) {
        return progresos.get(ciclos.clave(trabajadorId, cursoId)) ?? null;
      },
      async ensure(trabajadorId, cursoId) {
        const clave = ciclos.clave(trabajadorId, cursoId);
        const existente = progresos.get(clave);
        if (existente) return existente;
        const nuevo: RegistroProgreso = {
          id: `progreso-${++secuencia}`,
          trabajadorId,
          cursoId,
          segundosVistos: 0,
          maxPosicion: 0,
          porcentaje: 0,
          completadoAt: null,
          updatedAt: ahora().toISOString(),
        };
        progresos.set(clave, nuevo);
        return nuevo;
      },
      async updateSiNoCambio(id, versionLeida, cambios) {
        const [clave, actual] = [...progresos].find(([, p]) => p.id === id) ?? [];
        if (!clave || !actual || actual.updatedAt !== versionLeida) return null;
        const actualizado: RegistroProgreso = { ...actual, ...cambios };
        progresos.set(clave, actualizado);
        return actualizado;
      },
      async reiniciar(trabajadorId, cursoId, updatedAt) {
        const clave = ciclos.clave(trabajadorId, cursoId);
        const actual = progresos.get(clave);
        if (actual) {
          progresos.set(clave, { ...actual, segundosVistos: 0, maxPosicion: 0, porcentaje: 0, completadoAt: null, updatedAt });
        }
      },
      async listDeTrabajador(trabajadorId, cursoIds) {
        return [...progresos].flatMap(([k, p]) => (ciclos.claveActual(k, trabajadorId) && cursoIds.includes(p.cursoId) ? [p] : []));
      },
    },
    evaluacion: {
      async listPreguntasActivas(versionId) {
        return preguntasDe.get(versionId) ?? [];
      },
      async findPreguntas(ids) {
        const todas = new Map([...preguntasDe.values()].flat().map((p) => [p.id, p]));
        return [...todas.values()].filter((p) => ids.includes(p.id));
      },
      async findVersion(versionId) {
        return versiones.find((v) => v.id === versionId) ?? null;
      },
      async findVersionPublicada(cursoId) {
        return versiones.find((v) => v.cursoId === cursoId && v.estado === 'publicado') ?? null;
      },
      async findAsignacion(trabajadorId, cursoId) {
        return asignaciones.get(ciclos.clave(trabajadorId, cursoId)) ?? null;
      },
      async asignar(trabajadorId, cursoId, versionId) {
        const clave = ciclos.clave(trabajadorId, cursoId);
        if (!asignaciones.has(clave)) asignaciones.set(clave, versionId);
        return asignaciones.get(clave) ?? versionId;
      },
      async listIntentos(trabajadorId, cursoId) {
        return intentos.filter((i) => i.trabajadorId === trabajadorId && i.cursoId === cursoId && ciclos.esActual(trabajadorId, i.id));
      },
      async listIntentosVigentes(trabajadorId, cursoId) {
        return intentos.filter(
          (i) => i.trabajadorId === trabajadorId && i.cursoId === cursoId && ciclos.esActual(trabajadorId, i.id) && !i.archivado,
        );
      },
      async findIntento(id) {
        return intentos.find((i) => i.id === id) ?? null;
      },
      async crearIntento({ trabajadorId, cursoId, versionId, preguntasIds }) {
        const abierto = intentos.some(
          (i) =>
            i.trabajadorId === trabajadorId &&
            i.cursoId === cursoId &&
            ciclos.esActual(trabajadorId, i.id) &&
            !i.archivado &&
            i.finalizadoAt === null,
        );
        if (abierto) return null;
        const nuevo: Intento = {
          id: uuid(9000 + intentos.length),
          trabajadorId,
          cursoId,
          versionId,
          preguntasIds: [...preguntasIds],
          iniciadoAt: ahora().toISOString(),
          finalizadoAt: null,
          puntaje: null,
          total: null,
          aprobado: null,
          archivado: false,
        };
        intentos.push(nuevo);
        ciclos.anotar(trabajadorId, nuevo.id);
        return nuevo;
      },
      async cerrarIntento(intentoId, cierre) {
        const intento = intentos.find((i) => i.id === intentoId);
        if (!intento || intento.finalizadoAt !== null || intento.archivado) return false;
        // Las de un intento que quedó a medias se reemplazan (0043).
        for (let i = respuestas.length - 1; i >= 0; i--) if (respuestas[i]?.intentoId === intentoId) respuestas.splice(i, 1);
        respuestas.push(...cierre.respuestas.map((r) => ({ intentoId, ...r })));
        actualizarIntento(intentoId, {
          finalizadoAt: cierre.finalizadoAt,
          puntaje: cierre.puntaje,
          total: cierre.total,
          aprobado: cierre.aprobado,
        });
        return true;
      },
      async archivarIntentos(trabajadorId, cursoId) {
        for (const i of intentos) {
          if (i.trabajadorId === trabajadorId && i.cursoId === cursoId && ciclos.esActual(trabajadorId, i.id))
            actualizarIntento(i.id, { archivado: true });
        }
      },
      async listRespuestasParaRevision(trabajadorId, cursoId) {
        const ultimo = intentos
          .filter(
            (i) =>
              i.trabajadorId === trabajadorId && i.cursoId === cursoId && ciclos.esActual(trabajadorId, i.id) && i.finalizadoAt !== null,
          )
          .sort((a, b) => (b.finalizadoAt ?? '').localeCompare(a.finalizadoAt ?? ''))[0];
        if (!ultimo?.finalizadoAt) return [];
        const respondidaAt = ultimo.finalizadoAt;
        return respuestas
          .filter((r) => r.intentoId === ultimo.id && r.correcta === null)
          .map((r) => {
            const pregunta = preguntas.find((p) => p.id === r.preguntaId);
            return {
              preguntaId: r.preguntaId,
              enunciado: pregunta?.enunciado ?? '',
              orden: pregunta ? preguntas.indexOf(pregunta) + 1 : null,
              texto: r.texto,
              opciones: r.opcionIds.map((id) => pregunta?.opciones.find((o) => o.id === id)?.texto ?? ''),
              respondidaAt,
            };
          });
      },
    },
    certificados: {
      async findByTrabajadorPrograma(trabajadorId, programaId) {
        const { ciclo } = ciclos.de(trabajadorId);
        const c = certificados.find(
          (x) => x.trabajadorId === trabajadorId && x.programaId === programaId && x.ciclo === ciclo && x.archivadoAt === null,
        );
        return c ? tareas.conVencimiento(c) : null;
      },
      async listDeTrabajador(trabajadorId) {
        return certificados
          .filter((c) => c.trabajadorId === trabajadorId)
          .map(tareas.conVencimiento)
          .reverse();
      },
      async findByCodigo(codigo) {
        const c = certificados.find((x) => x.codigo === codigo);
        return c ? tareas.conVencimiento(c) : null;
      },
      async crear(nuevo) {
        if (nuevo.codigo !== undefined && certificados.some((c) => c.codigo === nuevo.codigo)) return { kind: 'codigo_repetido' };
        const { ciclo } = ciclos.de(nuevo.trabajadorId);
        // Índice único parcial (0021, con ciclo desde 0032): solo cuentan los no archivados.
        if (
          certificados.some(
            (c) =>
              c.trabajadorId === nuevo.trabajadorId && c.programaId === nuevo.programaId && c.ciclo === ciclo && c.archivadoAt === null,
          )
        ) {
          return { kind: 'ya_existe' };
        }
        // Como `certificado_emitir_consecutivo` (0040): el número se gasta solo si el certificado se crea.
        const { prefijoConsecutivo, codigo: aleatorio, ...resto } = nuevo;
        const codigo = prefijoConsecutivo
          ? `${prefijoConsecutivo}-${String(certificados.filter((c) => c.codigo.startsWith(`${prefijoConsecutivo}-`)).length + 1).padStart(4, '0')}`
          : (aleatorio ?? '');
        const certificado: Certificado = {
          ...resto,
          codigo,
          venceEl: nuevo.venceEl ?? null,
          ciclo,
          id: uuid(8000 + certificados.length),
          pdfPath: null,
          revocado: false,
          revocadoAt: null,
          revocadoMotivo: null,
          archivadoAt: null,
        };
        certificados.push(certificado);
        return { kind: 'creado', certificado };
      },
      async setPdfPath(id, pdfPath) {
        const i = certificados.findIndex((c) => c.id === id);
        const actual = certificados[i];
        if (actual) certificados[i] = { ...actual, pdfPath };
      },
      async revocar(id, revocadoAt, motivo) {
        const i = certificados.findIndex((c) => c.id === id && !c.revocado);
        const actual = certificados[i];
        if (!actual) return false;
        certificados[i] = { ...actual, revocado: true, revocadoAt, revocadoMotivo: motivo };
        return true;
      },
      async archivar(id, archivadoAt) {
        const i = certificados.findIndex((c) => c.id === id && c.archivadoAt === null);
        const actual = certificados[i];
        // CHECK certificados_archivado_sin_vigencia (0021).
        if (!actual || !(actual.revocado || actual.venceEl !== null)) return false;
        certificados[i] = { ...actual, archivadoAt };
        return true;
      },
    },
    archivos: {
      async subirPdf(path, contenido) {
        archivos.set(path, contenido);
      },
      async descargarPdf(path) {
        return archivos.get(path) ?? null;
      },
    },
    peligros: {
      async listCatalogoActivo() {
        return CATALOGO.filter((p) => p.activo).map(({ id, categoria, nombre, orden }) => ({ id, categoria, nombre, orden }));
      },
      async findIdentificacion(trabajadorId, cursoId) {
        return (
          identificaciones.find((i) => i.trabajadorId === trabajadorId && i.cursoId === cursoId && ciclos.esActual(trabajadorId, i.id)) ??
          null
        );
      },
      async crearIdentificacion(nueva) {
        if (
          identificaciones.some(
            (i) => i.trabajadorId === nueva.trabajadorId && i.cursoId === nueva.cursoId && ciclos.esActual(nueva.trabajadorId, i.id),
          )
        )
          return null;
        const guardada: IdentificacionGuardada = {
          id: uuid(6000 + identificaciones.length),
          trabajadorId: nueva.trabajadorId,
          cursoId: nueva.cursoId,
          area: nueva.area,
          actividad: nueva.actividad,
          observaciones: nueva.observaciones,
          createdAt: ahora().toISOString(),
          respuestas: nueva.respuestas ?? null,
          datosPersona: nueva.datosPersona ?? null,
          items: nueva.items.map((item) => {
            const peligro = CATALOGO.find((p) => p.id === item.peligroId);
            if (!peligro) throw new Error('peligro inexistente');
            return { ...item, categoria: peligro.categoria, peligro: peligro.nombre };
          }),
        };
        identificaciones.push(guardada);
        ciclos.anotar(nueva.trabajadorId, guardada.id);
        return guardada;
      },
      async listIdentificaciones(empresaId, cursoId) {
        return identificaciones
          .filter((i) => i.cursoId === cursoId && !situaciones.esPrueba(i.trabajadorId))
          .flatMap((i) => {
            const t = trabajadores.find((x) => x.id === i.trabajadorId && x.empresaId === empresaId);
            return t ? [{ ...i, trabajador: { nombre: t.nombre, cedula: t.cedula, cargo: t.cargo } }] : [];
          })
          .reverse();
      },
    },
    admins: {
      async findActivoPorEmail(email) {
        return admins.find((a) => a.email === email) ?? null;
      },
    },
    adminSesiones: {
      async create({ adminId, tokenHash, autenticadoEn, expiresAt }) {
        adminSesiones.set(tokenHash, { adminId, autenticadoEn, expiresAt });
      },
      async findActivaPorHash(tokenHash, momento) {
        const s = adminSesiones.get(tokenHash);
        const admin = s && admins.find((a) => a.id === s.adminId);
        const empresa = admin && empresas.find((e) => e.id === admin.empresaId);
        if (!s || !admin || !empresa || s.expiresAt <= momento) return null;
        return {
          adminId: admin.id,
          email: admin.email,
          nombre: admin.nombre,
          empresaId: empresa.id,
          empresaNombre: empresa.nombre,
          codigoEmpresa: empresa.codigo,
          rol: admin.rol ?? 'sst',
          autenticadoEn: s.autenticadoEn,
          expiraEn: s.expiresAt,
        };
      },
      async deleteByHash(tokenHash) {
        adminSesiones.delete(tokenHash);
      },
      async deleteVencidas(adminId, momento) {
        for (const [hash, s] of adminSesiones) if (s.adminId === adminId && s.expiresAt <= momento) adminSesiones.delete(hash);
      },
    },
    otpEventos: {
      async registrar(email, tipo, momento) {
        otpEventos.push({ email, tipo, createdAt: momento });
      },
      async contarDesde(email, tipo, desde) {
        return otpEventos.filter((e) => e.email === email && e.tipo === tipo && e.createdAt >= desde).length;
      },
    },
    loginEventos: {
      async registrarFallo(fallo, momento) {
        loginFallos.push({ ...fallo, createdAt: momento });
      },
      async contarFallosDesde(claveHash, desde) {
        return loginFallos.filter((e) => e.claveHash === claveHash && e.createdAt >= desde).length;
      },
      async contarFallosCedulaDesde(cedulaHash, desde) {
        return loginFallos.filter((e) => e.cedulaHash === cedulaHash && e.createdAt >= desde).length;
      },
    },
    codigoCorreo: {
      async enviar(email, redirectTo) {
        correosEnviados.push(email);
        const codeVerifier = `verificador-${String(enlacesEnviados.length).padStart(4, '0')}-${'x'.repeat(40)}`;
        enlacesEnviados.push({ email, redirectTo, codeVerifier });
        return { codeVerifier };
      },
      async verificar(_email, codigo) {
        return codigo === CODIGO_OTP_VALIDO;
      },
      async canjearEnlace(code, codeVerifier) {
        // Como Supabase: el code solo sirve con el verificador de su solicitud.
        if (code !== CODE_ENLACE_VALIDO) return null;
        return enlacesEnviados.find((e) => e.codeVerifier === codeVerifier)?.email ?? null;
      },
    },
    enlacesAdmin: {
      async crear({ id, email, codeVerifier, expiresAt }, momento) {
        enlacesAdmin.set(id, { email, codeVerifier, expiresAt });
        for (const [clave, e] of enlacesAdmin) if (e.expiresAt < momento) enlacesAdmin.delete(clave);
      },
      async consumir(id, momento) {
        const e = enlacesAdmin.get(id);
        enlacesAdmin.delete(id);
        return e && e.expiresAt > momento ? { email: e.email, codeVerifier: e.codeVerifier } : null;
      },
    },
    auditoria: {
      async registrar(entrada) {
        auditoria.push(entrada);
      },
    },
    consultasAdmin: {
      async resumen(empresaId, programas) {
        // Igual que `admin_resumen_personas` (0025): una fila por tipo, también en cero.
        const conteos = (tipo: TipoTrabajador) => {
          const filas = trabajadores
            .filter((t) => t.empresaId === empresaId && t.tipo === tipo && situaciones.vigente(t.id))
            .map((t) => filaCumplimiento(t, programas));
          return {
            personas: filas.length,
            completados: filas.filter((f) => f.estado === 'completado').length,
            enProgreso: filas.filter((f) => f.estado === 'en_progreso').length,
            sinIniciar: filas.filter((f) => f.estado === 'sin_iniciar').length,
            vencidos: filas.filter((f) => f.estado === 'vencido').length,
            porVencer: filas.filter((f) => f.porVencer).length,
            certificadosEmitidos: filas.filter((f) => f.certificadoCodigo !== null).length,
            certificadosRevocados: filas.filter((f) => f.certificadoRevocado).length,
            sinFechaExpedicion: filas.filter((f) => f.sinFechaExpedicion).length,
          };
        };
        return { Trabajador: conteos('Trabajador'), Contratista: conteos('Contratista') };
      },
      async resumenInduccion(empresaId, incluirPrueba = false) {
        const vigentes = trabajadores.filter(
          (t) => t.empresaId === empresaId && (situaciones.vigente(t.id) || (incluirPrueba && situaciones.esPrueba(t.id))),
        );
        const asignadas = vigentes.filter((t) => inscripciones.has(ciclos.clave(t.id, 'induccion'))).length;
        const completadas = vigentes.filter((t) => induccionCompletada(t.id)).length;
        return { asignadas, completadas, pendientes: asignadas - completadas };
      },
      async listar(consulta) {
        // Como `p_situacion` de `admin_listar_personas_situacion`: sin valor, solo las vigentes.
        const vigentesYPrueba = (id: string) => situaciones.vigente(id) || (consulta.incluirPrueba === true && situaciones.esPrueba(id));
        const enLista = { retirados: situaciones.retirada, prueba: situaciones.esPrueba, vigentes: vigentesYPrueba }[
          consulta.situacion ?? 'vigentes'
        ];
        const filas = trabajadores
          .filter((t) => t.empresaId === consulta.empresaId && enLista(t.id) && (t.tipo === 'Trabajador' || t.tipo === 'Contratista'))
          .map((t) => ({ t, f: filaCumplimiento(t, consulta.programas) }))
          .filter(
            ({ t, f }) =>
              (!consulta.buscar || f.nombre.toLowerCase().includes(consulta.buscar.toLowerCase()) || f.cedula.includes(consulta.buscar)) &&
              coincideEstado(t, f, consulta.estado) &&
              (!consulta.tipo || f.tipo === consulta.tipo) &&
              (!consulta.formatosPendientes || formatosPendientesDe(f.trabajadorId, programaDePersona(t, consulta.programas))) &&
              coincideInduccion(t.id, consulta.induccion),
          )
          .map(({ f }) => f)
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
        const desde = consulta.offset ?? 0;
        const pagina = consulta.limite === undefined ? filas.slice(desde) : filas.slice(desde, desde + consulta.limite);
        return { filas: pagina, total: filas.length };
      },
    },
    formatos: {
      async findFormato(id, empresaId) {
        return formatos.find((f) => f.id === id && f.empresaId === empresaId) ?? null;
      },
      async findRespuesta(trabajadorId, formatoId) {
        return (
          formatosRespuestas.findLast(
            (r) => r.trabajadorId === trabajadorId && r.formatoId === formatoId && ciclos.cuentaFormato(trabajadorId, r.id),
          ) ?? null
        );
      },
      async listEnviados(trabajadorId) {
        return formatosRespuestas
          .filter((r) => r.trabajadorId === trabajadorId && ciclos.cuentaFormato(trabajadorId, r.id))
          .map((r) => ({ formatoId: r.formatoId, enviadoAt: r.enviadoAt }));
      },
      async crearRespuesta(nueva) {
        const repetida = formatosRespuestas.some(
          (r) => r.trabajadorId === nueva.trabajadorId && r.formatoId === nueva.formatoId && ciclos.esActual(nueva.trabajadorId, r.id),
        );
        if (repetida) return 'duplicada';
        const creada: RespuestaFormato = {
          id: uuid(9700 + formatosRespuestas.length),
          trabajadorId: nueva.trabajadorId,
          formatoId: nueva.formatoId,
          datos: nueva.datos,
          firmaPath: nueva.firmaPath,
          firmaTipo: nueva.firmaTipo ?? 'trazo',
          pdfPath: nueva.pdfPath,
          enviadoAt: nueva.enviadoAt,
          hashSha256: nueva.hashSha256,
        };
        formatosRespuestas.push(creada);
        ciclos.anotar(nueva.trabajadorId, creada.id);
        return creada;
      },
      async findPerfilLaboral(trabajadorId) {
        return perfiles.get(trabajadorId) ?? PERFIL_LABORAL_VACIO;
      },
      async completarPerfilLaboral(trabajadorId, datos) {
        // Igual que la base: solo llena lo que estaba vacío.
        const actual: Record<string, unknown> = { ...(perfiles.get(trabajadorId) ?? PERFIL_LABORAL_VACIO) };
        for (const [clave, valor] of Object.entries(datos)) if (actual[clave] === null && valor !== undefined) actual[clave] = valor;
        perfiles.set(trabajadorId, actual as unknown as PerfilLaboral);
      },
      async respuestasPorCodigo(trabajadorId, empresaId) {
        const mapa = new Map<string, DatosFormato>();
        for (const r of formatosRespuestas) {
          const f = formatos.find((x) => x.id === r.formatoId);
          if (r.trabajadorId === trabajadorId && f?.empresaId === empresaId) mapa.set(f.codigo, r.datos);
        }
        return mapa;
      },
      async findFormatoPorCodigo(empresaId, codigo) {
        return formatos.find((f) => f.empresaId === empresaId && f.codigo === codigo) ?? null;
      },
      async listRespuestasDeFormato(formatoId) {
        return formatosRespuestas.filter((r) => r.formatoId === formatoId).map((r) => ({ trabajadorId: r.trabajadorId, datos: r.datos }));
      },
      async listTrabajadoresConPerfil(empresaId) {
        return trabajadores
          .filter((t) => t.empresaId === empresaId && t.tipo === 'Trabajador' && situaciones.vigente(t.id))
          .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'))
          .map((t) => ({
            id: t.id,
            cedula: t.cedula,
            nombre: t.nombre,
            cargo: t.cargo,
            perfil: perfiles.get(t.id) ?? PERFIL_LABORAL_VACIO,
          }));
      },
      async subirArchivo(path, contenido, tipo) {
        // Igual que el bucket con `upsert: false`: no sobrescribe.
        if (archivosFormatos.has(path)) throw new Error(`ya existe ${path}`);
        archivosFormatos.set(path, { contenido, tipo });
      },
      async descargarArchivo(path) {
        return archivosFormatos.get(path)?.contenido ?? null;
      },
    },
    empresasContratistas: {
      async asegurar(empresaId, nuevas) {
        for (const e of nuevas) {
          if (!empresasContratistas.some((x) => x.empresaId === empresaId && x.nit === e.nit)) {
            empresasContratistas.push({ id: uuid(8000 + empresasContratistas.length), empresaId, ...e });
          }
        }
        return new Map(empresasContratistas.filter((x) => x.empresaId === empresaId).map((x) => [x.nit, x.id]));
      },
      async listar(empresaId) {
        return empresasContratistas.filter((x) => x.empresaId === empresaId).map(({ id, nombre, nit }) => ({ id, nombre, nit }));
      },
      async findDeTrabajador(trabajadorId) {
        const e = empresasContratistas.find((x) => x.id === empresaContratistaDe.get(trabajadorId));
        return e ? { id: e.id, nombre: e.nombre, nit: e.nit } : null;
      },
    },
    contratistas: {
      async listRequisitos(trabajadorId) {
        return requisitos.filter((r) => r.trabajadorId === trabajadorId);
      },
      async listArchivos(trabajadorId) {
        return archivosContratistas.filter((a) => a.trabajadorId === trabajadorId).reverse();
      },
      async findArchivo(id) {
        return archivosContratistas.find((a) => a.id === id) ?? null;
      },
      async guardarRequisito(trabajadorId, requisito, cambios, ahoraIso) {
        const i = requisitos.findIndex((r) => r.trabajadorId === trabajadorId && r.requisito === requisito);
        const base: RequisitoRegistro = requisitos[i] ?? {
          trabajadorId,
          requisito,
          estado: 'pendiente',
          fechaVigencia: null,
          noPoseeMotivo: null,
          novedadAt: null,
          novedadAceptadaAt: null,
          rechazoMotivo: null,
          revisadoAt: null,
          enviadoAt: null,
          updatedAt: ahoraIso,
        };
        const { novedadAceptadaPor: _n, revisadoPor: _r, ...columnas } = cambios;
        const nuevo: RequisitoRegistro = { ...base, ...columnas, updatedAt: ahoraIso };
        if (i >= 0) requisitos[i] = nuevo;
        else requisitos.push(nuevo);
        return nuevo;
      },
      async crearArchivo(a) {
        const repetida =
          a.claveIdempotencia !== null &&
          archivosContratistas.some((x) => x.trabajadorId === a.trabajadorId && x.claveIdempotencia === a.claveIdempotencia);
        if (repetida) return 'clave_duplicada';
        const nuevo: ArchivoContratista = { ...a, id: uuid(9000 + archivosContratistas.length), createdAt: ahora().toISOString() };
        archivosContratistas.push(nuevo);
        return nuevo;
      },
      async subirArchivo(path, contenido) {
        if (bucketContratistas.has(path)) throw new Error(`ya existe ${path}`);
        bucketContratistas.set(path, contenido);
      },
      async descartarArchivo(path) {
        bucketContratistas.delete(path);
      },
      async descargarArchivo(path) {
        return bucketContratistas.get(path) ?? null;
      },
      async listContratistasEmpresa(empresaId) {
        return trabajadores
          .filter((t) => t.empresaId === empresaId && t.tipo === 'Contratista' && situaciones.vigente(t.id))
          .sort((a, b) => a.nombre.localeCompare(b.nombre))
          .map((t) => {
            const e = empresasContratistas.find((x) => x.id === empresaContratistaDe.get(t.id));
            return {
              id: t.id,
              cedula: t.cedula,
              nombre: t.nombre,
              cargo: t.cargo,
              empresaContratista: e ? { id: e.id, nombre: e.nombre, nit: e.nit } : null,
            };
          });
      },
      async listClasesRiesgoEmpresa(empresaId) {
        const ids = new Set(trabajadores.filter((t) => t.empresaId === empresaId).map((t) => t.id));
        return new Map(
          archivosContratistas.flatMap((a) =>
            ids.has(a.trabajadorId) && a.metadatos?.requisito === 'arl_afiliacion'
              ? [[a.trabajadorId, a.metadatos.claseRiesgo] as const]
              : [],
          ),
        );
      },
      async listRequisitosEmpresa(empresaId) {
        const ids = new Set(trabajadores.filter((t) => t.empresaId === empresaId).map((t) => t.id));
        return requisitos.filter((r) => ids.has(r.trabajadorId));
      },
      async listCertificadosContratistas(empresaId) {
        const ids = new Set(programas.filter((p) => p.empresaId === empresaId && p.audiencia === 'contratista').map((p) => p.id));
        return certificados.filter((c) => c.programaId !== null && ids.has(c.programaId) && c.archivadoAt === null);
      },
      async listFormatosEnviados(formatoIds) {
        // Como el repositorio: solo las respuestas de contratistas.
        const contratistasIds = new Set(trabajadores.filter((t) => t.tipo === 'Contratista').map((t) => t.id));
        return formatosRespuestas
          .filter((r) => formatoIds.includes(r.formatoId) && contratistasIds.has(r.trabajadorId))
          .map(({ trabajadorId, formatoId }) => ({ trabajadorId, formatoId }));
      },
    },
    programas: {
      async findActivoDeEmpresa(empresaId, audiencia) {
        return programas.find((p) => p.empresaId === empresaId && p.audiencia === audiencia && p.estado === 'publicado') ?? null;
      },
      async findPorId(programaId) {
        return programas.find((p) => p.id === programaId) ?? null;
      },
      async findInscripcion(trabajadorId, audiencia) {
        return inscripciones.get(ciclos.clave(trabajadorId, audiencia)) ?? null;
      },
      async inscribir(trabajadorId, audiencia, programaId) {
        const clave = ciclos.clave(trabajadorId, audiencia);
        if (!inscripciones.has(clave)) {
          inscripciones.set(clave, programaId);
          plazoCapacitacion.alInscribir(trabajadorId, audiencia);
        }
        return inscripciones.get(clave) ?? programaId;
      },
      async asignarMasivo(empresaId, programaId) {
        let nuevas = 0;
        for (const t of trabajadores) {
          const clave = ciclos.clave(t.id, 'induccion');
          if (t.empresaId !== empresaId || !situaciones.vigente(t.id) || inscripciones.has(clave)) continue;
          inscripciones.set(clave, programaId);
          plazoCapacitacion.alInscribir(t.id, 'induccion');
          nuevas += 1;
        }
        return nuevas;
      },
      async listInscripciones(empresaId, audiencia) {
        return [...inscripciones.entries()].flatMap(([clave, programaId]) => {
          const [trabajadorId = '', aud] = clave.split('#')[0]?.split(':') ?? [];
          if (!ciclos.claveActual(clave, trabajadorId)) return [];
          const empresa = trabajadores.find((t) => t.id === trabajadorId)?.empresaId;
          return aud === audiencia && empresa === empresaId ? [{ trabajadorId, programaId }] : [];
        });
      },
      async listProgresoDeClaves(claves) {
        return [...registrosActividad].flatMap(([k, r]) => {
          if (!ciclos.claveActual(k, r.trabajadorId)) return [];
          const clave = claveDe(r.actividadId);
          return clave !== undefined && claves.includes(clave) ? [{ ...r, clave }] : [];
        });
      },
      async listProgreso(trabajadorId, actividadIds) {
        return [...registrosActividad].flatMap(([k, r]) =>
          ciclos.claveActual(k, trabajadorId) && actividadIds.includes(r.actividadId) ? [r] : [],
        );
      },
      async guardarProgreso(registros) {
        for (const r of registros) registrosActividad.set(ciclos.clave(r.trabajadorId, r.actividadId), r);
      },
    },
    contenido: {
      async borradorEvaluacion(cursoId, adminId) {
        const existente = versiones.find((v) => v.cursoId === cursoId && v.estado === 'borrador');
        if (existente) return existente.id;
        const baseV = versiones
          .filter((v) => v.cursoId === cursoId)
          .sort((a, b) => Number(b.estado === 'publicado') - Number(a.estado === 'publicado') || b.version - a.version)[0];
        const numero = Math.max(0, ...versiones.filter((v) => v.cursoId === cursoId).map((v) => v.version)) + 1;
        const id = crypto.randomUUID();
        versiones.push({
          id,
          cursoId,
          version: numero,
          estado: 'borrador',
          preguntasPorIntento: baseV?.preguntasPorIntento ?? 10,
          notaMinima: baseV?.notaMinima ?? 8,
          modoNota: baseV?.modoNota ?? 'puntaje',
          maxIntentos: baseV?.maxIntentos ?? 3,
          ordenFijo: baseV?.ordenFijo ?? false,
          basadaEn: baseV?.id ?? null,
          publicadoAt: null,
          publicadoPor: null,
          updatedAt: ahora().toISOString(),
        });
        void adminId;
        // Copia con ids nuevos (preguntas y opciones), como la función SQL.
        preguntasDe.set(
          id,
          (baseV ? (preguntasDe.get(baseV.id) ?? []) : []).map((p) => {
            const nueva = crypto.randomUUID();
            return { ...p, id: nueva, opciones: p.opciones.map((o) => ({ ...o, id: crypto.randomUUID() })) };
          }),
        );
        return id;
      },
      async publicarEvaluacion(versionId, adminId) {
        const i = versiones.findIndex((v) => v.id === versionId && v.estado === 'borrador');
        const borrador = versiones[i];
        if (!borrador) return false;
        versiones.forEach((v, j) => {
          if (v.cursoId === borrador.cursoId && v.estado === 'publicado') versiones[j] = { ...v, estado: 'archivado' };
        });
        versiones[i] = { ...borrador, estado: 'publicado', publicadoAt: ahora().toISOString(), publicadoPor: adminId };
        return true;
      },
      async descartarEvaluacion(versionId) {
        const i = versiones.findIndex((v) => v.id === versionId && v.estado === 'borrador');
        if (i < 0) return false;
        versiones.splice(i, 1);
        preguntasDe.delete(versionId);
        return true;
      },
      async listVersionesEvaluacion(cursoId) {
        return versiones.filter((v) => v.cursoId === cursoId).sort((a, b) => b.version - a.version);
      },
      async borradorPrograma(empresaId, audiencia, adminId) {
        const deLaPieza = programas.filter((p) => p.empresaId === empresaId && p.audiencia === audiencia);
        const existente = deLaPieza.find((p) => p.estado === 'borrador');
        if (existente) return existente.id;
        const baseP = [...deLaPieza].sort(
          (a, b) => Number(b.estado === 'publicado') - Number(a.estado === 'publicado') || b.version - a.version,
        )[0];
        if (!baseP) throw new Error('sin programa');
        void adminId;
        return copiarPrograma(baseP, Math.max(...deLaPieza.map((p) => p.version)) + 1).id;
      },
      async publicarPrograma(programaId, adminId) {
        const i = programas.findIndex((p) => p.id === programaId && p.estado === 'borrador');
        const borrador = programas[i];
        if (!borrador) return false;
        programas.forEach((p, j) => {
          if (p.empresaId === borrador.empresaId && p.audiencia === borrador.audiencia && p.estado === 'publicado') {
            programas[j] = { ...p, estado: 'archivado' };
          }
        });
        programas[i] = { ...borrador, estado: 'publicado', publicadoAt: ahora().toISOString() };
        void adminId;
        return true;
      },
      async descartarPrograma(programaId) {
        const i = programas.findIndex((p) => p.id === programaId && p.estado === 'borrador');
        if (i < 0) return false;
        programas.splice(i, 1);
        return true;
      },
      async actualizarConfigEvaluacion(versionId, config) {
        const i = versiones.findIndex((v) => v.id === versionId && v.estado === 'borrador');
        const v = versiones[i];
        if (!v) return false;
        versiones[i] = { ...v, ...config };
        return true;
      },
      // Como las funciones `contenido_*` de 0023: solo se escribe en un borrador.
      async crearPregunta(versionId, _cursoId, pregunta) {
        if (!esBorrador(versionId)) return null;
        const id = crypto.randomUUID();
        preguntasDe.set(versionId, [...(preguntasDe.get(versionId) ?? []), preguntaDePayload(id, pregunta)]);
        return id;
      },
      async reemplazarPregunta(versionId, _cursoId, preguntaId, pregunta) {
        if (!esBorrador(versionId)) return false;
        const lista = preguntasDe.get(versionId) ?? [];
        preguntasDe.set(
          versionId,
          lista.map((p) => (p.id === preguntaId ? preguntaDePayload(preguntaId, pregunta) : p)),
        );
        return true;
      },
      async eliminarPregunta(versionId, preguntaId) {
        if (!esBorrador(versionId)) return false;
        preguntasDe.set(
          versionId,
          (preguntasDe.get(versionId) ?? []).filter((p) => p.id !== preguntaId),
        );
        return true;
      },
      async findVersionDePregunta(preguntaId) {
        return [...preguntasDe.entries()].find(([, lista]) => lista.some((p) => p.id === preguntaId))?.[0] ?? null;
      },
      async ordenarPreguntas(versionId, preguntaIds) {
        if (!esBorrador(versionId)) return false;
        const lista = preguntasDe.get(versionId) ?? [];
        preguntasDe.set(
          versionId,
          preguntaIds.flatMap((id) => lista.filter((p) => p.id === id)),
        );
        return true;
      },
      async catalogoActividades(empresaId) {
        return programas
          .filter((p) => p.empresaId === empresaId)
          .flatMap((p) =>
            actividadesEnOrden(p).flatMap((a) =>
              a.tipo === 'formato' || a.tipo === 'documento'
                ? [
                    {
                      id: a.id,
                      clave: p.claves[a.id] ?? a.id,
                      audiencia: p.audiencia,
                      programaVersion: p.version,
                      tipo: a.tipo,
                      titulo: a.titulo,
                      codigo: a.codigo,
                      descripcion: a.descripcion,
                      config: configCruda(a),
                      formatoId: a.tipo === 'formato' ? a.formatoId : null,
                    },
                  ]
                : [],
            ),
          );
      },
      async editarActividad(actividadId, d) {
        return enBorrador(actividadId, (a) => {
          const base = { ...a, titulo: d.titulo, descripcion: d.descripcion?.trim() || null, obligatoria: d.obligatoria };
          if (base.tipo === 'modulo' && d.config) {
            return {
              ...base,
              cursoId: d.cursoId ?? base.cursoId,
              // El formulario vive en su columna: editar la configuración no lo toca.
              config: { ...base.config, evaluacion: d.config['evaluacion'] === true, peligros: d.config['peligros'] === true },
            };
          }
          if (base.tipo === 'documento' && d.config) return { ...base, config: configDocumento(d.config) };
          return base;
        });
      },
      async guardarFormularioAsistencia(actividadId, formulario) {
        const guardado = enBorrador(actividadId, (a) => {
          if (a.tipo !== 'modulo') return a;
          const { evaluacion, peligros } = a.config;
          return { ...a, config: { evaluacion, peligros, ...(formulario ? { formularioAsistencia: true } : {}) } };
        });
        const i = programas.findIndex((p) => p.claves[actividadId] !== undefined);
        const p = programas[i];
        if (!guardado || !p) return false;
        const formularios = Object.fromEntries(Object.entries(p.formularios).filter(([id]) => id !== actividadId));
        programas[i] = { ...p, formularios: formulario ? { ...formularios, [actividadId]: formulario } : formularios };
        return true;
      },
      async moverActividad(actividadId, direccion) {
        const lugar = ubicar(actividadId);
        if (!lugar || lugar.programa.estado !== 'borrador') return 'no_borrador';
        const lista = [...lugar.seccion.actividades].sort((x, y) => x.orden - y.orden);
        const i = lista.findIndex((x) => x.id === actividadId);
        const vecina = lista[i + direccion];
        const actual = lista[i];
        if (!vecina || !actual) return 'extremo';
        reemplazarSeccion(
          lugar,
          lista.map((x) => (x.id === actual.id ? { ...x, orden: vecina.orden } : x.id === vecina.id ? { ...x, orden: actual.orden } : x)),
        );
        return 'ok';
      },
      async agregarActividad(n) {
        const pi = programas.findIndex((p) => p.secciones.some((x) => x.id === n.seccionId));
        const programa = programas[pi];
        const seccion = programa?.secciones.find((x) => x.id === n.seccionId);
        if (!programa || !seccion || programa.estado !== 'borrador') return 'no_borrador';
        if (n.clave !== null && Object.values(programa.claves).includes(n.clave)) return 'duplicada';
        const id = crypto.randomUUID();
        const comunes = {
          id,
          seccionId: n.seccionId,
          codigo: n.codigo,
          titulo: n.titulo,
          descripcion: n.descripcion,
          orden: Math.max(0, ...seccion.actividades.map((x) => x.orden)) + 1,
          obligatoria: true,
          dependeDe: null,
        };
        const nueva: Actividad =
          n.tipo === 'documento'
            ? { ...comunes, tipo: 'documento', config: configDocumento(n.config) }
            : {
                ...comunes,
                tipo: 'formato',
                formatoId: n.formatoId,
                config: {
                  archivoUrl: String(n.config['archivo_url']),
                  formato: 'pdf',
                  peso: Number(n.config['peso'] ?? 0),
                  requiereFirma: n.config['requiere_firma'] === true,
                  modalidad: null,
                  duracion: null,
                  nombreArchivo: null,
                },
              };
        programas[pi] = {
          ...programa,
          claves: { ...programa.claves, [id]: n.clave ?? crypto.randomUUID() },
          secciones: programa.secciones.map((x) => (x.id === seccion.id ? { ...x, actividades: [...x.actividades, nueva] } : x)),
        };
        return { id };
      },
      async quitarActividad(actividadId) {
        const lugar = ubicar(actividadId);
        if (!lugar || lugar.programa.estado !== 'borrador') return 'no_borrador';
        const dependida = actividadesEnOrden(lugar.programa).some(
          (x) => x.dependeDe === actividadId || (x.tipo === 'asistencia' && x.config.actividadOrigenId === actividadId),
        );
        if (dependida) return 'dependida';
        const quitada = lugar.seccion.actividades.find((x) => x.id === actividadId);
        reemplazarSeccion(
          lugar,
          lugar.seccion.actividades
            .filter((x) => x.id !== actividadId)
            .map((x) => (quitada && x.orden > quitada.orden ? { ...x, orden: x.orden - 1 } : x)),
        );
        return 'ok';
      },
      async guardarEsquemaFormato(formatoId, empresaId, esquema) {
        esquemasGuardados.set(`${empresaId}:${formatoId}`, esquema);
      },
      async listVersionesPrograma(empresaId, audiencia) {
        return programas
          .filter((p) => p.empresaId === empresaId && p.audiencia === audiencia)
          .sort((a, b) => b.version - a.version)
          .map((p) => ({ id: p.id, version: p.version, estado: p.estado, nombre: p.nombre, publicadoAt: p.publicadoAt, updatedAt: '' }));
      },
    },
  };

  /** Programa y sección de una actividad. */
  function ubicar(actividadId: string) {
    for (const [pi, programa] of programas.entries()) {
      const seccion = programa.secciones.find((x) => x.actividades.some((a) => a.id === actividadId));
      if (seccion) return { pi, programa, seccion };
    }
    return null;
  }

  function reemplazarSeccion(lugar: NonNullable<ReturnType<typeof ubicar>>, actividades: readonly Actividad[]) {
    programas[lugar.pi] = {
      ...lugar.programa,
      secciones: lugar.programa.secciones.map((x) =>
        x.id === lugar.seccion.id ? { ...x, actividades: [...actividades].sort((m, n) => m.orden - n.orden) } : x,
      ),
    };
  }

  /** Cambia una actividad si su programa es un borrador (como las funciones de 0019). */
  function enBorrador(actividadId: string, cambio: (a: Actividad) => Actividad): boolean {
    const lugar = ubicar(actividadId);
    if (!lugar || lugar.programa.estado !== 'borrador') return false;
    reemplazarSeccion(
      lugar,
      lugar.seccion.actividades.map((a) => (a.id === actividadId ? cambio(a) : a)),
    );
    return true;
  }

  /** `config` en jsonb (snake_case), como la devuelve la base. */
  function configCruda(a: Actividad): Record<string, unknown> {
    if (a.tipo === 'formato') return { archivo_url: a.config.archivoUrl, peso: a.config.peso, requiere_firma: a.config.requiereFirma };
    if (a.tipo === 'documento') {
      return {
        requisito: a.config.requisito,
        vigencia_dias: a.config.vigenciaDias,
        permite_no_posee: a.config.permiteNoPosee,
        dosis: a.config.dosis,
      };
    }
    return {};
  }

  function configDocumento(raw: Readonly<Record<string, unknown>>): ConfigDocumento {
    const requisito = ACTIVIDADES_DOCUMENTO.find((r) => r === raw['requisito']) ?? 'cedula';
    const dosis = raw['dosis'];
    return {
      requisito,
      vigenciaDias: typeof raw['vigencia_dias'] === 'number' ? raw['vigencia_dias'] : null,
      permiteNoPosee: raw['permite_no_posee'] !== false,
      dosis:
        dosis !== null && typeof dosis === 'object'
          ? Object.fromEntries(VACUNAS.flatMap((v) => (v in dosis ? [[v, Number(Reflect.get(dosis, v))]] : [])))
          : null,
    };
  }

  /** Copia del programa con ids nuevos (misma clave por actividad; dependencias y asistencias reapuntadas). */
  function copiarPrograma(origen: ProgramaEmpresa, version: number): ProgramaEmpresa {
    const ids = new Map(actividadesEnOrden(origen).map((a) => [a.id, crypto.randomUUID()]));
    const nuevoId = (id: string) => ids.get(id) ?? id;
    const copia: ProgramaEmpresa = {
      ...origen,
      id: crypto.randomUUID(),
      version,
      estado: 'borrador',
      publicadoAt: null,
      claves: Object.fromEntries(Object.entries(origen.claves).map(([id, clave]) => [nuevoId(id), clave])),
      formularios: Object.fromEntries(Object.entries(origen.formularios).map(([id, f]) => [nuevoId(id), f])),
      secciones: origen.secciones.map((s) => {
        const seccionId = crypto.randomUUID();
        return {
          ...s,
          id: seccionId,
          actividades: s.actividades.map((a) => {
            const movida = { ...a, id: nuevoId(a.id), seccionId, dependeDe: a.dependeDe && nuevoId(a.dependeDe) };
            return movida.tipo === 'asistencia'
              ? { ...movida, config: { ...movida.config, actividadOrigenId: nuevoId(movida.config.actividadOrigenId) } }
              : movida;
          }),
        };
      }),
    };
    programas.push(copia);
    return copia;
  }

  /** Deja el video completado (requisito de la evaluación). */
  async function completarVideo(trabajadorId: string, cursoId: string) {
    const registro = await repos.progreso.ensure(trabajadorId, cursoId);
    progresos.set(ciclos.clave(trabajadorId, cursoId), {
      ...registro,
      segundosVistos: 100,
      maxPosicion: 100,
      porcentaje: 100,
      completadoAt: ahora().toISOString(),
    });
  }

  /** Deja la evaluación aprobada (10/10) con el video completo, sin pasar por el servicio. */
  async function aprobarEvaluacion(trabajadorId: string, cursoId: string) {
    await completarVideo(trabajadorId, cursoId);
    const id = uuid(9500 + intentos.length);
    ciclos.anotar(trabajadorId, id);
    intentos.push({
      id,
      trabajadorId,
      cursoId,
      versionId: versiones.find((v) => v.cursoId === cursoId && v.estado === 'publicado')?.id ?? versionUnoDe(cursoId),
      preguntasIds: PREGUNTAS.slice(0, 10).map((p) => p.id),
      iniciadoAt: ahora().toISOString(),
      finalizadoAt: ahora().toISOString(),
      puntaje: 10,
      total: 10,
      aprobado: true,
      archivado: false,
    });
  }

  return {
    repos,
    videos,
    esquemasGuardados,
    versiones,
    preguntasDe,
    programas,
    inscripciones,
    asignaciones,
    admins,
    formatos,
    formatosRespuestas,
    archivosFormatos,
    perfiles,
    registrosActividad,
    situaciones,
    plazoCapacitacion,
    sesiones,
    progresos,
    intentos,
    respuestas,
    certificados,
    archivos,
    trabajadores,
    empresasContratistas,
    empresaContratistaDe,
    requisitos,
    archivosContratistas,
    vacunas,
    bucketContratistas,
    identificaciones,
    adminSesiones,
    otpEventos,
    loginFallos,
    correosEnviados,
    enlacesEnviados,
    enlacesAdmin,
    auditoria,
    notificaciones,
    reportes,
    asistencias,
    marca,
    ciclos,
    tareas,
    completarVideo,
    aprobarEvaluacion,
  };
}

/** Configuración de servicios para pruebas: sin red (las imágenes no se descargan). */
export const CONFIG_PRUEBAS = {
  publicSiteUrl: 'http://localhost:4321',
  claveHmacLogin: 'clave-de-pruebas',
} as const;

// ── Evaluación SST-FOR-093 (0009): un ejemplo de cada tipo de pregunta, en el orden del formato ────────────────

const op = (p: number, o: number, esCorrecta: boolean, extra: { grupo?: string; fija?: boolean } = {}) => ({
  id: uuid(p, o),
  texto: `Opción ${p}.${o}`,
  esCorrecta,
  grupo: extra.grupo ?? null,
  fija: extra.fija ?? false,
});
const pregunta093 = (n: number, resto: Omit<PreguntaConOpciones, 'id' | 'enunciado'>): PreguntaConOpciones => ({
  id: uuid(100 + n),
  enunciado: `SST-FOR-093 pregunta ${n}`,
  ...resto,
});

/**
 * Estructura real del formato: 1 abierta (no se califica), 2–5 y 9–10 única (la 5 con "Todas las anteriores" fija),
 * 6 elegir 3 de 9 válidas, 7 EPP múltiple sin calificar, 8 y 12 elegir 2 de 4 válidas, 11 grupos (1 + 1).
 */
export const PREGUNTAS_093: readonly PreguntaConOpciones[] = [
  pregunta093(1, { tipo: 'abierta', califica: false, opciones: [] }),
  ...[2, 3, 4].map((n) => pregunta093(n, { tipo: 'unica', opciones: [1, 2, 3, 4].map((o) => op(100 + n, o, o === 2)) })),
  pregunta093(5, {
    tipo: 'unica',
    opciones: [1, 2, 3, 4, 5, 6].map((o) => op(105, o, o === 6, { fija: o === 6 })),
  }),
  pregunta093(6, { tipo: 'multiple_n', seleccionar: 3, opciones: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((o) => op(106, o, true)) }),
  pregunta093(7, {
    tipo: 'multiple_exacta',
    califica: false,
    opciones: [1, 2, 3, 4].map((o) => op(107, o, false, { fija: o === 4 })),
  }),
  pregunta093(8, { tipo: 'multiple_n', seleccionar: 2, opciones: [1, 2, 3, 4].map((o) => op(108, o, true)) }),
  pregunta093(9, { tipo: 'unica', opciones: [1, 2, 3].map((o) => op(109, o, o === 1)) }),
  pregunta093(10, { tipo: 'unica', opciones: [1, 2, 3, 4].map((o) => op(110, o, o === 2)) }),
  pregunta093(11, {
    tipo: 'grupos',
    grupos: [
      { id: 'trabajador', titulo: 'Obligación del trabajador', seleccionar: 1 },
      { id: 'empleador', titulo: 'Obligación del empleador', seleccionar: 1 },
    ],
    opciones: [1, 2, 3, 4].map((o) => op(111, o, true, { grupo: o <= 2 ? 'trabajador' : 'empleador' })),
  }),
  pregunta093(12, { tipo: 'multiple_n', seleccionar: 2, opciones: [1, 2, 3, 4].map((o) => op(112, o, true)) }),
];

/** El curso de la inducción configurado como el SST-FOR-093: 12 preguntas en orden, aprueba con 10. */
export const CURSO_093: CursoPrueba = { ...CURSO, preguntasPorIntento: 12, notaMinima: 10, ordenFijo: true };

/** Respuesta correcta (o incorrecta) a una pregunta del SST-FOR-093 según su tipo. */
export function respuesta093(p: PreguntaPublica, correcta: boolean) {
  const n = Number(p.id.slice(0, 8)) - 100;
  const ids = p.opciones.map((o) => o.id);
  switch (p.tipo) {
    case 'abierta':
      return { preguntaId: p.id, texto: 'Fundada en 2012; exploración geológica.' };
    case 'unica': {
      const buena = PREGUNTAS_093[n - 1]?.opciones.find((o) => o.esCorrecta)?.id ?? '';
      return { preguntaId: p.id, opcionIds: [correcta ? buena : (ids.find((id) => id !== buena) ?? '')] };
    }
    case 'multiple_n':
      // Todas son válidas: la incorrecta elige una de menos (y el servidor la rechaza), así que se usan válidas.
      return { preguntaId: p.id, opcionIds: ids.slice(0, p.seleccionar ?? 0) };
    case 'multiple_exacta':
      return { preguntaId: p.id, opcionIds: [uuid(107, 1), uuid(107, 2)] };
    case 'grupos':
      // Una de cada grupo. Todas las del grupo son válidas: no hay forma de fallarla eligiendo dentro de su grupo (una
      // opción en el grupo ajeno es un 400, ver evaluacionGrupos.test.ts).
      return { preguntaId: p.id, grupos: { trabajador: [uuid(111, 1)], empleador: [uuid(111, 3)] } };
  }
}

// ── Result (errores esperados) ─────────────────────────────────────────────────────────────────────────────

/** `true` si el valor es el `Err` de un `Result` (para tratar igual un error lanzado y uno devuelto). */
export function esErr(valor: unknown): valor is Err<unknown> {
  return typeof valor === 'object' && valor !== null && 'ok' in valor && valor.ok === false && 'error' in valor;
}

/** Valor de un `Result` que debe ser exitoso; si no, lanza su error (la prueba falla con el código). */
export function desenvolver<T>(resultado: Result<T>): T {
  if (!resultado.ok) throw resultado.error;
  return resultado.valor;
}

/** `desenvolver` de un caso de uso asíncrono. */
export async function valor<T>(promesa: Promise<Result<T>>): Promise<T> {
  return desenvolver(await promesa);
}
