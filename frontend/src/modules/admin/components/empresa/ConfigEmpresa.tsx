import { useId } from 'react';
import type { ConfiguracionEmpresa } from '@volador/shared';
import { LIMITES_EMPRESA } from '@volador/shared/empresa-reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { fieldControl, fieldHint, fieldLabel } from '@core/ui/tokens';
import { Aviso } from '@modules/admin/components/reportes/Aviso';
import type { AdminEmpresaTexts } from '@modules/admin/data/admin.empresa.data';
import { avisosDeFaltantes } from '@modules/admin/lib/empresa';
import { useConfigEmpresa } from '@modules/admin/services/useConfigEmpresa';
import { ImagenTarjeta } from './ImagenTarjeta';

export interface ConfigEmpresaProps {
  readonly datos: ConfiguracionEmpresa;
  readonly texts: AdminEmpresaTexts;
}

/** Logo, firmas y cargos de los certificados (isla): se previsualizan y se guardan juntos. */
function ConfigEmpresaIsla({ datos, texts }: ConfigEmpresaProps) {
  const control = useConfigEmpresa(datos, texts);
  const { config, borrador, cambios, ocupado, aviso, cambiar, guardar, verPrevia } = control;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void guardar();
      }}
    >
      <FaltanImagenes lineas={avisosDeFaltantes(config, texts.faltan)} texts={texts.faltan} />
      <ImagenTarjeta tipo="logo" control={control} texts={texts} />
      <ImagenTarjeta tipo="firma_sst" control={control} texts={texts}>
        <Firmante
          nombre={config.responsableSst.nombre}
          cargo={borrador.cargoResponsableSst}
          texts={texts}
          onCargo={(cargoResponsableSst) => cambiar({ cargoResponsableSst })}
        />
      </ImagenTarjeta>
      <ImagenTarjeta tipo="firma_representante" control={control} texts={texts}>
        <Firmante
          nombre={config.representanteLegal.nombre}
          cargo={borrador.cargoRepresentanteLegal}
          texts={texts}
          onCargo={(cargoRepresentanteLegal) => cambiar({ cargoRepresentanteLegal })}
        />
      </ImagenTarjeta>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" icon="check" cargando={ocupado === 'guardando'} disabled={!cambios || ocupado !== null}>
          {ocupado === 'guardando' ? texts.guardando : texts.guardar}
        </Button>
        <Button
          variant="outline"
          icon="file-pdf"
          cargando={ocupado === 'vista'}
          disabled={ocupado !== null}
          onClick={() => void verPrevia()}
        >
          {ocupado === 'vista' ? texts.generando : texts.vistaPrevia}
        </Button>
        <Aviso aviso={aviso} />
      </div>
    </form>
  );
}

/** Aviso permanente mientras falte alguna imagen (no se puede cerrar). */
function FaltanImagenes({ lineas, texts }: { readonly lineas: readonly string[]; readonly texts: AdminEmpresaTexts['faltan'] }) {
  if (lineas.length === 0) return null;
  return (
    <div role="alert" data-faltan-imagenes className="flex items-start gap-3 rounded-xl border border-warning-line bg-warning-soft p-4">
      <Icon name="alert" className="mt-0.5 size-5 shrink-0 text-warning-graphic" />
      <div className="flex flex-col gap-1 text-label text-ink">
        <p className="font-semibold">{texts.title}</p>
        {lineas.map((linea) => (
          <p key={linea}>{linea}</p>
        ))}
        <p className="text-ink-secondary">{texts.nota}</p>
      </div>
    </div>
  );
}

interface FirmanteProps {
  readonly nombre: string | null;
  readonly cargo: string;
  readonly texts: AdminEmpresaTexts;
  readonly onCargo: (cargo: string) => void;
}

function Firmante({ nombre, cargo, texts, onCargo }: FirmanteProps) {
  const id = useId();
  return (
    <div className="grid gap-4 border-t border-line-soft pt-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <p className={fieldLabel}>{texts.firmante}</p>
        <p className="text-body text-ink-secondary">{nombre ?? texts.sinNombre}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className={fieldLabel}>
          {texts.cargo}
        </label>
        <input
          id={id}
          type="text"
          value={cargo}
          maxLength={LIMITES_EMPRESA.cargo}
          aria-describedby={`${id}-ayuda`}
          onChange={(e) => onCargo(e.target.value)}
          className={cn(fieldControl, 'h-11')}
        />
        <p id={`${id}-ayuda`} className={fieldHint}>
          {texts.cargoAyuda}
        </p>
      </div>
    </div>
  );
}

export const ConfigEmpresa = conLimiteDeError(ConfigEmpresaIsla, 'ConfigEmpresa');
