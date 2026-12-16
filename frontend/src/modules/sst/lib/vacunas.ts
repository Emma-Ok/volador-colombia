import type { DosisVacuna } from '@volador/shared';
import type { DocumentosTexts } from '@modules/sst/domain/types';
import { fechaLocal } from '@modules/sst/lib/programa';
import { formatTemplate } from '@modules/sst/services/progress';

/** Qué se le dice a la persona en cada dosis: cuándo le toca o por qué se la rechazaron. */
export function mensajeDosis(d: DosisVacuna, { vacunas: t }: Pick<DocumentosTexts, 'vacunas'>): string | null {
  if (d.estado === 'rechazada') return d.motivo ? formatTemplate(t.rechazada, { motivo: d.motivo }) : null;
  if (d.archivoId !== null || d.dosis === 1) return null;
  const teToca = d.fechaEstimada ? formatTemplate(t.teToca, { fecha: fechaLocal(d.fechaEstimada) }) : t.sinFecha;
  return d.estado === 'atrasada' ? `${teToca} ${t.atrasada}` : teToca;
}

/** Botón para cargar la dosis; `null` si ya está aprobada. */
export function botonDosis(d: DosisVacuna, texts: Pick<DocumentosTexts, 'vacunas' | 'reemplazar'>): string | null {
  if (d.estado === 'aprobada') return null;
  if (d.estado === 'rechazada') return texts.vacunas.volverACargar;
  return d.archivoId === null ? texts.vacunas.cargar : texts.reemplazar;
}
