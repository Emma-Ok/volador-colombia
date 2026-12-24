import type { ActividadModulo, CursoDetalle, EstadoPaso, PeligroCatalogo } from '@volador/shared';
import { pasoActual, type PasoModulo } from '@volador/shared/reglas';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { focusRing } from '@core/ui/tokens';
import type { CapacitacionContent, ModuloTexts } from '@modules/sst/domain/types';
import { CursoVideo } from '@modules/sst/components/capacitacion/CursoVideo';
import { EvaluacionWizard } from '@modules/sst/components/capacitacion/EvaluacionWizard';
import { PeligrosWizard } from '@modules/sst/components/capacitacion/PeligrosWizard';
import { PeligrosAbiertos } from '@modules/sst/components/capacitacion/PeligrosAbiertos';
import { EstadoCard } from '@modules/sst/components/programa/ActividadPaneles';
import { AsistenciaPanel } from '@modules/sst/components/programa/asistencia/AsistenciaPanel';
import { esPasoPropio, fechaCorta } from '@modules/sst/lib/programa';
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
  /**
   * Cierre propio del módulo (la inducción general: su certificado). Con él, el último paso del stepper es el cierre y
   * al terminar se muestra esto en vez de "Módulo completado".
   */
  readonly cierre?: ReactNode;
}

type Vista = PasoModulo | 'completado';

/**
 * Módulo del recorrido: stepper (1 Video · 2 Evaluación · 3 Peligros · ✓ Asistencia) y un solo paso a la vez en la
 * misma página. Con formulario de asistencia, esta se llena después del video; sin él, se registra sola al final. Al llegar al mínimo del video aparece "Continuar a la evaluación"; al aprobar, "Continuar a la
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
  cierre,
}: ModuloPanelProps) {
  const [vista, setVista] = useState<Vista>(() => pasoActual(pasosAlCargar));
  const pasoRef = useFocoAlCambiarPaso(vista);
  const visibles = pasos.filter(esPasoPropio);
  /** Paso siguiente al indicado dentro del módulo (o el cierre). */
  const despuesDe = (paso: PasoModulo): Vista => {
    const i = visibles.findIndex((p) => p.paso === paso);
    return visibles[i + 1]?.paso ?? 'completado';
  };
  const botonA = (destino: Vista) => (
    <Button icon="arrow-right" iconPosition="end" onClick={() => setVista(destino)} data-modulo-siguiente={destino}>
      {etiquetaContinuar(destino, texts)}
    </Button>
  );
  const m: Modulo = {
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
    cierre,
    visibles,
    setVista,
    botonA,
    despuesDe,
    estadoDe: (paso) => pasos.find((p) => p.paso === paso)?.estado ?? 'pendiente',
  };

  return (
    <div className="flex flex-col gap-4" data-modulo data-paso-actual={vista}>
      <Stepper pasos={pasos} vista={vista} texts={texts} onVista={setVista} conCierre={cierre !== undefined} />
      <div
        ref={pasoRef}
        tabIndex={-1}
        role="group"
        aria-label={vista === 'completado' ? undefined : texts.pasos[vista]}
        className="focus:outline-none"
      >
        <CuerpoPaso m={m} vista={vista} />
      </div>
    </div>
  );
}

/**
 * Al pasar de un paso a otro, el botón que se tocó desaparece y el foco se perdería: va al paso nuevo, para que el
 * lector de pantalla lo anuncie. No al cargar la página, ni si el paso ya puso el foco en su título.
 */
function useFocoAlCambiarPaso(vista: Vista) {
  const ref = useRef<HTMLDivElement>(null);
  const anterior = useRef(vista);
  useEffect(() => {
    if (anterior.current === vista) return;
    anterior.current = vista;
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus();
  }, [vista]);
  return ref;
}

/** Lo que comparten los pasos del módulo. */
interface Modulo extends Omit<ModuloPanelProps, 'continuar' | 'cierre'> {
  readonly continuar: ReactNode;
  readonly cierre?: ReactNode;
  readonly visibles: readonly EstadoPaso[];
  readonly setVista: (vista: Vista) => void;
  readonly botonA: (destino: Vista) => ReactNode;
  readonly despuesDe: (paso: PasoModulo) => Vista;
  readonly estadoDe: (paso: PasoModulo) => EstadoPaso['estado'];
}

function etiquetaContinuar(destino: Vista, texts: ModuloTexts): string {
  if (destino === 'asistencia') return texts.continuarAsistencia;
  if (destino === 'evaluacion') return texts.continuarEvaluacion;
  if (destino === 'peligros') return texts.continuarPeligros;
  return texts.verResultado;
}

