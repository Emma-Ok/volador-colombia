import type { CampoFormato } from '@volador/shared/formatos-reglas';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { Plegable } from '@core/ui/molecules/Plegable';
import { focusRing } from '@core/ui/tokens';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types';

/** Una línea del texto legal: subtítulo (`## `), viñeta (`- `) o párrafo. */
function LineaLegal({ linea }: { readonly linea: string }) {
  if (linea.startsWith('## ')) return <h3 className="mt-3 mb-1 text-sm font-semibold text-ink first:mt-0">{linea.slice(3)}</h3>;
  if (linea.startsWith('- ')) {
    return (
      <p className="flex gap-2 pl-2">
        <span aria-hidden="true">•</span>
        <span>{linea.slice(2)}</span>
      </p>
    );
  }
  return <p className="mb-2">{linea}</p>;
}

/** Texto legal completo en un bloque plegable con su propio scroll. */
export function TextoLegal({ campo, texts }: { readonly campo: CampoFormato; readonly texts: CapacitacionFormatoTexts }) {
  const lineas = (campo.texto ?? '').split('\n').filter((l) => l.trim() !== '');
  return (
    <Plegable
      data-texto-legal={campo.id}
      titulo={
        <>
          <Icon name="file-text" className="size-4 shrink-0 text-ink-subtle" />
          {campo.etiqueta}
        </>
      }
      accion={{ abrir: texts.readLegal, cerrar: texts.hideLegal }}
    >
      <div
        tabIndex={0}
        className={cn('max-h-80 overflow-y-auto border-t border-line-soft px-3 py-3 text-sm text-pretty text-zinc-700', focusRing)}
      >
        {lineas.map((linea, i) => (
          <LineaLegal key={i} linea={linea} />
        ))}
      </div>
    </Plegable>
  );
}
