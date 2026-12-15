import { omitir } from '@volador/shared/utilidades';
import {
  erroresVersion,
  type ConfigEvaluacion,
  type EvaluacionVersionAdmin,
  type PreguntaEditable,
  type ResumenCambios,
  type Actividad,
  type ActividadDocumentoRequisito,
  type FormatoAyudas,
  type ProgramaVersionAdmin,
} from '@volador/shared';
import type { EvaluacionVersion, PreguntaConOpciones } from '../puertos/evaluacion.ts';
import { actividadesEnOrden } from './programa.ts';
import type { FormatoDefinicion } from '../puertos/formatos.ts';
import type { ProgramaEmpresa } from '../puertos/programa.ts';

/** Pregunta del repositorio → forma del editor (con la clave). */
/** Pregunta sin su clave: ninguna opción marcada como correcta. */
export function sinClaves(p: PreguntaEditable): PreguntaEditable {
  return { ...p, opciones: p.opciones.map((o) => ({ ...o, esCorrecta: false })) };
}

export function aEditable(p: PreguntaConOpciones, i: number): PreguntaEditable {
  const tipo = p.tipo ?? 'unica';
  return {
    id: p.id,
    orden: i + 1,
    tipo,
    enunciado: p.enunciado,
    ayuda: p.ayuda ?? null,
    seleccionar: p.seleccionar ?? null,
    grupos: p.grupos ? p.grupos.map((g) => ({ ...g })) : null,
    califica: tipo === 'abierta' ? false : (p.califica ?? true),
    puntos: p.puntos ?? 1,
    opciones: p.opciones.map((o) => ({
      id: o.id,
      texto: o.texto,
      esCorrecta: o.esCorrecta,
      grupo: o.grupo ?? null,
      fija: o.fija ?? false,
    })),
  };
}

export function configDe(v: EvaluacionVersion): ConfigEvaluacion {
  return {
    preguntasPorIntento: v.preguntasPorIntento,
    notaMinima: v.notaMinima,
    modoNota: v.modoNota,
    maxIntentos: v.maxIntentos,
    ordenFijo: v.ordenFijo,
  };
}

/** Huella de una pregunta para comparar versiones (las copias tienen ids nuevos). */
function huella(p: PreguntaEditable): string {
  return JSON.stringify({ ...omitir(p, 'id', 'orden', 'opciones'), opciones: p.opciones.map((o) => omitir(o, 'id')) });
}

const ETIQUETAS_CONFIG: Readonly<Record<keyof ConfigEvaluacion, string>> = {
  preguntasPorIntento: 'Preguntas por intento',
  notaMinima: 'Nota mínima',
  modoNota: 'Se aprueba por',
  maxIntentos: 'Intentos',
  ordenFijo: 'Orden',
};

function valorConfig(clave: keyof ConfigEvaluacion, config: ConfigEvaluacion): string {
  if (clave === 'modoNota') return config.modoNota === 'aciertos' ? 'número de aciertos' : 'puntaje';
  if (clave === 'ordenFijo') return config.ordenFijo ? 'fijo' : 'aleatorio';
  return String(config[clave]);
}

/** Cambios del borrador frente a la publicada (por enunciado) y errores que impiden publicar. */
export function resumirCambios(publicada: EvaluacionVersionAdmin | null, borrador: EvaluacionVersionAdmin): ResumenCambios {
  const antes = new Map((publicada?.preguntas ?? []).map((p) => [p.enunciado, p]));
  const despues = new Map(borrador.preguntas.map((p) => [p.enunciado, p]));
  const configuracion = publicada
    ? (Object.keys(ETIQUETAS_CONFIG) as (keyof ConfigEvaluacion)[]).flatMap((clave) =>
        publicada.config[clave] === borrador.config[clave]
          ? []
          : [`${ETIQUETAS_CONFIG[clave]}: ${valorConfig(clave, publicada.config)} → ${valorConfig(clave, borrador.config)}`],
      )
    : [];
  return {
    version: borrador.version,
    reemplaza: publicada?.version ?? null,
    agregadas: borrador.preguntas.filter((p) => !antes.has(p.enunciado)).map((p) => p.enunciado),
    quitadas: (publicada?.preguntas ?? []).filter((p) => !despues.has(p.enunciado)).map((p) => p.enunciado),
    modificadas: borrador.preguntas.flatMap((p) => {
      const previa = antes.get(p.enunciado);
      return previa && huella(previa) !== huella(p) ? [p.enunciado] : [];
    }),
    configuracion,
    errores: erroresVersion(borrador.config, borrador.preguntas),
  };
}

/** Título de un requisito al activarlo (el admin puede cambiarlo después). */
export const TITULOS_REQUISITO: Readonly<Record<ActividadDocumentoRequisito, string>> = {
  cedula: 'Cédula',
  seguridad_social: 'Seguridad social',
  arl_afiliacion: 'Certificado de afiliación ARL',
  aptitud_medica: 'Concepto de aptitud médica laboral',
  entrega_epp: 'Entrega de EPP',
  induccion_empresa: 'Inducción de tu empresa',
  vacunas: 'Esquema de vacunación',
};

/**
 * Identidad de un formato entre programas: su archivo y, si es digital, el formato. Una versión antigua puede tener
 * el mismo archivo sin `formato_id` (era de descarga): coincide por cualquiera de los dos.
 */
export function llavesFormato(formatoId: string | null, archivo: unknown): string[] {
  return [...(typeof archivo === 'string' ? [`archivo:${archivo}`] : []), ...(formatoId ? [`formato:${formatoId}`] : [])];
}

