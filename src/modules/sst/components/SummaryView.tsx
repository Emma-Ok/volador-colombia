import { useState } from 'react';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { IconBadge } from '@core/ui/atoms/IconBadge';
import { Icon } from '@core/ui/icons/Icon';
import { MotionList } from '@core/ui/motion/MotionList';
import { cardSurface } from '@core/ui/tokens';
import type { InductionProgram } from '@modules/sst/domain/types';

export interface SummaryViewProps {
  readonly completion: InductionProgram['completion'];
}

/** Resumen final: tarjeta con la checklist de adjuntos (códigos en mono) y la instrucción de envío por correo. */
export function SummaryView({ completion }: SummaryViewProps) {
  const [copied, setCopied] = useState(false);
  const email = completion.contactEmail;

  const copy = () => {
    if (!email) return;
    navigator.clipboard
      .writeText(email)
      .then(() => setCopied(true))
      .catch(() => setCopied(false));
  };

  return (
    <section aria-labelledby="induccion-completa" className={`${cardSurface} p-5 md:p-8`}>
      <IconBadge icon="badge-check" tone="success" />
      <p className="mt-4 text-sm font-medium text-emerald-700">{completion.sealLabel}</p>
      <h2 id="induccion-completa" className="mt-1 text-2xl font-semibold tracking-tight text-zinc-900">
        {completion.title}
      </h2>
      <p className="mt-2 max-w-prose text-sm text-zinc-600">{completion.message}</p>

      <h3 className="mt-6 text-sm font-medium text-zinc-900">{completion.checklistTitle}</h3>
      <MotionList as="ul" className="mt-3 divide-y divide-zinc-100 rounded-lg border border-zinc-200" animateOnMount>
        {completion.checklist.map((item) => (
          <div key={item.id} className="flex items-start gap-3 px-3 py-2.5 text-sm text-zinc-700">
            <Icon name="circle-check" className="mt-0.5 text-emerald-600" />
            <span className="min-w-0">
              {item.code && (
                <Badge variant="mono" className="mr-2">
                  {item.code}
                </Badge>
              )}
              {item.label}
            </span>
          </div>
        ))}
      </MotionList>

      {email && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="outline" icon={copied ? 'check' : 'copy'} onClick={copy}>
            {copied ? completion.emailCopied : completion.copyEmail}
          </Button>
          <span className="font-mono text-sm text-zinc-900">{email}</span>
        </div>
      )}
    </section>
  );
}
