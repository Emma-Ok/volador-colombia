/**
 * Formularios oficiales de asistencia de la responsable SST (antes en Google Forms). Son la fuente de los JSON que
 * siembra la migración 0035; después, cada versión se edita en el panel.
 *
 * Llevan las respuestas correctas: NO se exportan desde `@volador/shared` ni se importan en el frontend (quedarían
 * en un archivo público del navegador).
 */
export { actosCondiciones } from './actosCondiciones.ts';
export { evaluacionPoliticas } from './evaluacionPoliticas.ts';
export { induccionGeneral } from './induccionGeneral.ts';
export { peligrosControles } from './peligrosControles.ts';