export function aVersionAdmin(p: ProgramaEmpresa): ProgramaVersionAdmin {
  const { id, version, estado, publicadoAt, nombre, secciones, formularios } = p;
  return { id, version, estado, publicadoAt, nombre, secciones, formulariosAsistencia: { ...formularios } };
}

/** Lo editable de una actividad, para comparar versiones y auditar. */
export function huellaActividad(a: Actividad): Record<string, unknown> {
  return {
    titulo: a.titulo,
    descripcion: a.descripcion,
    obligatoria: a.obligatoria,
    ...(a.tipo === 'modulo' ? { cursoId: a.cursoId, config: a.config } : {}),
    ...(a.tipo === 'documento' ? { config: a.config } : {}),
  };
}

function describirCambio(antes: Actividad, despues: Actividad, otroFormulario: boolean): string | null {
  const partes: string[] = otroFormulario ? ['formulario de asistencia'] : [];
  if (antes.titulo !== despues.titulo) partes.push(`título «${antes.titulo}» → «${despues.titulo}»`);
  if (antes.descripcion !== despues.descripcion) partes.push('descripción');
  if (antes.obligatoria !== despues.obligatoria) partes.push(despues.obligatoria ? 'ahora obligatoria' : 'ahora opcional');
  if (antes.tipo === 'modulo' && despues.tipo === 'modulo') partes.push(...cambiosModulo(antes, despues));
  if (antes.tipo === 'documento' && despues.tipo === 'documento') partes.push(...cambiosDocumento(antes.config, despues.config));
  return partes.length > 0 ? `${despues.titulo}: ${partes.join(', ')}` : null;
}

function cambiosModulo(antes: Extract<Actividad, { tipo: 'modulo' }>, despues: Extract<Actividad, { tipo: 'modulo' }>): string[] {
  const partes: string[] = [];
  if (antes.cursoId !== despues.cursoId) partes.push('otro curso (video y evaluación)');
  if (antes.config.evaluacion !== despues.config.evaluacion) partes.push(despues.config.evaluacion ? 'con evaluación' : 'sin evaluación');
  if (antes.config.peligros !== despues.config.peligros) partes.push(despues.config.peligros ? 'con peligros' : 'sin peligros');
  return partes;
}

type ConfigDocumento = Extract<Actividad, { tipo: 'documento' }>['config'];

function cambiosDocumento(a: ConfigDocumento, d: ConfigDocumento): string[] {
  const partes: string[] = [];
  if (a.vigenciaDias !== d.vigenciaDias) partes.push(d.vigenciaDias === null ? 'sin vigencia' : `vigencia ${d.vigenciaDias} días`);
  if (a.permiteNoPosee !== d.permiteNoPosee) partes.push(d.permiteNoPosee ? 'permite "No poseo"' : 'sin "No poseo"');
  if (JSON.stringify(a.dosis) !== JSON.stringify(d.dosis)) partes.push('vacunas / dosis');
  return partes;
}

const formularioDe = (p: ProgramaEmpresa | null, actividadId: string) => JSON.stringify(p?.formularios[actividadId] ?? null);

/** Diferencias del borrador frente a la publicada, por la clave estable de cada actividad. */
export function resumirPrograma(publicada: ProgramaEmpresa | null, borrador: ProgramaEmpresa, errores: readonly string[]): ResumenCambios {
  const porClave = (p: ProgramaEmpresa | null) =>
    new Map((p ? actividadesEnOrden(p) : []).map((a) => [p?.claves[a.id] ?? a.id, a] as const));
  const antes = porClave(publicada);
  const despues = porClave(borrador);
  const modificadas: string[] = [];
  for (const [clave, d] of despues) {
    const a = antes.get(clave);
    const otroFormulario = a !== undefined && formularioDe(publicada, a.id) !== formularioDe(borrador, d.id);
    const cambio = a ? describirCambio(a, d, otroFormulario) : null;
    if (cambio) modificadas.push(cambio);
  }
  const orden = (p: ProgramaEmpresa | null, seccion: string) =>
    (p?.secciones.find((s) => s.nombre === seccion)?.actividades ?? [])
      .map((a) => p?.claves[a.id])
      .filter((c) => c !== undefined && antes.has(c) && despues.has(c))
      .join('|');
  const configuracion = borrador.secciones
    .filter((s) => publicada !== null && orden(publicada, s.nombre) !== orden(borrador, s.nombre))
    .map((s) => `Nuevo orden en «${s.nombre}»`);
  return {
    version: borrador.version,
    reemplaza: publicada?.version ?? null,
    agregadas: [...despues].filter(([c]) => !antes.has(c)).map(([, a]) => a.titulo),
    quitadas: [...antes].filter(([c]) => !despues.has(c)).map(([, a]) => a.titulo),
    modificadas,
    configuracion,
    errores: [...errores],
  };
}

export function camposConAyuda(def: FormatoDefinicion): FormatoAyudas {
  return {
    formatoId: def.id,
    codigo: def.codigo,
    titulo: def.titulo,
    campos: def.esquema.secciones.flatMap((s) =>
      s.campos
        .filter((c) => c.tipo !== 'texto_legal' && c.tipo !== 'calculado')
        .map((c) => ({ campoId: c.id, seccion: s.titulo, etiqueta: c.etiqueta, ayuda: c.ayuda ?? null })),
    ),
  };
}
