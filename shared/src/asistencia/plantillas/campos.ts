/** Piezas comunes de las plantillas oficiales de asistencia. */
import type { CampoFormulario, CampoPrecargado } from '../formulario.ts';

const ETIQUETAS: Readonly<Record<CampoPrecargado, string>> = {
  nombre: 'Nombre completo',
  documento: 'Documento de identidad',
  empresa: 'Empresa',
  cargo: 'Cargo',
  correo: 'Correo electrónico',
};

/** Datos del pre-registro: se muestran, no se vuelven a pedir. */
export function precargados(...campos: readonly CampoPrecargado[]): CampoFormulario[] {
  return campos.map((campo) => ({ id: campo, tipo: 'precargado', campo, etiqueta: ETIQUETAS[campo], obligatorio: true }));
}

/** Pregunta calificada; la correcta se escribe aparte para que se lea cuál es. */
export function pregunta(
  id: string,
  etiqueta: string,
  puntos: number,
  { opciones, correcta }: { readonly opciones: readonly string[]; readonly correcta: number },
): CampoFormulario {
  const elegida = opciones[correcta - 1];
  if (elegida === undefined) throw new Error(`La pregunta «${id}» no tiene la opción ${correcta}.`);
  return { id, tipo: 'opcion_unica', etiqueta, opciones: [...opciones], correcta: elegida, puntos, obligatorio: true };
}

type SiNo = Extract<CampoFormulario, { tipo: 'si_no' }>;

export function siNo(id: string, etiqueta: string, reglas: Pick<SiNo, 'opciones' | 'alertaSi'> & Partial<Pick<SiNo, 'bloqueaSi'>>): SiNo {
  return { id, tipo: 'si_no', etiqueta, obligatorio: true, bloqueaSi: [], ...reglas };
}
