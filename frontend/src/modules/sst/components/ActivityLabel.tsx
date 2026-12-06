import { Badge } from '@core/ui/atoms/Badge';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import type { Activity, ActivityKind, InductionLabels } from '@modules/sst/domain/types';
import { isAvailable } from '@modules/sst/services/progress';

export const kindIcon: Readonly<Record<ActivityKind, IconName>> = {
  document: 'file-text',
  video: 'film',
  presentation: 'presentation',
  form: 'clipboard',
};

export interface ActivityLabelProps {
  readonly activity: Activity;
  readonly labels: InductionLabels;
}

/**
 * Fila de badges del detalle: el código en mono para documentos (única aparición del código) o el tipo para
 * los demás, más "Próximamente" si no está publicada.
 */
export function ActivityBadges({ activity, labels }: ActivityLabelProps) {
  return (
    <>
      {activity.kind === 'document' ? (
        <Badge variant="mono">{activity.code}</Badge>
      ) : (
        <Badge>
          <Icon name={kindIcon[activity.kind]} className="size-3" />
          {labels.kinds[activity.kind]}
        </Badge>
      )}
      {!isAvailable(activity) && <Badge variant="warning">{labels.unavailable}</Badge>}
    </>
  );
}

/** Meta secundaria de una fila (móvil): tipo y, en documentos, el código en mono. */
export function ActivityRowMeta({ activity, labels }: ActivityLabelProps) {
  return (
    <>
      <Icon name={kindIcon[activity.kind]} className="size-3" />
      <span>{labels.kinds[activity.kind]}</span>
      {activity.kind === 'document' && <span className="font-mono">{activity.code}</span>}
      {!isAvailable(activity) && <span>· {labels.unavailable}</span>}
    </>
  );
}
