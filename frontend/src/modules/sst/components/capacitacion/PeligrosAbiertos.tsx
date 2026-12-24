import { type ReactNode, useState } from 'react';
import type { RegistroPeligrosResultado } from '@volador/shared';
import { LIMITES_PELIGROS_ABIERTOS, PREGUNTAS_PELIGROS_ABIERTAS, formatearDocumento } from '@volador/shared/peligros-abiertos';
import { Button } from '@core/ui/atoms/Button';
import { Cargando } from '@core/ui/atoms/Cargando';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { cardSurface } from '@core/ui/tokens';
import { cn } from '@core/lib/cn';
import { peligrosAbiertosContent as t } from '@modules/sst/data/peligrosAbiertos.data';
import { usePeligrosAbiertos } from '@modules/sst/services/usePeligrosAbiertos';
import { formatTemplate } from '@modules/sst/services/progress';
import { TextField } from '@modules/sst/components/capacitacion/peligros/PeligrosPiezas';

export interface PeligrosAbiertosProps {
  readonly cursoId: string;
  readonly loginHref: string;
  readonly onRegistrado?: ((resultado: RegistroPeligrosResultado) => void) | undefined;
  /** Siguiente paso del recorrido, visible al terminar. */
  readonly accion?: ReactNode;
}

/** Datos precargados: solo lectura (se copian al enviar). */
function DatosPersona({ persona }: { readonly persona: NonNullable<ReturnType<typeof usePeligrosAbiertos>['persona']> }) {
  const filas: readonly (readonly [string, string | null])[] = [
    [t.datos.nombre, persona.nombre],
    [t.datos.documento, formatearDocumento(persona.documento)],
    [t.datos.tipoVinculacion, persona.tipoVinculacion],
    [t.datos.cargo, persona.cargo],
    [t.datos.empresaOrigen, persona.empresaOrigen],
  ];
  return (
    <section aria-labelledby="datos-persona" className="flex flex-col gap-2">
      <h3 id="datos-persona" className="text-sm font-semibold text-ink">
        {t.datosTitulo}
      </h3>
      <dl className="grid gap-x-4 gap-y-2 rounded-lg border border-line bg-surface-muted p-3 text-sm sm:grid-cols-2" data-datos-persona>
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="flex flex-col">
            <dt className="text-xs text-ink-secondary">{etiqueta}</dt>
            <dd className="font-medium text-ink">{valor ?? t.datos.vacio}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs text-ink-subtle">{t.datosAviso}</p>
    </section>
  );
}

function Terminado({ accion }: { readonly accion: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-4">
      <span className="flex size-9 items-center justify-center rounded-lg border border-success-line bg-success-soft text-success">
        <Icon name="circle-check" className="size-5" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h2 className="text-lg font-semibold text-ink">{t.listoTitulo}</h2>
        <p className="text-sm text-pretty text-ink-secondary">{t.listoMensaje}</p>
      </div>
      {accion}
    </div>
  );
}

function BloqueDatos({ f }: { readonly f: ReturnType<typeof usePeligrosAbiertos> }) {
  if (f.persona) return <DatosPersona persona={f.persona} />;
  if (f.errorDatos)
    return (
      <p role="alert" className="text-sm text-danger">
        {t.errorDatos}
      </p>
    );
  return <Cargando tamano="sm" conTexto etiqueta={t.cargandoDatos} className="text-sm" />;
}

/**
 * Identificación de peligros con preguntas abiertas (inducción, 0041): encabezado, datos precargados de solo
 * lectura y tres respuestas de 20 a 2000 caracteres; se envía una sola vez.
 */
export function PeligrosAbiertos({ cursoId, loginHref, onRegistrado, accion }: PeligrosAbiertosProps) {
  const f = usePeligrosAbiertos({ cursoId, loginHref, textoError: t.errorEnvio, onRegistrado });
  const [confirmar, setConfirmar] = useState(false);
  if (f.hecho)
    return (
      <section className={cn(cardSurface, 'p-4 sm:p-6')}>
        <Terminado accion={accion} />
      </section>
    );
  return (
    <section className={cn(cardSurface, 'flex flex-col gap-5 p-4 sm:p-6')} data-peligros-abiertos>
      <h2 className="text-lg font-semibold text-balance text-ink">{t.encabezado}</h2>
      <BloqueDatos f={f} />

      <div className="flex flex-col gap-1">
        <h3 className="text-base font-semibold text-ink">{t.seccionTitulo}</h3>
        <p className="text-sm text-pretty text-ink-secondary">{t.seccionAyuda}</p>
      </div>
      {PREGUNTAS_PELIGROS_ABIERTAS.map((p) => (
        <div key={p.id} className="flex flex-col gap-1">
          <TextField
            label={p.pregunta}
            {...(p.ayuda ? { hint: p.ayuda } : {})}
            {...(p.placeholder ? { placeholder: p.placeholder } : {})}
            value={f.respuestas[p.id]}
            maxLength={LIMITES_PELIGROS_ABIERTOS.max}
            onChange={(v) => f.cambiar(p.id, v)}
            multiline
            invalid={f.intento && f.errores[p.id] !== null}
            {...(f.errores[p.id] ? { error: f.errores[p.id] as string } : {})}
          />
          <p className="self-end text-xs text-ink-subtle">
            {formatTemplate(t.caracteres, { n: f.respuestas[p.id].trim().length, max: LIMITES_PELIGROS_ABIERTOS.max })}
          </p>
        </div>
      ))}
      <p className="text-xs font-medium text-ink-secondary">{t.aviso}</p>

      <p role="alert" className={cn('text-sm text-danger', !f.errorEnvio && !(f.intento && !f.valido) && 'sr-only')}>
        {f.errorEnvio ?? (f.intento && !f.valido ? t.faltan : '')}
      </p>
      <Button disabled={f.enviando || f.persona === null} onClick={() => (f.valido ? setConfirmar(true) : void f.enviar())}>
        {f.enviando ? t.enviando : t.enviar}
      </Button>

      <Dialog open={confirmar} onOpenChange={setConfirmar}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.confirmarTitulo}</DialogTitle>
            <DialogDescription>{t.confirmarMensaje}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmar(false)}>
              {t.confirmarCancelar}
            </Button>
            <Button
              onClick={() => {
                setConfirmar(false);
                void f.enviar();
              }}
            >
              {t.confirmarEnviar}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
