import { useState } from 'react';
import { cn } from '@core/lib/cn';
import { IconBadge } from '@core/ui/atoms/IconBadge';
import { Icon } from '@core/ui/icons/Icon';
import { conLimiteDeError } from '@core/ui/LimiteDeError';
import { Modal } from '@core/ui/molecules/Modal';
import { cardSurface, focusRing, pressable } from '@core/ui/tokens';
import type { SafetyConcept, SafetyConceptsSection } from '@modules/sst/domain/types';

export interface ConceptosClaveProps {
  readonly section: SafetyConceptsSection;
}

interface TarjetaConceptoProps {
  readonly concepto: SafetyConcept;
  readonly leido: boolean;
  readonly section: SafetyConceptsSection;
  readonly onAbrir: () => void;
}

/** Tarjeta compacta: icono, término y si ya se abrió (texto y check, nunca solo color). */
function TarjetaConcepto({ concepto, leido, section, onAbrir }: TarjetaConceptoProps) {
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={onAbrir}
      className={cn(cardSurface, pressable, focusRing, 'flex h-full w-full cursor-pointer flex-col items-start gap-2 p-3 text-left sm:p-4')}
      data-concepto={concepto.id}
      data-leido={leido || undefined}
    >
      <IconBadge icon={concepto.icon} tone={leido ? 'success' : 'neutral'} />
      <span className="text-sm leading-snug font-medium text-balance text-ink sm:text-base">{concepto.term}</span>
      <span className={cn('mt-auto flex items-center gap-1 text-xs font-medium', leido ? 'text-success' : 'text-ink-secondary')}>
        <Icon name={leido ? 'check' : 'eye'} className="size-3.5" />
        {leido ? section.readLabel : section.openLabel}
      </span>
    </button>
  );
}

/** Texto oficial completo del concepto: definición, aclaración y ejemplos. */
export function ConceptoContenido({ concepto, examplesLabel }: { readonly concepto: SafetyConcept; readonly examplesLabel: string }) {
  return (
    <div className="flex flex-col gap-3 text-body text-pretty">
      <p className="text-ink">{concepto.definition}</p>
      {concepto.detail && <p className="text-ink-secondary">{concepto.detail}</p>}
      {concepto.examples && (
        <div className="border-t border-line-soft pt-3">
          <h3 className="text-sm font-semibold text-ink">{examplesLabel}</h3>
          <ul className="mt-2 flex list-disc flex-col gap-2 pl-5 text-ink-secondary marker:text-danger">
            {concepto.examples.map((ejemplo) => (
              <li key={ejemplo}>{ejemplo}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Conceptos clave del canal de reportes: una grilla de 2 columnas y cada concepto completo en un `Modal`. Lo ya
 * abierto se marca solo en memoria (se pierde al salir de la página): no se guarda en el navegador ni en el servidor.
 */
function ConceptosClaveIsla({ section }: ConceptosClaveProps) {
  // El concepto se conserva al cerrar para que el texto no desaparezca durante la animación de salida.
  const [actual, setActual] = useState<SafetyConcept | null>(null);
  const [abierto, setAbierto] = useState(false);
  const [leidos, setLeidos] = useState<ReadonlySet<string>>(new Set());

  const abrir = (concepto: SafetyConcept) => {
    setActual(concepto);
    setAbierto(true);
    setLeidos((previos) => new Set(previos).add(concepto.id));
  };

  return (
    <section aria-labelledby="conceptos-clave">
      <h2 id="conceptos-clave" className="text-lg font-semibold tracking-tight text-ink">
        {section.title}
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-secondary">{section.intro}</p>
      <ul className="mt-4 grid grid-cols-2 gap-2 md:gap-3">
        {section.items.map((concepto) => (
          <li key={concepto.id} className="min-w-0">
            <TarjetaConcepto concepto={concepto} leido={leidos.has(concepto.id)} section={section} onAbrir={() => abrir(concepto)} />
          </li>
        ))}
      </ul>
      <Modal abierto={abierto} onCerrar={() => setAbierto(false)} titulo={actual?.term ?? section.title}>
        {actual && <ConceptoContenido concepto={actual} examplesLabel={section.examplesLabel} />}
      </Modal>
    </section>
  );
}

export const ConceptosClave = conLimiteDeError(ConceptosClaveIsla, 'ConceptosClave');
