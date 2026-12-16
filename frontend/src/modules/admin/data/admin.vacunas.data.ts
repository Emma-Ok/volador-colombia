/** Textos del esquema de vacunas en `/admin/configuracion/plazos` (solo rol sst). */
export const esquemaVacunasContent = {
  title: 'Esquema de vacunas',
  intro:
    'Dosis que se piden a los contratistas y cuántos días deben pasar desde la anterior. Un cambio recalcula las fechas de las próximas dosis; lo que ya revisaste no cambia.',
  programa: 'Si el programa publicado fija otro número de dosis en Contenido → Programas, vale el del programa.',
  nombres: { vacuna_tetano: 'Tétano', vacuna_fiebre_amarilla: 'Fiebre amarilla' },
  primera: 'Dosis 1: se pide al ingresar.',
  dosis: 'Dosis {n}: días desde la dosis {anterior}',
  agregar: 'Agregar dosis',
  quitar: 'Quitar la dosis {n}',
  margen: 'Margen de atraso (días)',
  margenAyuda: 'Días de espera después de la fecha indicada. Al pasarlos, la dosis queda atrasada y la persona recibe un aviso.',
  fueraDeRango: 'Escribe un número entre {min} y {max}.',
  guardar: 'Guardar esquema',
  guardando: 'Guardando…',
  guardado: 'Esquema guardado.',
} as const;
export type EsquemaVacunasTexts = typeof esquemaVacunasContent;
