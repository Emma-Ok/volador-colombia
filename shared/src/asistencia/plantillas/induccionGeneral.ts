import type { FormularioAsistencia } from '../formulario.ts';
import { precargados, siNo } from './campos.ts';

/** Módulo "Inducción y reinducción SG-SST". Quien no confirma queda pendiente y puede volver a responder. */
export const induccionGeneral: FormularioAsistencia = {
  titulo: 'Asistencia a la inducción general del SG-SST',
  campos: [
    ...precargados('nombre', 'documento', 'empresa', 'cargo', 'correo'),
    { id: 'fecha_induccion', tipo: 'fecha', etiqueta: 'Fecha de la inducción', valorPorDefecto: 'hoy', obligatorio: true },
    {
      id: 'modalidad',
      tipo: 'opcion_unica',
      etiqueta: 'Modalidad de la inducción',
      opciones: ['Presencial', 'Virtual'],
      valorPorDefecto: 'Virtual',
      obligatorio: true,
    },
    {
      id: 'temas',
      tipo: 'casillas',
      etiqueta: 'Temas recibidos',
      ayuda: 'Marca cada tema que viste en la inducción.',
      opciones: [
        'Políticas del SG-SST',
        'Riesgos del proyecto',
        'Matriz de peligros',
        'Reporte de condiciones de salud',
        'Reporte de actos y condiciones inseguras',
        'Seguridad física',
      ],
      todasObligatorias: true,
      obligatorio: true,
    },
    {
      id: 'declaraciones',
      tipo: 'casillas',
      etiqueta: 'Declaraciones',
      opciones: [
        'Participé en la inducción.',
        'Me comprometo a cumplir las normas de SST.',
        'Reportaré actos y condiciones inseguras.',
        'Reportaré cualquier condición de salud que pueda afectar mi aptitud para el trabajo.',
      ],
      todasObligatorias: true,
      obligatorio: true,
    },
    siNo(
      'confirmacion',
      '¿Confirma que recibió la inducción y socialización de Seguridad y Salud en el Trabajo correspondiente al proyecto {proyecto} y que comprendió la información suministrada?',
      { opciones: ['Sí', 'No'], alertaSi: ['No'], bloqueaSi: ['No'] },
    ),
  ],
  calificacion: null,
};
