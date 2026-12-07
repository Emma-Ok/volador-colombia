import type { Actividad, CursoDetalle, DocumentosContratista, FormatoTrabajador, PeligroCatalogo, ProgramaTrabajador } from '@volador/shared';
import type { Audiencia } from '@volador/shared/reglas';
import { LayoutGroup, MotionConfig } from 'motion/react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { cn } from '@core/lib/cn';
import { progressDone, progressFill, progressTrack } from '@core/ui/tokens';
import { hasModifier, hasOpenModal, isTypingTarget } from '@core/lib/keyboard';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { celebrate } from '@core/ui/celebrate';
import { DESKTOP_QUERY, useMediaQuery } from '@core/ui/hooks/useMediaQuery';
import { Icon } from '@core/ui/icons/Icon';
import { Container } from '@core/ui/layout/Container';
import { ActionDock } from '@core/ui/molecules/ActionDock';
import { DetailSheet } from '@core/ui/molecules/DetailSheet';
import { Toaster } from '@core/ui/molecules/Toaster';
import { Progress } from '@core/ui/primitives/progress';
import { TooltipProvider } from '@core/ui/primitives/tooltip';
import type { CapacitacionContent, DocumentosTexts, InduccionContent, QuickLink } from '@modules/sst/domain/types';
import { ActivityNav } from '@modules/sst/components/ActivityNav';
import { WizardHeader } from '@modules/sst/components/WizardHeader';
import { CertificadoViewer } from '@modules/sst/components/capacitacion/CertificadoViewer';
import { CursoVideo } from '@modules/sst/components/capacitacion/CursoVideo';
import { EvaluacionWizard } from '@modules/sst/components/capacitacion/EvaluacionWizard';
import { PeligrosWizard } from '@modules/sst/components/capacitacion/PeligrosWizard';
import { EnlacePanel, EstadoCard, FormatoPanel } from '@modules/sst/components/programa/ActividadPaneles';
import { DocumentoPanel } from '@modules/sst/components/programa/DocumentoPanel';
import { FormatoDigital } from '@modules/sst/components/programa/FormatoDigital';
import { ModuloPanel } from '@modules/sst/components/programa/ModuloPanel';
import { ProgramaSidebar, tipoIcon } from '@modules/sst/components/programa/ProgramaSidebar';
import { actividadHref, certificadoHref, verificarHref } from '@modules/sst/lib/capacitacion';
import { RECORRIDOS, RecorridoContext, useRecorrido } from '@modules/sst/lib/recorrido';
import { TrabajoEnCursoContext } from '@modules/sst/lib/trabajoEnCurso';
import {
  adyacentes,
  buscarActividad,
  dependenciaDe,
  estadoDe,
  fechaCorta,
  pendientesObligatorias,
  resumenDe,
  siguienteDestino,
} from '@modules/sst/lib/programa';
import { completarActividad, fetchPrograma } from '@modules/sst/services/capacitacionApi';
import { DOCK_CTA_DOM_ID, formatTemplate } from '@modules/sst/services/progress';

/** Qué muestra el detalle: una actividad (con los datos que su panel necesita, cargados por SSR) o el certificado. */
export type ProgramaVista =
  | {
      readonly kind: 'actividad';
      readonly actividadId: string;
      /** Actividad de video o módulo: detalle del curso con su progreso. */
      readonly curso?: CursoDetalle | undefined;
      /** Identificación de peligros (suelta o paso de un módulo): catálogo GTC 45 activo. */
      readonly catalogo?: readonly PeligroCatalogo[] | undefined;
      /** Formato digital: esquema, datos prellenados y la respuesta si ya lo envió. */
      readonly formato?: FormatoTrabajador | undefined;
      /** Documento del contratista: estado de sus requisitos y archivos. */
      readonly documentos?: DocumentosContratista | undefined;
    }
  | { readonly kind: 'certificado' };

export interface ProgramaShellProps {
  /** Programa con el estado de cada actividad, calculado por el servidor al cargar la página. */
  readonly programa: ProgramaTrabajador;
  readonly vista: ProgramaVista;
  readonly content: InduccionContent;
  readonly capacitacion: CapacitacionContent;
  readonly quickLinks: readonly QuickLink[];
  /** Ingreso con regreso a esta página (sesión vencida). */
  readonly loginHref: string;
  /** Recorrido de contratistas: textos del panel de documentos y vacunas. */
  readonly documentosTexts?: DocumentosTexts | undefined;
}