interface StepperProps {
  readonly pasos: readonly EstadoPaso[];
  readonly vista: Vista;
  readonly texts: ModuloTexts;
  readonly onVista: (vista: Vista) => void;
  /** El último paso (asistencia automática) es el cierre del módulo: se muestra al terminar. */
  readonly conCierre?: boolean;
}

/** 1 Video · 2 Evaluación · 3 Peligros · ✓ Asistencia: se puede volver a un paso hecho o al actual. */
function Stepper({ pasos, vista, texts, onVista, conCierre = false }: StepperProps) {
  // Con cierre propio, el paso automático del final es la pantalla de cierre («completado»).
  const esCierre = (paso: PasoModulo) => conCierre && paso === 'asistencia';
  return (
    <nav aria-label={texts.stepperLabel}>
      <ol className="flex flex-wrap items-center gap-x-1.5 gap-y-2 text-sm" data-modulo-stepper>
        {pasos.map((p, i) => (
          <PasoStepper
            key={p.paso}
            p={p}
            i={i}
            total={pasos.length}
            actual={esCierre(p.paso) ? vista === 'completado' : p.paso === vista}
            cierre={esCierre(p.paso)}
            texts={texts}
            onVista={(v) => onVista(esCierre(p.paso) ? 'completado' : v)}
          />
        ))}
      </ol>
    </nav>
  );
}

function claseCirculo(hecho: boolean, actual: boolean): string {
  if (hecho) return 'bg-success-graphic text-white';
  return actual ? 'bg-ink text-white' : 'border border-line-strong text-ink-subtle';
}

function claseEtiqueta(hecho: boolean, actual: boolean): string {
  if (actual) return 'font-medium text-ink';
  return hecho ? 'text-zinc-700' : 'text-ink-subtle';
}

interface PasoStepperProps {
  readonly p: EstadoPaso;
  readonly i: number;
  readonly total: number;
  readonly actual: boolean;
  readonly cierre: boolean;
  readonly texts: ModuloTexts;
  readonly onVista: (vista: Vista) => void;
}

function PasoStepper({ p, i, total, actual, cierre, texts, onVista }: PasoStepperProps) {
  const hecho = p.estado === 'completada';
  const estado = actual ? texts.estadoPaso.actual : texts.estadoPaso[p.estado];
  const navegable = (esPasoPropio(p) || cierre) && (hecho || actual);
  const ariaLabel = formatTemplate(texts.pasoAria, { n: i + 1, total, paso: texts.pasos[p.paso], estado });
  const contenido = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          'flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-xs tabular-nums',
          claseCirculo(hecho, actual),
        )}
      >
        {hecho ? <Icon name="check" className="size-3" /> : i + 1}
      </span>
      <span className={cn(claseEtiqueta(hecho, actual))}>{texts.pasos[p.paso]}</span>
    </>
  );
  return (
    <li className="flex items-center gap-1.5" data-paso={p.paso} data-estado={p.estado}>
      {i > 0 && (
        <span aria-hidden="true" className="text-zinc-300">
          ·
        </span>
      )}
      {navegable ? (
        <button
          type="button"
          onClick={() => onVista(p.paso)}
          aria-current={actual ? 'step' : undefined}
          aria-label={ariaLabel}
          className={cn('flex min-h-11 items-center gap-1.5 rounded-lg px-2 hover:bg-surface-muted desk:min-h-9 desk:px-1.5', focusRing)}
        >
          {contenido}
        </button>
      ) : (
        // Un `aria-label` en un `<span>` no se anuncia: el estado ("bloqueado") va como texto oculto.
        <span className="flex min-h-11 items-center px-2 desk:min-h-9 desk:px-1.5">
          <span className="sr-only">{ariaLabel}</span>
          <span aria-hidden="true" className="flex items-center gap-1.5">
            {contenido}
          </span>
        </span>
      )}
    </li>
  );
}

