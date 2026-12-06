import { assertNever } from '@core/lib/assertNever';
import type {
  Activity,
  ActivityKind,
  ActivityMetaDefaults,
  ActivityMetaLabels,
  ActivityModality,
} from '@modules/sst/domain/types';
import { formatTemplate } from '@modules/sst/services/progress';

/** Ficha técnica completa: lo declarado en datos o, si falta, el valor por defecto de su tipo. */
export interface ResolvedMeta {
  /** `undefined` si no hay dato real ni estimado (se muestra "Por confirmar", nunca un número inventado). */
  readonly estimatedMinutes: number | undefined;
  readonly modality: ActivityModality;
  readonly owner: string;
}

export type MetaField = 'duration' | 'modality' | 'owner';

export interface MetaEntry {
  readonly id: MetaField;
  readonly label: string;
  readonly value: string;
}

/** Modalidad por defecto según el tipo de actividad. */
export function defaultModality(kind: ActivityKind): ActivityModality {
  switch (kind) {
    case 'document':
      return 'download-sign-email';
    case 'video':
    case 'presentation':
      return 'watch-required';
    case 'form':
      return 'fill-online';
    default:
      return assertNever(kind);
  }
}

/** Duración por defecto: ~3 min en formatos; en videos, la duración real del medio si existe. */
function defaultMinutes(activity: Activity, defaults: ActivityMetaDefaults): number | undefined {
  switch (activity.kind) {
    case 'document':
      return defaults.documentMinutes;
    case 'video':
      return activity.durationMinutes;
    case 'presentation':
    case 'form':
      return undefined;
    default:
      return assertNever(activity);
  }
}

/**
 * Función pura: resuelve la ficha técnica de una actividad.
 * En videos manda la duración real (`media.data.ts`); si no existe, `meta.estimatedMinutes`.
 */
export function resolveActivityMeta(activity: Activity, defaults: ActivityMetaDefaults): ResolvedMeta {
  const meta = activity.meta ?? {};
  const estimatedMinutes =
    activity.kind === 'video'
      ? (activity.durationMinutes ?? meta.estimatedMinutes)
      : (meta.estimatedMinutes ?? defaultMinutes(activity, defaults));
  return {
    estimatedMinutes,
    modality: meta.modality ?? defaultModality(activity.kind),
    owner: meta.owner ?? defaults.owner,
  };
}

/** Ficha técnica lista para `MetaList`: tres pares etiqueta/valor, en orden fijo. */
export function describeActivityMeta(meta: ResolvedMeta, labels: ActivityMetaLabels): readonly MetaEntry[] {
  return [
    {
      id: 'duration',
      label: labels.duration,
      value:
        meta.estimatedMinutes === undefined
          ? labels.durationUnknown
          : formatTemplate(labels.durationTemplate, { minutes: meta.estimatedMinutes }),
    },
    { id: 'modality', label: labels.modality, value: labels.modalities[meta.modality] },
    { id: 'owner', label: labels.owner, value: meta.owner },
  ];
}
