import { useState, type ReactNode } from 'react';
import type { FormatoEnviado, FormatoTrabajador } from '@volador/shared';
import { NO_RESPONDE, camposConValor, textoValor, type CampoFormato, type ValorCampo } from '@volador/shared/formatos-reglas';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { CollapseContent } from '@core/ui/motion/CollapseContent';
import { Collapsible, CollapsibleTrigger } from '@core/ui/primitives/collapsible';
import { focusRing } from '@core/ui/tokens';
import type { CapacitacionFormatoTexts } from '@modules/sst/domain/types';
import { fechaCorta } from '@modules/sst/lib/programa';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { formatTemplate } from '@modules/sst/services/progress';
import { fechaCalendario } from './Campo';

type TextosValor = Parameters<typeof textoValor>[2];

/** Valor legible de una respuesta (fechas como dd/mm/aaaa). */
function mostrarValor(campo: CampoFormato, valor: ValorCampo | undefined, textos: TextosValor): string {
  if (campo.tipo === 'fecha' && typeof valor === 'string' && valor !== NO_RESPONDE) return fechaCalendario(valor);
  if (campo.tipo === 'fechas' && Array.isArray(valor)) return valor.length > 0 ? valor.map(fechaCalendario).join(', ') : textos.vacio;
  return textoValor(campo, valor, textos);
}

interface EnviadoProps {
  readonly actividadId: string;
  readonly formato: FormatoTrabajador;
  readonly respuesta: FormatoEnviado;
  readonly texts: CapacitacionFormatoTexts;
  readonly accion?: ReactNode;
}

/** Formato ya enviado: solo lectura con su PDF, la huella y las respuestas plegadas. */
export function Enviado({ actividadId, formato, respuesta, texts, accion }: EnviadoProps) {
  const { api } = useRecorrido();
  return (
    <div className="flex flex-col gap-5" data-formato-enviado>
      <div className="flex flex-col items-start gap-4">
        <span className="flex size-9 items-center justify-center rounded-lg border border-success-line bg-success-soft text-success">
          <Icon name="circle-check" className="size-5" />
        </span>
        <div className="flex flex-col gap-1.5">
          <h2 className="text-lg font-semibold text-ink">{texts.sentTitle}</h2>
          <p className="text-sm text-pretty text-ink-secondary">
            {formatTemplate(texts.sentMessage, { fecha: fechaCorta(respuesta.enviadoAt) })}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button href={api.formatoPdf(actividadId, true)} external variant="outline" icon="file-pdf">
            {texts.viewSent}
          </Button>
          {accion}
        </div>
        <p className="flex max-w-full flex-col gap-1 text-xs text-ink-subtle">
          {texts.hashLabel}
          <Badge variant="mono" className="max-w-full truncate">
            {respuesta.hash}
          </Badge>
        </p>
      </div>
      <RespuestasEnviadas formato={formato} respuesta={respuesta} texts={texts} />
    </div>
  );
}

function RespuestasEnviadas({ formato, respuesta, texts }: Omit<EnviadoProps, 'actividadId' | 'accion'>) {
  const [open, setOpen] = useState(false);
  const textos = { si: texts.yes, no: texts.no, noResponde: texts.noAnswer, vacio: texts.empty };
  const conValor = new Set(camposConValor(formato.formato.esquema).map((c) => c.id));
  return (
    <Collapsible open={open} onOpenChange={setOpen} className="rounded-lg border border-line">
      <CollapsibleTrigger
        className={cn('flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left', focusRing)}
      >
        <span className="text-sm font-medium text-ink">{texts.answersTitle}</span>
        <Icon
          name="chevron-down"
          className={cn('size-4 text-ink-subtle transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-180')}
        />
      </CollapsibleTrigger>
      <CollapseContent open={open}>
        <div className="flex flex-col gap-4 border-t border-line-soft px-3 py-3">
          {formato.formato.esquema.secciones.map((seccion) => {
            const campos = seccion.campos.filter((c) => conValor.has(c.id));
            if (campos.length === 0) return null;
            return (
              <div key={seccion.id} className="flex flex-col gap-2">
                <h3 className="text-xs font-semibold tracking-wide text-ink-subtle uppercase">{seccion.titulo}</h3>
                <dl className="flex flex-col divide-y divide-line-soft">
                  {campos.map((campo) => (
                    <div key={campo.id} className="flex flex-col gap-0.5 py-2">
                      <dt className="text-xs text-pretty text-ink-subtle">{campo.etiqueta}</dt>
                      <dd className="text-sm text-pretty text-ink">{mostrarValor(campo, respuesta.datos[campo.id], textos)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </div>
      </CollapseContent>
    </Collapsible>
  );
}
