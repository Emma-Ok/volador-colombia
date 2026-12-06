/**
 * Aviso de privacidad y política de tratamiento de datos personales (Ley 1581 de 2012 y Decreto 1377 de 2013).
 *
 * TEXTO BASE PENDIENTE DE REVISIÓN LEGAL: lo deben revisar y completar el área jurídica y el responsable del
 * tratamiento antes de usarlo en producción (NIT, domicilio, canal de atención, plazos de conservación).
 * Los datos listados son los que el sistema guarda hoy (ver la auditoría de seguridad del repositorio).
 */
export const privacidad = {
  href: '/privacidad',
  title: 'Tratamiento de datos personales',
  description: 'Aviso de privacidad y política de tratamiento de datos personales del portal de Volador Colombia.',
  pendiente: 'PENDIENTE DE REVISIÓN LEGAL — texto base; no reemplaza la política aprobada por la empresa.',
  /** Aviso corto en los formularios de ingreso. */
  avisoCorto: {
    texto:
      'Al ingresar autorizas el tratamiento de tus datos personales (cédula, fecha de expedición, nombre, cargo y avance de la inducción) para gestionar el SG-SST de la empresa, según la Ley 1581 de 2012.',
    enlace: 'Política de tratamiento de datos',
  },
  footerLink: 'Privacidad',
  secciones: [
    {
      titulo: 'Responsable del tratamiento',
      parrafos: [
        'Volador Colombia SAS, NIT [pendiente], domicilio [pendiente]. Canal de atención para consultas y reclamos: [correo de contacto pendiente].',
      ],
    },
    {
      titulo: 'Datos que tratamos',
      items: [
        'Trabajadores y contratistas: número de cédula, fecha de expedición de la cédula, nombre, cargo, tipo de vinculación y empresa.',
        'La fecha de expedición se usa solo para verificar tu identidad al ingresar: no aparece en el certificado, en la página de verificación ni en las exportaciones del panel.',
        'Avance de la inducción: formatos marcados como firmados, porcentaje visto de los videos, intentos y respuestas de la evaluación, puntaje y fechas.',
        'Identificación de peligros: área, actividad, peligros reportados, nivel percibido, descripciones y controles sugeridos.',
        'Certificado: copia de tu nombre, cédula, cargo, tipo de vinculación, empresa y resultado al emitirlo, y su código de verificación. La página pública de verificación muestra la cédula oculta (solo los últimos 4 dígitos).',
        'Responsables SST (panel): correo electrónico, nombre y registro de las acciones realizadas en el panel.',
        'Seguridad: identificadores de sesión cifrados (hash) y, de los ingresos fallidos, un resumen cifrado (hash) de la dirección IP y de la cédula probada junto con sus últimos 4 dígitos, que se borran a las 24 horas.',
      ],
    },
    {
      titulo: 'Finalidades',
      items: [
        'Gestionar la inducción y reinducción del Sistema de Gestión de Seguridad y Salud en el Trabajo (Decreto 1072 de 2015).',
        'Emitir y permitir verificar los certificados de la inducción.',
        'Consolidar la identificación de peligros para la matriz de peligros y el plan de prevención.',
        'Proteger la plataforma frente a accesos no autorizados.',
      ],
    },
    {
      titulo: 'Derechos del titular',
      parrafos: [
        'Puedes conocer, actualizar, rectificar y solicitar la supresión de tus datos, pedir prueba de la autorización, ser informado del uso que se les da, revocar la autorización cuando no exista un deber legal o contractual de conservarlos y presentar quejas ante la Superintendencia de Industria y Comercio. Para ejercerlos, escribe al canal de atención indicado arriba.',
      ],
    },
    {
      titulo: 'Encargados y transferencias',
      parrafos: [
        'La información se almacena con proveedores de infraestructura en la nube que actúan como encargados del tratamiento (base de datos y alojamiento web), que pueden procesarla fuera de Colombia con medidas de seguridad equivalentes. [Pendiente: listar proveedores y países].',
      ],
    },
    {
      titulo: 'Conservación y vigencia',
      parrafos: [
        'Los datos se conservan mientras dure la relación laboral o contractual y durante el tiempo que exijan las normas del SG-SST. [Pendiente: plazo y fecha de entrada en vigencia de esta política].',
      ],
    },
  ],
} as const;

export type PrivacidadConfig = typeof privacidad;
