/**
 * Rutas de la API de respuestas de evaluaciones (sin zod: seguras en el navegador). Aparte de `API_ADMIN` porque
 * `reglas.ts` está en su límite de líneas.
 */
export const API_RESPUESTAS_EVALUACION = {
  /** GET: respuestas de las evaluaciones de una persona (`RespuestasPersona`; solo rol sst, auditado). */
  dePersona: (personaId: string) => `/api/admin/personas/${encodeURIComponent(personaId)}/evaluaciones/respuestas`,
} as const;
