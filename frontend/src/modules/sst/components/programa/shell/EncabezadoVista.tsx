import type { Actividad } from '@volador/shared';
import { Badge } from '@core/ui/atoms/Badge';
import { Icon } from '@core/ui/icons/Icon';
import type { ProgramaTexts } from '@modules/sst/domain/types';
import { tipoIcon } from '@modules/sst/components/programa/ProgramaSidebar';

const tituloClass = 'text-2xl font-semibold tracking-tight text-balance text-ink sm:text-3xl';

/** Encabezado del certificado. */
export function EncabezadoCertificado({ texts, titulo }: { readonly texts: ProgramaTexts; readonly titulo: string }) {
  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <Badge>
          <Icon name="badge-check" className="size-3" />
          {texts.certificateEntry}
        </Badge>
      </div>
      <h1 className={tituloClass}>{titulo}</h1>
    </header>
  );
}

/** Encabezado de una actividad: código del formato (o el tipo), "Opcional", título y descripción. */
export function EncabezadoActividad({ actividad, texts }: { readonly actividad: Actividad; readonly texts: ProgramaTexts }) {
  // Formatos y enlaces muestran su descripción dentro del panel.
  const conDescripcion = actividad.descripcion && actividad.tipo !== 'formato' && actividad.tipo !== 'enlace';
  return (
    <header className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {actividad.tipo === 'formato' && actividad.codigo ? (
          <Badge variant="mono">{actividad.codigo}</Badge>
        ) : (
          <Badge>
            <Icon name={tipoIcon[actividad.tipo]} className="size-3" />
            {texts.kinds[actividad.tipo]}
          </Badge>
        )}
        {!actividad.obligatoria && <Badge variant="warning">{texts.optional}</Badge>}
      </div>
      <h1 className={tituloClass}>{actividad.titulo}</h1>
      {conDescripcion && <p className="text-sm text-pretty text-ink-secondary">{actividad.descripcion}</p>}
    </header>
  );
}
