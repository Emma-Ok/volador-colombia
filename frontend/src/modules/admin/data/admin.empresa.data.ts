import type { EstadoImagenEmpresa, ImagenEmpresa } from '@volador/shared/empresa-reglas';

/** Textos de `/admin/configuracion/empresa`: logo, firmas y cargos de los certificados (solo rol sst). */
export const adminEmpresaContent = {
  title: 'Logo y firmas',
  intro: 'Salen en los certificados nuevos; el logo, también en los formatos que se firmen. Lo que ya se emitió no cambia.',
  volver: 'Volver al panel',
  soloSst: 'Solo el responsable SST puede ver y cambiar el logo y las firmas de los certificados.',
  faltan: {
    title: 'Los certificados están saliendo incompletos',
    sinCargar: 'Falta cargar: {lista}.',
    noDisponible: 'No se pudo leer: {lista}. Vuelve a subir ese archivo.',
    nota: 'Un certificado emitido sin una imagen cargada se queda sin ella.',
  },
  imagenes: {
    logo: { titulo: 'Logo de la empresa', ayuda: 'Horizontal, de unos 800 px de ancho.' },
    firma_sst: { titulo: 'Firma del responsable SST', ayuda: 'Recortada al trazo y, si puedes, en PNG con fondo transparente.' },
    firma_representante: {
      titulo: 'Firma del representante legal',
      ayuda: 'Recortada al trazo y, si puedes, en PNG con fondo transparente.',
    },
  } satisfies Record<ImagenEmpresa, { titulo: string; ayuda: string }>,
  estados: { cargada: 'Cargada', sin_cargar: 'Sin cargar', no_disponible: 'No se pudo leer' } satisfies Record<EstadoImagenEmpresa, string>,
  porGuardar: 'Sin guardar',
  porQuitar: 'Se quitará al guardar',
  elegir: 'Elegir imagen',
  cambiar: 'Cambiar',
  quitar: 'Quitar',
  deshacer: 'Deshacer',
  formatos: 'PNG o JPG, hasta 500 KB.',
  proyecto: {
    titulo: 'Proyecto',
    nombre: 'Nombre del proyecto',
    ayuda: 'Reemplaza {proyecto} en los formularios de asistencia. Aplica de inmediato.',
    falta: 'Escribe el nombre del proyecto.',
  },
  firmante: 'Nombre en el certificado',
  sinNombre: 'Sin registrar',
  cargo: 'Cargo',
  cargoAyuda: 'Va bajo el nombre. Si es largo, la letra se reduce para que quepa.',
  vistaPrevia: 'Ver vista previa',
  generando: 'Generando…',
  guardar: 'Guardar cambios',
  guardando: 'Guardando…',
  guardado: 'Cambios guardados. Aplican a los certificados nuevos.',
  errorImagen: 'No pudimos leer esa imagen. Usa un archivo PNG o JPG.',
  errorPeso: 'La imagen pesa demasiado. Usa una de hasta 500 KB.',
  errorVista: 'No pudimos generar la vista previa. Intenta de nuevo.',
} as const;
export type AdminEmpresaTexts = typeof adminEmpresaContent;
