import { Icon, type IconName } from '@core/ui/icons/Icon';
import { MetaList } from '@core/ui/molecules/MetaList';
import type { Activity, ActivityMetaDefaults, ActivityMetaLabels } from '@modules/sst/domain/types';
import { describeActivityMeta, resolveActivityMeta, type MetaField } from '@modules/sst/lib/activity-meta';

const fieldIcon: Readonly<Record<MetaField, IconName>> = {
  duration: 'clock',
  modality: 'clipboard',
  owner: 'building',
};

export interface ActivityFactsProps {
  readonly activity: Activity;
  readonly defaults: ActivityMetaDefaults;
  readonly labels: ActivityMetaLabels;
  readonly className?: string | undefined;
}

/** Ficha técnica de la actividad (duración, modalidad y responsable) sobre `MetaList`. */
export function ActivityFacts({ activity, defaults, labels, className }: ActivityFactsProps) {
  const entries = describeActivityMeta(resolveActivityMeta(activity, defaults), labels);
  return (
    <MetaList
      className={className}
      items={entries.map((entry) => ({ label: entry.label, value: entry.value, icon: <Icon name={fieldIcon[entry.id]} /> }))}
    />
  );
}
