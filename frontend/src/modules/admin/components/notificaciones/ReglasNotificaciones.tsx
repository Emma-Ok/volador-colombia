import type { ReglasNotificacion } from '@volador/shared';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import type { NotificacionesTexts } from '@modules/admin/data/admin.notificaciones.data';
import { ReglaTarjeta } from './ReglaTarjeta';

export interface ReglasNotificacionesProps {
  readonly datos: ReglasNotificacion;
  readonly texts: NotificacionesTexts;
}

/** Configuración de notificaciones (isla, solo rol sst): una tarjeta por evento; cada una se guarda por separado. */
function ReglasNotificacionesIsla({ datos, texts }: ReglasNotificacionesProps) {
  return (
    <div className="flex flex-col gap-5">
      {datos.reglas.map((regla) => (
        <ReglaTarjeta key={regla.id} regla={regla} admins={datos.admins} texts={texts} />
      ))}
    </div>
  );
}

export const ReglasNotificaciones = conLimiteDeError(ReglasNotificacionesIsla, 'ReglasNotificaciones');
