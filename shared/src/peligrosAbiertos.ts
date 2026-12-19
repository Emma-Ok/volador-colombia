/**
 * Identificación de peligros con preguntas abiertas (modo `abierta`, 0041): la usa la inducción de trabajadores y
 * contratistas en lugar del catálogo GTC 45. Sin zod: lo importan el navegador (`@volador/shared/peligros-abiertos`)
 * y el servidor. El modo vive en la configuración del módulo de cada versión del programa (`peligrosModo`); sin él,
 * lo que ya existía sigue en `catalogo`.
 */

export const MODOS_PELIGROS = ['catalogo', 'abierta'] as const;
export type ModoPeligros = (typeof MODOS_PELIGROS)[number];

export const LIMITES_PELIGROS_ABIERTOS = { min: 20, max: 2000 } as const;

export const IDS_PREGUNTAS_PELIGROS = ['peligros_puesto', 'peligros_urgentes', 'recomendaciones'] as const;
export type IdPreguntaPeligros = (typeof IDS_PREGUNTAS_PELIGROS)[number];

export interface PreguntaPeligrosAbierta {
  readonly id: IdPreguntaPeligros;
  readonly pregunta: string;
  readonly ayuda: string | null;
  readonly placeholder: string | null;
}

/** Las preguntas de la sección «Preguntas sobre identificación de peligros para la gestión del riesgo». */
export const PREGUNTAS_PELIGROS_ABIERTAS: readonly PreguntaPeligrosAbierta[] = [
  {
    id: 'peligros_puesto',
    pregunta: '¿Cuáles son los principales peligros que observas en tu puesto de trabajo?',
    ayuda: null,
    placeholder:
      'Ej.: El piso del área de despacho se moja al final de la jornada. En ese momento hay más afán y más personas circulando, lo que aumenta el riesgo de resbalón.',
  },
  {
    id: 'peligros_urgentes',
    pregunta: '¿Cuáles son los peligros que te gustaría que la empresa atendiera con mayor urgencia?',
    ayuda: 'Los que más te preocupan o los que llevan más tiempo sin intervención por parte del área de SST.',
    placeholder: null,
  },
  {
    id: 'recomendaciones',
    pregunta: 'Recomendaciones para mejorar la seguridad y salud en el trabajo.',
    ayuda: 'Ideas, sugerencias o situaciones que podrían mejorar las condiciones de trabajo en tu área.',
    placeholder: null,
  },
];

export type RespuestasPeligrosAbiertas = Readonly<Record<IdPreguntaPeligros, string>>;

/** Datos de la persona que se copian (solo lectura) al enviar; si algo está mal, lo corrige el responsable SST. */
export interface DatosPersonaPeligros {
  readonly nombre: string;
  readonly documento: string;
  readonly tipoVinculacion: 'Trabajador' | 'Contratista';
  readonly cargo: string | null;
  readonly empresaOrigen: string | null;
}

/** Documento con puntos de miles: `1001018117` → `1.001.018.117` (si no es solo dígitos, tal cual). */
export function formatearDocumento(documento: string): string {
  const limpio = documento.trim();
  if (!/^\d+$/.test(limpio)) return limpio;
  const grupos: string[] = [];
  for (let fin = limpio.length; fin > 0; fin -= 3) grupos.unshift(limpio.slice(Math.max(0, fin - 3), fin));
  return grupos.join('.');
}

/** Error por pregunta (`null` = bien). Mismo criterio que el servidor: texto sin espacios sobrantes de 20 a 2000. */
export function errorRespuestaAbierta(texto: string): string | null {
  const largo = texto.trim().length;
  if (largo < LIMITES_PELIGROS_ABIERTOS.min) return `Escribe al menos ${LIMITES_PELIGROS_ABIERTOS.min} caracteres.`;
  if (largo > LIMITES_PELIGROS_ABIERTOS.max) return `Escribe máximo ${LIMITES_PELIGROS_ABIERTOS.max} caracteres.`;
  return null;
}
