import { useState, type ReactNode } from 'react';
import type { ActividadFormato, FormatoEnviado, FormatoTrabajador } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface, focusRing } from '@core/ui/tokens';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types';
import { Diligenciar } from './formato/Diligenciar';
import { Enviado } from './formato/Enviado';

export interface FormatoDigitalProps {
  readonly actividad: ActividadFormato;
  readonly formato: FormatoTrabajador;
  readonly texts: CapacitacionFormatoTexts;
  readonly loginHref: string;
  /** Tras enviarlo: el servidor ya completó la actividad; se vuelve a pedir el programa. */
  readonly onEnviado: () => void;
  /** "Continuar: …" (siguiente actividad o certificado). */
  readonly accion?: ReactNode;
}

/**
 * Formato digital (TH-FOR-011, SST-FOR-057, encuesta SST-FOR-011): un paso por sección y, si el formato lleva
 * firma, uno final para firmar. Los datos del registro llegan bloqueados (el servidor los reescribe igual); lo ya
 * respondido en otro formato llega propuesto y se puede corregir. Los calculados (edad, IMC…) se muestran al vuelo
 * y el servidor los vuelve a calcular. La validación es la misma de `shared` en el navegador y en el servidor, y al
 * enviarlo queda de solo lectura con su PDF. La descarga en blanco es secundaria y no cuenta.
 */
export function FormatoDigital({ actividad, formato, texts, loginHref, onEnviado, accion }: FormatoDigitalProps) {
  const [respuesta, setRespuesta] = useState<FormatoEnviado | null>(formato.respuesta);
  return (
    <section aria-label={formato.formato.titulo} className={cn(cardSurface, 'flex flex-col gap-6 p-4 sm:p-6 desk:p-8')}>
      {respuesta ? (
        <Enviado actividadId={actividad.id} formato={formato} respuesta={respuesta} texts={texts} accion={accion} />
      ) : (
        <Diligenciar
          actividadId={actividad.id}
          formato={formato}
          texts={texts}
          loginHref={loginHref}
          onEnviado={(enviado) => {
            setRespuesta(enviado);
            onEnviado();
          }}
        />
      )}
      <BlankDownload href={actividad.config.archivoUrl} nombre={actividad.config.nombreArchivo} texts={texts} />
    </section>
  );
}

/** "Descargar formato en blanco": enlace secundario de consulta (no completa la actividad). */
function BlankDownload({
  href,
  nombre,
  texts,
}: {
  readonly href: string;
  readonly nombre: string | null;
  readonly texts: CapacitacionFormatoTexts;
}) {
  return (
    <div className="flex flex-col gap-1 border-t border-line-soft pt-4">
      <a
        href={href}
        download={nombre ?? true}
        className={cn(
          'inline-flex w-fit items-center gap-1.5 rounded-md text-sm text-ink-secondary underline-offset-4 hover:text-ink hover:underline',
          focusRing,
        )}
        data-formato-blanco
      >
        <Icon name="download" className="size-4" />
        {texts.blankDownload}
      </a>
      <p className="text-xs text-ink-subtle">{texts.blankHint}</p>
    </div>
  );
}
