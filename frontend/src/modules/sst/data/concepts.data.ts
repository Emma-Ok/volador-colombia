import type { SafetyConceptsSection } from '@modules/sst/domain/types';

/**
 * Conceptos clave del SG-SST (texto literal de la diapositiva oficial de conceptos de Volador Colombia).
 * Se muestran en el canal de reportes para distinguir qué se reporta.
 */
export const safetyConcepts = {
  title: 'Conceptos clave',
  intro: 'Antes de reportar, ten claras estas diferencias.',
  examplesLabel: 'Ejemplos',
  openLabel: 'Leer',
  readLabel: 'Leído',
  items: [
    {
      id: 'peligro',
      term: 'Peligro',
      definition:
        'Fuente, situación o acto con potencial de causar daño en la salud de los trabajadores, en los equipos o en las instalaciones.',
      detail: '(Los peligros son las causas que generan los riesgos).',
      icon: 'alert',
    },
    {
      id: 'riesgo',
      term: 'Riesgo',
      definition:
        'Combinación de la probabilidad de que ocurra una o más exposiciones o eventos peligrosos y la severidad del daño que puede ser causada por estos.',
      detail: '(Probabilidad, evento, consecuencia).',
      icon: 'gauge',
    },
    {
      id: 'condiciones-inseguras',
      term: 'Condiciones inseguras',
      definition: 'Es cualquier situación física o ambiental en el lugar de trabajo que puede generar un accidente o enfermedad laboral.',
      detail:
        'No depende directamente de la conducta del trabajador, sino de factores del entorno o del estado de los equipos, instalaciones o herramientas.',
      examples: [
        'Piso resbaloso o desnivelado.',
        'Herramientas defectuosas o sin mantenimiento.',
        'Iluminación insuficiente.',
        'Sustancias químicas sin señalización o mal almacenadas.',
      ],
      icon: 'wrench',
    },
    {
      id: 'actos-inseguros',
      term: 'Actos inseguros',
      definition:
        'Es toda acción u omisión por parte del trabajador que contraviene procedimientos o normas de seguridad y que puede causar un accidente o enfermedad laboral.',
      detail: 'Depende del comportamiento humano.',
      examples: [
        'No usar los Elementos de Protección Personal (EPP).',
        'Manipular equipos sin autorización o sin capacitación.',
        'Consumir alcohol o sustancias psicoactivas en horario laboral.',
        'Desconocer o incumplir procedimientos establecidos.',
      ],
      icon: 'user-x',
    },
  ],
} as const satisfies SafetyConceptsSection;
