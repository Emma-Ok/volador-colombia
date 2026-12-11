import type { SituacionPersona } from '@volador/shared';
import { Badge } from '@core/ui/atoms/Badge';
import { situacionContent } from '@modules/admin/data/admin.situacion.data';

const { badges } = situacionContent;

/** "Retirada" y "Prueba" junto al nombre o al estado (una persona activa y real no lleva ninguna). */
export function SituacionBadges({ situacion, esPrueba }: Readonly<Pick<SituacionPersona, 'situacion' | 'esPrueba'>>) {
  return (
    <>
      {situacion === 'retirado' && <Badge variant="danger">{badges.retirada}</Badge>}
      {esPrueba && <Badge variant="mono">{badges.prueba}</Badge>}
    </>
  );
}
