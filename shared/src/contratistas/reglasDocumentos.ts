/**
 * Documentos del contratista: estados (0013) y los que llevan datos propios (0036), certificado de afiliación ARL y
 * concepto de aptitud médica laboral. Constantes sin zod (navegador y servidor); los esquemas están en `documentos.ts`.
 */

/**
 * pendiente → enviado (lo subió) | no_posee (novedad para el responsable SST) → aprobado | rechazado (con motivo;
 * el contratista vuelve a subir). Una vacuna queda `enviado` cuando tiene el carné de todas sus dosis.
 */
export const ESTADOS_REQUISITO = ['pendiente', 'enviado', 'no_posee', 'aprobado', 'rechazado'] as const;
export type EstadoRequisito = (typeof ESTADOS_REQUISITO)[number];

/**
 * ¿El contratista puede volver a subir el soporte (o registrar "No poseo")? Siempre, salvo que esté aprobado y
 * vigente: aprobado con `fechaVigencia` anterior a `hoy` (aaaa-mm-dd, Bogotá) vuelve a ser editable para renovarlo.
 * La usan el servidor (`contratistasService`) y el panel del contratista (`DocumentoPanel`).
 */
export function requisitoEditable(estado: EstadoRequisito, fechaVigencia: string | null, hoy: string): boolean {
  return estado !== 'aprobado' || (fechaVigencia !== null && fechaVigencia < hoy);
}

/** Estado del esquema de una vacuna según las dosis con soporte. */
export const ESTADOS_VACUNA = ['completo', 'parcial', 'sin_soporte'] as const;
export type EstadoVacuna = (typeof ESTADOS_VACUNA)[number];

/** Clase de riesgo I…V: la posición 0 es la clase 1. Se muestra siempre en romanos. */
export const CLASES_RIESGO_ROMANAS = ['I', 'II', 'III', 'IV', 'V'] as const;

export function claseRiesgoRomana(clase: number): string {
  return CLASES_RIESGO_ROMANAS[clase - 1] ?? '';
}

export const TIPOS_EXAMEN = ['ingreso', 'periodico', 'post_incapacidad', 'retiro'] as const;
export type TipoExamen = (typeof TIPOS_EXAMEN)[number];
export const NOMBRES_TIPO_EXAMEN: Readonly<Record<TipoExamen, string>> = {
  ingreso: 'Ingreso',
  periodico: 'Periódico',
  post_incapacidad: 'Post-incapacidad',
  retiro: 'Retiro',
};

export const CONCEPTOS_APTITUD = ['apto', 'apto_con_recomendaciones', 'aplazado', 'no_apto'] as const;
export type ConceptoAptitudId = (typeof CONCEPTOS_APTITUD)[number];
export const NOMBRES_CONCEPTO: Readonly<Record<ConceptoAptitudId, string>> = {
  apto: 'Apto',
  apto_con_recomendaciones: 'Apto con recomendaciones',
  aplazado: 'Aplazado',
  no_apto: 'No apto',
};

/** Con estos conceptos el requisito no se puede aprobar. */
export function conceptoRestringe(concepto: ConceptoAptitudId): boolean {
  return concepto === 'no_apto' || concepto === 'aplazado';
}

/**
 * Datos de salud (Ley 1581): el archivo y el concepto los abre solo el rol `sst` y cada apertura queda en la auditoría.
 * La base exige lo mismo con `contratista_requisitos.sensible`.
 */
export const REQUISITOS_SENSIBLES = ['aptitud_medica'] as const;

export function esRequisitoSensible(requisito: string): boolean {
  return (REQUISITOS_SENSIBLES as readonly string[]).includes(requisito);
}

/** Vigencia al agregar el requisito a un programa (se cambia en el gestor de contenido): desde la expedición o el examen. */
export const VIGENCIA_INICIAL_DIAS: Readonly<Record<string, number>> = { arl_afiliacion: 30, aptitud_medica: 365 };

/** Requisitos que no admiten "No poseo este documento" al agregarlos a un programa. */
export function permiteNoPoseeInicial(requisito: string): boolean {
  return !(requisito in VIGENCIA_INICIAL_DIAS);
}

/** Autorización del dato de salud. Si cambia el texto, cambia la versión: con el soporte se guarda la que aceptó. */
export const AUTORIZACION_SALUD = {
  version: '2026-12',
  texto: 'Autorizo el tratamiento de este dato de salud para verificar mi aptitud para el trabajo (Ley 1581 de 2012)',
  aviso:
    'Adjunta solo el certificado de aptitud médica que te entregó el médico. No adjuntes tu historia clínica ni exámenes. Este documento lo ve únicamente el responsable SST.',
} as const;

/** Cabecera con los datos del soporte (JSON con `encodeURIComponent`): en la URL quedarían en los registros del servidor. */
export const CABECERA_METADATOS = 'X-Metadatos-Soporte';
