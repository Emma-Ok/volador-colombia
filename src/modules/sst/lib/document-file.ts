import { formatFileSize } from '@core/lib/format';
import type { DocumentActivity, DocumentFileType, OfficeViewer } from '@modules/sst/domain/types';

export interface OfficeViewerUrls {
  /** Para el iframe de la vista previa. */
  readonly embed: string;
  /** Visor completo, en pestaña nueva. */
  readonly page: string;
}

/** URLs del visor de Office para un archivo publicado (`fileUrl` absoluta y pública). */
export function officeViewerUrls(viewer: OfficeViewer, fileUrl: string): OfficeViewerUrls {
  const src = encodeURIComponent(fileUrl);
  return { embed: `${viewer.embedUrlPrefix}${src}`, page: `${viewer.pageUrlPrefix}${src}` };
}

/** Etiqueta "Word · 44 KB" que acompaña a "Descargar formato". */
export function documentFileLabel(
  activity: Pick<DocumentActivity, 'fileType' | 'fileSizeBytes'>,
  fileTypes: Readonly<Record<DocumentFileType, string>>,
): string {
  return `${fileTypes[activity.fileType]} · ${formatFileSize(activity.fileSizeBytes)}`;
}
