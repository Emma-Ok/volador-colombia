import type { EstadoTrabajador, NivelPeligro } from '@volador/shared/reglas';
import { Badge, type BadgeVariant } from '@core/ui/atoms/Badge';

const ESTADO_VARIANT: Record<EstadoTrabajador, BadgeVariant> = {
  completado: 'success',
  en_progreso: 'warning',
  sin_iniciar: 'default',
  vencido: 'danger',
};

export interface EstadoBadgeProps {
  readonly estado: EstadoTrabajador;
  readonly labels: Readonly<Record<EstadoTrabajador, string>>;
}

/** Estado del trabajador en la capacitación (completado = certificado vigente; vencido = le falta la reinducción). */
export function EstadoBadge({ estado, labels }: EstadoBadgeProps) {
  return <Badge variant={ESTADO_VARIANT[estado]}>{labels[estado]}</Badge>;
}

const NIVEL_VARIANT: Record<NivelPeligro, BadgeVariant> = { bajo: 'success', medio: 'warning', alto: 'danger' };

export interface NivelBadgeProps {
  readonly nivel: NivelPeligro;
  readonly labels: Readonly<Record<NivelPeligro, string>>;
}

export function NivelBadge({ nivel, labels }: NivelBadgeProps) {
  return <Badge variant={NIVEL_VARIANT[nivel]}>{labels[nivel]}</Badge>;
}