const ROW_INDICATOR_ID = 'induccion-fila-activa';
/** Separación de los toasts en móvil: por encima de la barra de acción fija. */
const DOCK_TOAST_OFFSET = 88;

/**
 * Isla raíz del recorrido `/sst` (una por página: `/sst/actividad/[id]` y `/sst/certificado`).
 * Escritorio (≥1024px): panel lateral (proyecto, progreso N/total y %, accesos rápidos, secciones con sus
 * actividades y "Continuar: …") + detalle de la actividad con Anterior/Siguiente. Móvil: barra fija con el
 * progreso y el botón que abre el panel lateral en un drawer; el detalle ocupa la pantalla y "Continuar" queda
 * en la barra inferior. El estado lo calcula el servidor: tras cada logro se vuelve a pedir el programa.
 */
export function ProgramaShell({ audiencia = 'trabajador', ...props }: ProgramaShellProps & { readonly audiencia?: Audiencia }) {
  return (
    <RecorridoContext.Provider value={RECORRIDOS[audiencia]}>
      <ProgramaShellContenido {...props} />
    </RecorridoContext.Provider>
  );
}

function ProgramaShellContenido({ programa: inicial, vista, content, capacitacion, quickLinks, loginHref, documentosTexts }: ProgramaShellProps) {
  const { api, rutas } = useRecorrido();
  const [programa, setPrograma] = useState(inicial);
  const [saving, setSaving] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  /**
   * Hasta que la isla se hidrata (con poca señal tarda: ~230 KB gzip de JS), el detalle va en un `<fieldset
   * disabled>`: sus formularios no hacen un envío nativo (sin JS) y se ve "Cargando la actividad…".
   */
  const [hidratado, setHidratado] = useState(false);
  useEffect(() => setHidratado(true), []);
  /** Formatos con cambios o archivos elegidos sin subir: mientras haya alguno, no se muestra "Continuar" abajo. */
  const [enCurso, setEnCurso] = useState<ReadonlySet<string>>(() => new Set());
  const marcarEnCurso = useCallback((id: string, activo: boolean) => {
    setEnCurso((previo) => {
      if (previo.has(id) === activo) return previo;
      const siguiente = new Set(previo);
      if (activo) siguiente.add(id);
      else siguiente.delete(id);
      return siguiente;
    });
  }, []);
  const texts = content.programa;
  const { labels } = content;

  const abiertaId = vista.kind === 'actividad' ? vista.actividadId : 'certificado';
  const actividad = vista.kind === 'actividad' ? buscarActividad(programa, vista.actividadId) : undefined;
  const summary = resumenDe(programa.progreso);
  const titulo = programa.programa.proyecto ?? content.shortTitle;

  // --- Logros: toast por cada actividad nueva y confeti (una vez) al completar el programa -----------------
  const previo = useRef(inicial.progreso);
  useEffect(() => {
    const antes = previo.current;
    const ahora = programa.progreso;
    previo.current = ahora;
    if (!antes.certificado.disponible && ahora.certificado.disponible) {
      toast.success(texts.toastComplete, { id: 'programa-progreso' });
      void celebrate();
    } else if (ahora.completadas > antes.completadas) {
      toast.success(formatTemplate(texts.toastDone, { completed: ahora.completadas, total: ahora.total }), { id: 'programa-progreso' });
    }
  }, [programa.progreso, texts.toastComplete, texts.toastDone]);

  const irAIngresar = useCallback(() => window.location.assign(loginHref), [loginHref]);

  /** Tras un logro automático (video, evaluación, peligros): el servidor ya lo registró; se pide el programa. */
  const refrescar = useCallback(async () => {
    const result = await fetchPrograma(api);
    if (result.ok) setPrograma(result.data);
    else if (result.status === 401) irAIngresar();
  }, [irAIngresar]);

  /** Formato o enlace: "Marcar como firmado / leído" se guarda en el servidor. */
  const confirmar = useCallback(
    async (actividadId: string) => {
      if (saving) return;
      setSaving(true);
      const result = await completarActividad(api, actividadId);
      setSaving(false);
      if (result.ok) {
        setPrograma(result.data);
        return;
      }
      if (result.status === 401) return irAIngresar();
      toast.error(result.message || texts.saveError);
    },
    [saving, irAIngresar, texts.saveError],
  );

  // --- Navegación: Anterior / Siguiente y "Continuar" -------------------------------------------------------
  const vecinas = actividad ? adyacentes(programa, actividad.id) : undefined;
  const destinoDe = (a: Actividad | undefined) => (a ? { title: a.titulo, href: actividadHref(a.id, rutas) } : undefined);
  const ultima = programa.programa.secciones.flatMap((s) => s.actividades).at(-1);
  const sugerido = siguienteDestino(programa, vista.kind === 'actividad' ? vista.actividadId : null);
  // En la entrada del certificado no se ofrece "Ver mi certificado" (ya está en pantalla).
  const destino = vista.kind === 'certificado' && sugerido?.kind === 'certificado' ? null : sugerido;
  const continuar =
    destino === null ? null : destino.kind === 'certificado'
      ? { label: texts.viewCertificate, href: certificadoHref(rutas), icon: 'badge-check' as const }
      : { label: formatTemplate(texts.continue, { title: destino.actividad.titulo }), href: actividadHref(destino.actividad.id, rutas), icon: 'arrow-right' as const };
  const accionContinuar = continuar && (
    <Button href={continuar.href} icon={continuar.icon} iconPosition="end" className="max-w-full min-w-0" data-continue>
      <span className="truncate">{continuar.label}</span>
    </Button>
  );

  // Atajos de escritorio: ←/→ (o j/k) cambian de actividad.
  const atajos = useRef<{ prev?: string | undefined; next?: string | undefined }>({});
  atajos.current = {
    prev: vecinas?.prev ? actividadHref(vecinas.prev.id, rutas) : vista.kind === 'certificado' && ultima ? actividadHref(ultima.id, rutas) : undefined,
    next: vecinas?.next ? actividadHref(vecinas.next.id, rutas) : vecinas && programa.progreso.certificado.disponible ? certificadoHref(rutas) : undefined,
  };
  useEffect(() => {
    if (!isDesktop) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || hasModifier(event) || isTypingTarget(event.target) || hasOpenModal(document)) return;
      const destinoTecla =
        event.key === 'ArrowRight' || event.key.toLowerCase() === 'j'
          ? atajos.current.next
          : event.key === 'ArrowLeft' || event.key.toLowerCase() === 'k'
            ? atajos.current.prev
            : undefined;
      if (!destinoTecla) return;
      event.preventDefault();
      window.location.assign(destinoTecla);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isDesktop]);

  // --- Detalle -----------------------------------------------------------------------------------------------
  const detalle = (() => {
    if (vista.kind === 'certificado') {
      const { codigo } = programa.progreso.certificado;
      if (!codigo) {
        return (
          <EstadoCard
            icon="lock"
            tone="locked"
            title={texts.certificateLockedTitle}
            message={formatTemplate(texts.certificateLockedMessage, { pendientes: pendientesObligatorias(programa) })}
          >
            {accionContinuar}
          </EstadoCard>
        );
      }
      return (
        <div className="flex flex-col gap-5">
          <p className="text-sm text-pretty text-ink-secondary">{capacitacion.certificado.intro}</p>
          <p className="flex flex-wrap items-center gap-2 text-xs text-ink-subtle">
            {capacitacion.certificado.codeLabel}
            <span data-certificado-codigo>
              <Badge variant="mono">{codigo}</Badge>
            </span>
          </p>
          <CertificadoViewer
            previewUrl={api.certificadoPdf(codigo, true)}
            downloadUrl={api.certificadoPdf(codigo)}
            texts={capacitacion.certificado}
          />
          <div>
            <Button href={verificarHref(codigo)} variant="ghost" icon="shield">
              {capacitacion.certificado.verifyLink}
            </Button>
          </div>
        </div>
      );
    }
    if (!actividad) return null;
    const estado = estadoDe(programa, actividad.id);
    const dependencia = dependenciaDe(programa, actividad);
    // Evaluación y peligros deciden con el estado al abrir la página: si cambia aquí (aprobar, registrar o agotar
    // los intentos, que vuelve a bloquear la evaluación), el asistente conserva su pantalla de resultado
    // ("¡Aprobaste!", "¡Listo!", "Debes volver a ver el video") hasta que el trabajador navegue.
    const alCargar = estadoDe(inicial, actividad.id);
    const completadaAlCargar = alCargar.estado === 'completada' ? alCargar.completadaAt : null;
    const conAsistente = actividad.tipo === 'evaluacion' || actividad.tipo === 'peligros' || actividad.tipo === 'modulo';
    const decide = conAsistente ? alCargar : estado;
    if (decide.bloqueada && decide.estado !== 'completada') {
      return (
        <EstadoCard
          icon="lock"
          tone="locked"
          title={texts.lockedTitle}
          message={dependencia ? `${formatTemplate(texts.lockedHint, { titulo: dependencia.titulo })}.` : undefined}
        >
          {dependencia && (
            <Button href={actividadHref(dependencia.id, rutas)} icon="arrow-right" iconPosition="end" className="max-w-full min-w-0">
              <span className="truncate">{formatTemplate(texts.goTo, { titulo: dependencia.titulo })}</span>
            </Button>
          )}
        </EstadoCard>
      );
    }
    const completadaAt = estado.estado === 'completada' ? estado.completadaAt : null;
    switch (actividad.tipo) {
      case 'formato':
        if (actividad.formatoId !== null && vista.kind === 'actividad' && vista.formato) {
          return (
            <FormatoDigital
              actividad={actividad}
              formato={vista.formato}
              texts={capacitacion.formato}
              loginHref={loginHref}
              onEnviado={() => void refrescar()}
              accion={accionContinuar}
            />
          );
        }
        return (
          <FormatoPanel
            actividad={actividad}
            content={content}
            completadaAt={completadaAt}
            busy={saving}
            onConfirm={() => void confirmar(actividad.id)}
          />
        );
      case 'documento':
        return documentosTexts ? (
          <DocumentoPanel
            actividad={actividad}
            documentos={vista.documentos}
            texts={documentosTexts}
            loginHref={loginHref}
            onCambio={() => void refrescar()}
            accion={accionContinuar}
          />
        ) : null;
      case 'enlace':
        return (
          <EnlacePanel
            actividad={actividad}
            content={content}
            completadaAt={completadaAt}
            busy={saving}
            onConfirm={() => void confirmar(actividad.id)}
          />
        );
      case 'video':
        return vista.curso ? (
          <CursoVideo
            curso={vista.curso}
            texts={capacitacion.player}
            loginHref={loginHref}
            onCompletado={() => void refrescar()}
            accion={accionContinuar}
          />
        ) : null;
      case 'evaluacion': {
        const video = programa.programa.secciones
          .flatMap((s) => s.actividades)
          .find((a) => a.tipo === 'video' && a.cursoId === actividad.cursoId);
        if (completadaAlCargar) {
          return (
            <EstadoCard
              icon="circle-check"
              tone="success"
              title={texts.evaluacionDoneTitle}
              message={`${formatTemplate(texts.completedOn, { fecha: fechaCorta(completadaAlCargar) })}. ${texts.evaluacionDoneMessage}`}
            >
              {accionContinuar}
            </EstadoCard>
          );
        }
        return (
          <EvaluacionWizard
            cursoId={actividad.cursoId}
            texts={capacitacion.evaluacion}
            hrefs={{ login: loginHref, video: video ? actividadHref(video.id, rutas) : actividadHref(actividad.id, rutas) }}
            onResultado={() => void refrescar()}
            accion={accionContinuar}
          />
        );
      }
      case 'peligros':
        if (completadaAlCargar) {
          return (
            <EstadoCard icon="circle-check" tone="success" title={texts.peligrosDoneTitle} message={texts.peligrosDoneMessage}>
              {accionContinuar}
            </EstadoCard>
          );
        }
        return (
          <PeligrosWizard
            cursoId={actividad.cursoId}
            catalogo={vista.catalogo ?? []}
            texts={capacitacion.peligros}
            loginHref={loginHref}
            onRegistrado={() => void refrescar()}
            accion={accionContinuar}
          />
        );
      case 'modulo':
        return (
          <ModuloPanel
            modulo={actividad}
            pasos={estado.pasos ?? []}
            pasosAlCargar={alCargar.pasos ?? []}
            curso={vista.curso}
            catalogo={vista.catalogo}
            texts={texts.modulo}
            capacitacion={capacitacion}
            loginHref={loginHref}
            moduloHref={actividadHref(actividad.id, rutas)}
            onLogro={() => void refrescar()}
            continuar={accionContinuar}
          />
        );
      case 'asistencia': {
        const origen = dependencia?.titulo ?? '';
        return completadaAt ? (
          <EstadoCard
            icon="circle-check"
            tone="success"
            title={actividad.titulo}
            message={formatTemplate(texts.asistenciaDone, { fecha: fechaCorta(completadaAt), titulo: origen })}
          >
            {accionContinuar}
          </EstadoCard>
        ) : (
          <EstadoCard icon="clock" tone="neutral" title={actividad.titulo} message={formatTemplate(texts.asistenciaPending, { titulo: origen })}>
            {dependencia && (
              <Button href={actividadHref(dependencia.id, rutas)} icon="arrow-right" iconPosition="end" className="max-w-full min-w-0">
                <span className="truncate">{formatTemplate(texts.goTo, { titulo: origen })}</span>
              </Button>
            )}
          </EstadoCard>
        );
      }
    }
  })();

  const encabezado =
    vista.kind === 'certificado' ? (
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <Badge>
            <Icon name="badge-check" className="size-3" />
            {texts.certificateEntry}
          </Badge>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-balance text-ink sm:text-3xl">{capacitacion.certificado.title}</h1>
      </header>
    ) : actividad ? (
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
        <h1 className="text-2xl font-semibold tracking-tight text-balance text-ink sm:text-3xl">{actividad.titulo}</h1>
        {actividad.descripcion && actividad.tipo !== 'formato' && actividad.tipo !== 'enlace' && (
          <p className="text-sm text-pretty text-ink-secondary">{actividad.descripcion}</p>
        )}
      </header>
    ) : null;

  const nav =
    vecinas && vecinas.index !== -1 ? (
      <ActivityNav
        labels={labels.navigation}
        index={vecinas.index}
        total={vecinas.total}
        prev={destinoDe(vecinas.prev)}
        next={destinoDe(vecinas.next)}
        finishHref={certificadoHref(rutas)}
      />
    ) : null;

  const cabecera = (enDrawer: boolean) => (
    <WizardHeader
      title={titulo}
      subtitle={programa.programa.nombre}
      labels={labels}
      summary={summary}
      ready
      links={quickLinks}
      titleId={enDrawer ? 'induccion-titulo-drawer' : 'induccion-titulo'}
    />
  );
  const lista = (enDrawer: boolean) => (
    <LayoutGroup id={enDrawer ? 'induccion-lista-drawer' : 'induccion-lista'}>
      <ProgramaSidebar
        programa={programa}
        content={content}
        abierta={abiertaId}
        tooltips={isDesktop && !enDrawer}
        indicatorLayoutId={enDrawer ? undefined : ROW_INDICATOR_ID}
        domIds={!enDrawer}
      />
    </LayoutGroup>
  );
  const dockMovil = continuar !== null && enCurso.size === 0 ? continuar : null;
  const progressText = formatTemplate(labels.progressTemplate, {
    completed: summary.completed,
    total: summary.total,
    percent: summary.percent,
  });

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={400}>
        <div data-programa data-completadas={summary.completed} data-total={summary.total} className="desk:h-full">
          {/* Móvil: barra fija con el progreso siempre visible y el acceso al panel lateral (drawer). */}
          <div className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur desk:hidden" data-mobile-progress>
            {/* 360 px: el título usa todo el ancho junto al botón (que queda solo con icono bajo 380 px) y el contador
                va al lado de la barra, no del título. */}
            <Container className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium text-ink">{titulo}</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <Progress
                    value={summary.percent}
                    aria-label={labels.progressAriaLabel}
                    aria-valuetext={progressText}
                    className={cn('min-w-0 flex-1', progressTrack, summary.isComplete ? progressDone : progressFill)}
                  />
                  <span className="shrink-0 font-mono text-xs text-ink tabular-nums">
                    {formatTemplate(labels.stepProgressTemplate, { completed: summary.completed, total: summary.total })}
                    <span className="text-ink-subtle">{` · ${formatTemplate(labels.percentTemplate, { percent: summary.percent })}`}</span>
                  </span>
                </div>
              </div>
              <Button variant="outline" size="sm" icon="list" aria-haspopup="dialog" onClick={() => setDrawerOpen(true)} data-open-sidebar>
                <span className="max-[379px]:sr-only">{texts.openSidebar}</span>
              </Button>
            </Container>
          </div>

          {/* Móvil: con la barra inferior fija, espacio para que no tape Anterior/Siguiente. */}
          <Container className={cn('flex flex-col desk:h-full desk:flex-row desk:pb-0', dockMovil ? 'pb-28' : 'pb-4')}>
            {/* Escritorio: panel lateral de 24rem; el blanco llega al borde izquierdo. */}
            <aside
              aria-labelledby="induccion-titulo"
              className="relative hidden min-w-0 desk:flex desk:h-full desk:w-[24rem] desk:shrink-0 desk:flex-col desk:border-r desk:border-line desk:bg-surface desk:before:absolute desk:before:inset-y-0 desk:before:right-full desk:before:w-[50vw] desk:before:bg-surface"
            >
              <div className="pr-4">{cabecera(false)}</div>
              <div data-sidebar-scroll className="-ml-3 min-h-0 flex-1 pr-3 pl-3 scroll-zone">
                {lista(false)}
              </div>
              {continuar && (
                <ActionDock className="desk:border-t desk:border-line desk:py-4 desk:pr-4">
                  <Button href={continuar.href} size="md" icon={continuar.icon} iconPosition="end" className="max-w-full min-w-0 justify-start" data-dock-desktop>
                    <span className="truncate">{continuar.label}</span>
                  </Button>
                </ActionDock>
              )}
            </aside>

            <div className="relative min-w-0 desk:flex desk:flex-1 desk:flex-col desk:overflow-y-auto desk:pl-10">
              <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-5 desk:py-8">
                {encabezado}
                {!hidratado && (
                  <p role="status" className="flex items-center gap-2 text-sm text-ink-secondary" data-hidratando>
                    <Icon name="loader" className="size-4 motion-safe:animate-spin" />
                    {texts.hydrating}
                  </p>
                )}
                <TrabajoEnCursoContext.Provider value={marcarEnCurso}>
                  <fieldset disabled={!hidratado} aria-busy={!hidratado} className="m-0 min-w-0 border-0 p-0" data-detalle>
                    {detalle}
                  </fieldset>
                </TrabajoEnCursoContext.Provider>
                {nav && <div className="mt-1">{nav}</div>}
              </div>
            </div>
          </Container>

          {/* Móvil: "Continuar" en la zona del pulgar (oculto con un formato o un archivo a medias). */}
          {dockMovil && (
            <ActionDock className="desk:hidden">
              {/* Sin contador (ya está en la barra de arriba): el nombre de la actividad se lee en hasta dos líneas. */}
              <Button
                id={DOCK_CTA_DOM_ID}
                href={dockMovil.href}
                size="md"
                icon={dockMovil.icon}
                iconPosition="end"
                className="h-auto min-h-11 min-w-0 flex-1 justify-between py-2"
              >
                <span className="line-clamp-2 text-left whitespace-normal">{dockMovil.label}</span>
              </Button>
            </ActionDock>
          )}

          <DetailSheet
            open={drawerOpen && !isDesktop}
            onClose={() => setDrawerOpen(false)}
            title={texts.sidebarTitle}
            closeLabel={labels.close}
            contentClassName="h-[85dvh]"
          >
            {cabecera(true)}
            {lista(true)}
          </DetailSheet>
          <p aria-live="polite" className="sr-only">
            {progressText}
          </p>
          <Toaster mobileBottomOffset={DOCK_TOAST_OFFSET} />
        </div>
      </TooltipProvider>
    </MotionConfig>
  );
}
