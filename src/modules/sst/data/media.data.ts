/**
 * Medios compartidos del módulo SG-SST.
 * La inducción (`cobrasco.data.ts`) y la biblioteca (`trainings.data.ts`) leen de aquí:
 * una URL vive en un solo lugar.
 *
 * TODO(datos): duración real de cada video (tercer argumento de `driveVideo`, en minutos) para la ficha técnica.
 */

const DRIVE_PLACEHOLDER_PREFIX = 'REEMPLAZAR_';

interface DriveVideo {
  readonly title: string;
  readonly embedUrl: string;
  readonly externalUrl: string;
  /** `true` mientras el ID de Drive sea un marcador. */
  readonly isPlaceholder: boolean;
  /** Duración real en minutos (ficha técnica). Solo si se conoce. */
  readonly durationMinutes?: number;
}

function driveVideo(title: string, fileId: string, durationMinutes?: number): DriveVideo {
  return {
    title,
    embedUrl: `https://drive.google.com/file/d/${fileId}/preview`,
    externalUrl: `https://drive.google.com/file/d/${fileId}/view`,
    isPlaceholder: fileId.startsWith(DRIVE_PLACEHOLDER_PREFIX),
    ...(durationMinutes === undefined ? {} : { durationMinutes }),
  };
}

/** Presentación de inducción y reinducción SG-SST (Canva). */
export const canvaInductionPresentation = {
  title: 'Inducción y reinducción SG-SST — Volador Colombia SAS',
  description:
    'Políticas de seguridad, procedimientos de emergencia y el rol del colaborador dentro del Sistema de Gestión de Seguridad y Salud en el Trabajo.',
  provider: 'canva',
  externalUrl: 'https://www.canva.com/design/DAG4U_WI254/eHHFsPED00RvGcLG39Dkpw/view',
  embedUrl: 'https://www.canva.com/design/DAG4U_WI254/eHHFsPED00RvGcLG39Dkpw/view?embed',
} as const;

/** Videos de socialización publicados en Google Drive. */
export const driveVideos = {
  hazardsAndControls: driveVideo('Socialización de peligros y controles existentes', '1PkFwAe83zLMkGAc8x8-D2QLuxGAhs3Bm'),
  policies: driveVideo('Socialización de políticas', '1AKmxcjSOdhCi21AOXvQcfryMUYX3Vt-C'),
  unsafeActs: driveVideo('Reporte de actos y condiciones inseguras', '1ls2z4qesG26p_n2HwGTVLkSyGYrk0h6p'),
} as const;
