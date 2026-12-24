import type { ConfiguracionReportes } from '@volador/shared';
import type { RolAdmin } from '@volador/shared/reglas';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { ProveedorTooltips } from '@core/ui/molecules/ProveedorTooltips';
import type { AdminReportesTexts } from '@modules/admin/data/admin.reportes.data';
import { useConfigReportes } from '@modules/admin/services/useConfigReportes';
import { CanalTarjeta } from './CanalTarjeta';
import { CategoriasTarjeta } from './CategoriasTarjeta';

export interface ConfigReportesProps {
  readonly datos: ConfiguracionReportes;
  /** Solo `sst` edita; `consulta` ve lo mismo sin controles. */
  readonly rol: RolAdmin;
  readonly texts: AdminReportesTexts['config'];
}

/** Configuración de los reportes (isla): el canal de "Reportar ahora" y las categorías del formulario. */
function ConfigReportesIsla({ datos, rol, texts }: ConfigReportesProps) {
  const control = useConfigReportes(datos, texts);
  const editable = rol === 'sst';
  return (
    <ProveedorTooltips>
      <div className="flex flex-col gap-5">
        <CanalTarjeta control={control} editable={editable} texts={texts} />
        <CategoriasTarjeta control={control} editable={editable} texts={texts} />
      </div>
    </ProveedorTooltips>
  );
}

export const ConfigReportes = conLimiteDeError(ConfigReportesIsla, 'ConfigReportes');
