import type {
  AsistenciaModulo,
  DatosPrecargados,
  FormularioPublico,
  PreregistroPayload,
  RegistroAsistencia,
  RespuestaAsistencia,
} from '@volador/shared';
import { LIMITES_ASISTENCIA, type PrecargadoEditable } from '@volador/shared/asistencia/reglas';
import { pareceCorreo } from '@volador/shared/utilidades';
import type { AsistenciaTexts } from '@modules/sst/data/asistencia.data';
import { formatTemplate } from '@modules/sst/services/progress';

/** Valor del selector de empresa cuando no está en la lista (se escribe a mano). */
export const OTRA_EMPRESA = 'otro';

/** Datos del pre-registro que faltaban, tal como se escriben. */
export interface BorradorPreregistro {
  /** Id del catálogo, `OTRA_EMPRESA` o vacío. */
  readonly empresa: string;
  readonly otraEmpresa: string;
  readonly cargo: string;
  readonly correo: string;
}

export type CampoPreregistro = keyof BorradorPreregistro;
export type ErroresPreregistro = Readonly<Partial<Record<CampoPreregistro, string>>>;

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

export function isAsistenciaModulo(v: unknown): v is AsistenciaModulo {
  return (
    esObjeto(v) &&
    esObjeto(v['formulario']) &&
    Array.isArray(v['formulario']['campos']) &&
    esObjeto(v['precargados']) &&
    Array.isArray(v['faltantes']) &&
    Array.isArray(v['empresas']) &&
    typeof v['yaRespondida'] === 'boolean'
  );
}

export function isRegistroAsistencia(v: unknown): v is RegistroAsistencia {
  return esObjeto(v) && typeof v['registrada'] === 'boolean' && 'puntaje' in v && 'aprobado' in v;
}

/** Sin empresas en el catálogo solo queda escribirla. */
export function preregistroInicial(empresas: AsistenciaModulo['empresas']): BorradorPreregistro {
  return { empresa: empresas.length === 0 ? OTRA_EMPRESA : '', otraEmpresa: '', cargo: '', correo: '' };
}

/** Respuestas al abrir el formulario: las fechas que vienen con la de hoy y las opciones ya marcadas. */
export function respuestasIniciales(formulario: Pick<FormularioPublico, 'campos'>, hoy: string): RespuestaAsistencia {
  const iniciales: RespuestaAsistencia = {};
  for (const campo of formulario.campos) {
    if (campo.tipo === 'fecha' && campo.valorPorDefecto === 'hoy') iniciales[campo.id] = hoy;
    if (campo.tipo === 'opcion_unica' && campo.valorPorDefecto !== undefined) iniciales[campo.id] = campo.valorPorDefecto;
  }
  return iniciales;
}

/** Qué falta en los datos que se piden una sola vez (el servidor aplica lo mismo). */
export function erroresDePreregistro(
  faltantes: readonly PrecargadoEditable[],
  borrador: BorradorPreregistro,
  textos: AsistenciaTexts['errores'],
): ErroresPreregistro {
  const errores: Partial<Record<CampoPreregistro, string>> = {};
  if (faltantes.includes('empresa')) {
    if (!borrador.empresa) errores.empresa = textos.empresa;
    else if (borrador.empresa === OTRA_EMPRESA && borrador.otraEmpresa.trim().length < 2) errores.otraEmpresa = textos.otraEmpresa;
  }
  if (faltantes.includes('cargo') && borrador.cargo.trim().length < 2) errores.cargo = textos.cargo;
  if (faltantes.includes('correo') && !correoValido(borrador.correo.trim())) errores.correo = textos.correo;
  return errores;
}

const correoValido = (correo: string) => correo.length <= LIMITES_ASISTENCIA.correo && pareceCorreo(correo);

/** Solo los datos que faltaban; `undefined` si no faltaba ninguno. */
export function aPreregistro(faltantes: readonly PrecargadoEditable[], borrador: BorradorPreregistro): PreregistroPayload | undefined {
  if (faltantes.length === 0) return undefined;
  const empresa = borrador.empresa === OTRA_EMPRESA ? { otro: borrador.otraEmpresa.trim() } : { empresaOrigenId: borrador.empresa };
  return {
    ...(faltantes.includes('empresa') ? { empresa } : {}),
    ...(faltantes.includes('cargo') ? { cargo: borrador.cargo.trim() } : {}),
    ...(faltantes.includes('correo') ? { correo: borrador.correo.trim() } : {}),
  };
}

/** "Nombre · Documento · Empresa · Cargo · Correo": solo lo que pide el formulario y ya se sabe. */
export function tusDatos(formulario: Pick<FormularioPublico, 'campos'>, datos: DatosPrecargados): string {
  const valores = formulario.campos.map((c) => (c.tipo === 'precargado' ? datos[c.campo] : null));
  return valores.filter((v): v is string => Boolean(v?.trim())).join(' · ');
}

/** "Puntaje: 80 de 100. Aprobaste (mínimo 70)."; vacío si no se califica y sin mínimo si es solo informativa. */
export function mensajeResultado(resultado: RegistroAsistencia, notaMinima: number | undefined, textos: AsistenciaTexts): string {
  if (resultado.puntaje === null || notaMinima === undefined) return '';
  const aprobacion = resultado.aprobado ? textos.aprobado : textos.noAprobado;
  return formatTemplate(textos.puntaje + (notaMinima > 0 ? aprobacion : ''), { puntaje: resultado.puntaje, minimo: notaMinima }).trim();
}

/** Por qué el módulo sigue pendiente: no aprobó, o respondió algo que SST debe reforzar antes (`bloqueaSi`). */
export function motivoPendiente(
  resultado: RegistroAsistencia,
  textos: AsistenciaTexts,
): { readonly titulo: string; readonly mensaje: string } {
  return resultado.bloqueada
    ? { titulo: textos.bloqueadaTitulo, mensaje: textos.bloqueadaMensaje }
    : { titulo: textos.noAprobadoTitulo, mensaje: textos.noAprobadoMensaje };
}