/** El paso que se ve: cierre, video, asistencia, evaluación o peligros (desde el segundo, cada uno exige el anterior). */
function CuerpoPaso({ m, vista }: { readonly m: Modulo; readonly vista: Vista }) {
  if (vista === 'completado') return <PasoCompletado m={m} />;
  if (vista === 'video') {
    if (!m.curso) return null;
    return (
      <CursoVideo
        curso={m.curso}
        texts={m.capacitacion.player}
        loginHref={m.loginHref}
        onCompletado={m.onLogro}
        accion={m.botonA(m.despuesDe('video'))}
      />
    );
  }
  // Los demás exigen el paso anterior: si aún no está, se ofrece volver.
  const anterior = m.visibles[m.visibles.findIndex((p) => p.paso === vista) - 1];
  if (anterior && anterior.estado !== 'completada' && m.estadoDe(vista) !== 'completada') {
    return (
      <EstadoCard icon="lock" tone="locked" title={m.texts.pasoBloqueado}>
        <Button icon="arrow-right" iconPosition="end" onClick={() => m.setVista(anterior.paso)}>
          {m.texts.pasos[anterior.paso]}
        </Button>
      </EstadoCard>
    );
  }
  if (vista === 'asistencia') {
    return (
      <AsistenciaPanel
        actividadId={m.modulo.id}
        yaRegistrada={m.estadoDe('asistencia') === 'completada'}
        loginHref={m.loginHref}
        onRegistrada={m.onLogro}
        accion={m.botonA(m.despuesDe('asistencia'))}
      />
    );
  }
  if (vista === 'evaluacion') return <PasoEvaluacion m={m} />;
  return <PasoPeligros m={m} />;
}

/** Cierre del módulo (asistencia registrada); si el servidor aún no la confirma, se retoma el paso que falte. */
function PasoCompletado({ m }: { readonly m: Modulo }) {
  const { texts, pasos, setVista } = m;
  const asistencia = pasos.find((p) => p.paso === 'asistencia');
  const falta = pasoActual(pasos);
  const sinCerrar = asistencia?.conFormulario === true || asistencia?.estado !== 'completada';
  if (sinCerrar && falta !== 'completado') {
    return (
      <EstadoCard icon="clock" tone="neutral" title={texts.pasoBloqueado}>
        <Button icon="arrow-right" iconPosition="end" onClick={() => setVista(falta)}>
          {texts.pasos[falta]}
        </Button>
      </EstadoCard>
    );
  }
  if (m.cierre !== undefined) return <div data-modulo-cierre>{m.cierre}</div>;
  return (
    <EstadoCard
      icon="circle-check"
      tone="success"
      title={texts.completadoTitulo}
      message={
        asistencia?.completadaAt ? formatTemplate(texts.completadoMensaje, { fecha: fechaCorta(asistencia.completadaAt) }) : undefined
      }
    >
      {m.continuar}
      <Button variant="ghost" icon="play" onClick={() => setVista('video')}>
        {texts.repasarVideo}
      </Button>
    </EstadoCard>
  );
}

/** Evaluación (o "ya aprobada" si se aprobó antes de abrir la página). */
function PasoEvaluacion({ m }: { readonly m: Modulo }) {
  if (m.estadoDe('evaluacion') === 'completada' && pasoActual(m.pasosAlCargar) !== 'evaluacion') {
    return (
      <EstadoCard icon="circle-check" tone="success" title={m.texts.evaluacionLista}>
        {m.botonA(m.despuesDe('evaluacion'))}
      </EstadoCard>
    );
  }
  return (
    <EvaluacionWizard
      cursoId={m.modulo.cursoId}
      texts={m.capacitacion.evaluacion}
      hrefs={{ login: m.loginHref, video: m.moduloHref }}
      onResultado={m.onLogro}
      accion={m.botonA(m.despuesDe('evaluacion'))}
      accionFallo={
        <Button variant="outline" icon="play" onClick={() => m.setVista('video')}>
          {m.texts.volverVideo}
        </Button>
      }
    />
  );
}

/** Identificación de peligros (o "ya registrada" si se hizo antes de abrir la página). */
function PasoPeligros({ m }: { readonly m: Modulo }) {
  if (m.estadoDe('peligros') === 'completada' && pasoActual(m.pasosAlCargar) !== 'peligros') {
    return (
      <EstadoCard icon="circle-check" tone="success" title={m.texts.peligrosListos}>
        {m.botonA('completado')}
      </EstadoCard>
    );
  }
  if (m.modulo.config.peligrosModo === 'abierta') {
    return <PeligrosAbiertos cursoId={m.modulo.cursoId} loginHref={m.loginHref} onRegistrado={m.onLogro} accion={m.botonA('completado')} />;
  }
  return (
    <PeligrosWizard
      cursoId={m.modulo.cursoId}
      catalogo={m.catalogo ?? []}
      texts={m.capacitacion.peligros}
      loginHref={m.loginHref}
      onRegistrado={m.onLogro}
      accion={m.botonA('completado')}
    />
  );
}
