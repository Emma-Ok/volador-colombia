import type { ActividadModulo, CursoDetalle, EstadoPaso, PeligroCatalogo } from '@volador/shared';
import { pasoActual } from '@volador/shared/reglas';
import { useState, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import type { CapacitacionContent, ModuloTexts } from '@modules/sst/domain/types';
import { CursoVideo } from '@modules/sst/components/capacitacion/CursoVideo';
import { EvaluacionWizard } from '@modules/sst/components/capacitacion/EvaluacionWizard';
import { PeligrosWizard } from '@modules/sst/components/capacitacion/PeligrosWizard';
import { EstadoCard } from '@modules/sst/components/programa/ActividadPaneles';
import { fechaCorta, type PasoTrabajador } from '@modules/sst/lib/programa';
import { formatTemplate } from '@modules/sst/services/progress';

export interface ModuloPanelProps {
  readonly modulo: ActividadModulo;
  /** Pasos según el servidor (se actualizan tras cada logro). */
  readonly pasos: readonly EstadoPaso[];
  /** Pasos al abrir la página: deciden el paso en el que se retoma. */
  readonly pasosAlCargar: readonly EstadoPaso[];
  /** Detalle del curso (video), cargado por SSR. */
  readonly curso?: CursoDetalle | undefined;
  /** Catálogo GTC 45 (paso de peligros), cargado por SSR. */
  readonly catalogo?: readonly PeligroCatalogo[] | undefined;
  readonly texts: ModuloTexts;
  readonly capacitacion: CapacitacionContent;
  readonly loginHref: string;
  /** Esta misma página: al agotar los intentos, recargarla vuelve al video (el servidor lo reinició). */
  readonly moduloHref: string;
  /** Un paso se completó en el servidor: el recorrido vuelve a pedir el programa. */
  readonly onLogro: () => void;
  /** "Continuar: <siguiente>" del recorrido (pantalla final). */
  readonly continuar: ReactNode;
}

type Vista = PasoTrabajador | 'completado';

/**
 * Módulo del recorrido: stepper (1 Video · 2 Evaluación · 3 Peligros · ✓ Asistencia) y un solo paso a la vez en la
 * misma página. Al llegar al mínimo del video aparece "Continuar a la evaluación"; al aprobar, "Continuar a la
 * identificación de peligros" (o el cierre); al terminar, "Módulo completado ✓ · Asistencia registrada". Recargar
 * retoma el paso exacto: el primero sin completar según el servidor.
 */
export function ModuloPanel({
  modulo,
  pasos,
  pasosAlCargar,
  curso,
  catalogo,
  texts,
  capacitacion,
  loginHref,
  moduloHref,
  onLogro,
  continuar,
}: ModuloPanelProps) {
  const [vista, setVista] = useState<Vista>(() => pasoActual(pasosAlCargar));
  const visibles = pasos.filter((p) => p.paso !== 'asistencia');
  const asistencia = pasos.find((p) => p.paso === 'asistencia');
  const estadoDe = (paso: PasoTrabajador) => pasos.find((p) => p.paso === paso)?.estado ?? 'pendiente';
  /** Paso siguiente al indicado dentro del módulo (o el cierre). */
  const despuesDe = (paso: PasoTrabajador): Vista => {
    const i = visibles.findIndex((p) => p.paso === paso);
    const siguiente = visibles[i + 1];
    return siguiente && siguiente.paso !== 'asistencia' ? siguiente.paso : 'completado';
  };
  const botonA = (destino: Vista) => {
    const label =
      destino === 'evaluacion' ? texts.continuarEvaluacion : destino === 'peligros' ? texts.continuarPeligros : texts.verResultado;
    return (
      <Button icon="arrow-right" iconPosition="end" onClick={() => setVista(destino)} data-modulo-siguiente={destino}>
        {label}
      </Button>
    );
  };

  const stepper = (
    <nav aria-label={texts.stepperLabel}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm" data-modulo-stepper>
        {pasos.map((p, i) => {
          const actual = p.paso === vista;
          const hecho = p.estado === 'completada';
          const estado = actual ? texts.estadoPaso.actual : texts.estadoPaso[p.estado];
          const navegable = p.paso !== 'asistencia' && (hecho || actual);
          const contenido = (
            <>
              <span
                aria-hidden="true"
                className={cn(
                  'flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs tabular-nums',
                  hecho ? 'bg-success-graphic text-white' : actual ? 'bg-ink text-white' : 'border border-line-strong text-ink-subtle',
                )}
              >
                {hecho ? <Icon name="check" className="size-3" /> : i + 1}
              </span>
              <span className={cn(actual ? 'font-medium text-ink' : hecho ? 'text-zinc-700' : 'text-ink-subtle')}>
                {texts.pasos[p.paso]}
              </span>
            </>
          );
          return (
            <li key={p.paso} className="flex items-center gap-1.5" data-paso={p.paso} data-estado={p.estado}>
              {i > 0 && <span aria-hidden="true" className="text-zinc-300">·</span>}
              {navegable && p.paso !== 'asistencia' ? (
                <button
                  type="button"
                  onClick={() => setVista(p.paso === 'asistencia' ? 'completado' : p.paso)}
                  aria-current={actual ? 'step' : undefined}
                  aria-label={formatTemplate(texts.pasoAria, { n: i + 1, total: pasos.length, paso: texts.pasos[p.paso], estado })}
                  className="flex min-h-11 items-center gap-1.5 rounded-lg px-2 hover:bg-surface-muted desk:min-h-9 desk:px-1.5"
                >
                  {contenido}
                </button>
              ) : (
                <span
                  className="flex min-h-11 items-center gap-1.5 px-2 desk:min-h-9 desk:px-1.5"
                  aria-label={formatTemplate(texts.pasoAria, { n: i + 1, total: pasos.length, paso: texts.pasos[p.paso], estado })}
                >
                  {contenido}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );

  const paso = (() => {
    if (vista === 'completado') {
      if (asistencia?.estado !== 'completada') {
        // Llegó aquí antes de que el servidor confirme (o falta un paso): se retoma el que falte.
        const falta = pasoActual(pasos);
        if (falta !== 'completado') {
          return (
            <EstadoCard icon="clock" tone="neutral" title={texts.pasoBloqueado}>
              <Button icon="arrow-right" iconPosition="end" onClick={() => setVista(falta)}>
                {texts.pasos[falta]}
              </Button>
            </EstadoCard>
          );
        }
      }
      return (
        <EstadoCard
          icon="circle-check"
          tone="success"
          title={texts.completadoTitulo}
          message={asistencia?.completadaAt ? formatTemplate(texts.completadoMensaje, { fecha: fechaCorta(asistencia.completadaAt) }) : undefined}
        >
          {continuar}
          <Button variant="ghost" icon="play" onClick={() => setVista('video')}>
            {texts.repasarVideo}
          </Button>
        </EstadoCard>
      );
    }
    if (vista === 'video') {
      return curso ? (
        <CursoVideo
          curso={curso}
          texts={capacitacion.player}
          loginHref={loginHref}
          onCompletado={onLogro}
          accion={botonA(despuesDe('video'))}
        />
      ) : null;
    }
    // Evaluación y peligros exigen el paso anterior: si aún no está, se ofrece volver.
    const anterior = visibles[visibles.findIndex((p) => p.paso === vista) - 1];
    if (anterior && anterior.estado !== 'completada' && estadoDe(vista) !== 'completada') {
      return (
        <EstadoCard icon="lock" tone="locked" title={texts.pasoBloqueado}>
          {anterior.paso !== 'asistencia' && (
            <Button icon="arrow-right" iconPosition="end" onClick={() => setVista(anterior.paso === 'asistencia' ? 'completado' : anterior.paso)}>
              {texts.pasos[anterior.paso]}
            </Button>
          )}
        </EstadoCard>
      );
    }
    if (vista === 'evaluacion') {
      if (estadoDe('evaluacion') === 'completada' && pasoActual(pasosAlCargar) !== 'evaluacion') {
        return (
          <EstadoCard icon="circle-check" tone="success" title={texts.evaluacionLista}>
            {botonA(despuesDe('evaluacion'))}
          </EstadoCard>
        );
      }
      return (
        <EvaluacionWizard
          cursoId={modulo.cursoId}
          texts={capacitacion.evaluacion}
          hrefs={{ login: loginHref, video: moduloHref }}
          onResultado={onLogro}
          accion={botonA(despuesDe('evaluacion'))}
          accionFallo={
            <Button variant="outline" icon="play" onClick={() => setVista('video')}>
              {texts.volverVideo}
            </Button>
          }
        />
      );
    }
    if (estadoDe('peligros') === 'completada' && pasoActual(pasosAlCargar) !== 'peligros') {
      return (
        <EstadoCard icon="circle-check" tone="success" title={texts.peligrosListos}>
          {botonA('completado')}
        </EstadoCard>
      );
    }
    return (
      <PeligrosWizard
        cursoId={modulo.cursoId}
        catalogo={catalogo ?? []}
        texts={capacitacion.peligros}
        loginHref={loginHref}
        onRegistrado={onLogro}
        accion={botonA('completado')}
      />
    );
  })();

  return (
    <div className="flex flex-col gap-4" data-modulo data-paso-actual={vista}>
      {stepper}
      {paso}
    </div>
  );
}
