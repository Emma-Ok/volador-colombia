import type { ProgramaTrabajador } from '@volador/shared';
import type { Audiencia } from '@volador/shared/reglas';
import { MotionConfig } from 'motion/react';
import { useState } from 'react';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Cargando } from '@core/ui/atoms/Cargando';
import { DESKTOP_QUERY, useMediaQuery } from '@core/ui/hooks/useMediaQuery';
import { Container } from '@core/ui/layout/Container';
import { DetailSheet } from '@core/ui/molecules/DetailSheet';
import { Toaster } from '@core/ui/molecules/Toaster';
import { ProveedorTooltips } from '@core/ui/molecules/ProveedorTooltips';
import type { CapacitacionContent, DocumentosTexts, InduccionContent, QuickLink } from '@modules/sst/domain/types';
import { ActivityNav } from '@modules/sst/components/ActivityNav';
import { AvisosEnRecorrido } from '@modules/sst/components/avisos/AvisosEnRecorrido';
import { PlazoEnRecorrido } from '@modules/sst/components/plazo/PlazoEnRecorrido';
import { actividadHref, certificadoHref } from '@modules/sst/lib/capacitacion';
import { adyacentes, buscarActividad, resumenDe } from '@modules/sst/lib/programa';
import { atajosDe, continuarDe, seccionAbierta, type ProgramaVista } from '@modules/sst/lib/programaVista';
import { RECORRIDOS, RecorridoContext, useRecorrido } from '@modules/sst/lib/recorrido';
import { TrabajoEnCursoContext } from '@modules/sst/lib/trabajoEnCurso';
import { formatTemplate } from '@modules/sst/services/progress';
import { useAtajosActividad, useEnCurso, useHidratado, useProgramaEnVivo } from '@modules/sst/services/useProgramaEnVivo';
import { BarraProgresoMovil, DockMovil } from './shell/BarrasMovil';
import { EstadoConexion } from './shell/EstadoConexion';
import { DetalleVista, type DetalleProps } from './shell/DetalleVista';
import { DetalleInduccion } from './shell/DetalleInduccion';
import { EncabezadoActividad, EncabezadoCertificado } from './shell/EncabezadoVista';
import { CabeceraPrograma, ListaPrograma, PanelEscritorio, type PanelLateralProps } from './shell/PanelLateral';
import { conLimiteDeError } from '@core/ui/LimiteDeError';

export type { ProgramaVista } from '@modules/sst/lib/programaVista';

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

/** Separación de los toasts en móvil: por encima de la barra de acción fija. */
const DOCK_TOAST_OFFSET = 88;

/**
 * Isla raíz del recorrido `/sst` (una por página: `/sst/actividad/[id]` y `/sst/certificado`).
 * Escritorio (≥1024px): panel lateral (proyecto, progreso N/total y %, accesos rápidos, secciones con sus
 * actividades y "Continuar: …") + detalle de la actividad con Anterior/Siguiente. Móvil: barra fija con el
 * progreso y el botón que abre el panel lateral en un drawer; el detalle ocupa la pantalla y "Continuar" queda
 * en la barra inferior. El estado lo calcula el servidor: tras cada logro se vuelve a pedir el programa.
 */
function ProgramaShellIsla({ audiencia = 'trabajador', ...props }: ProgramaShellProps & { readonly audiencia?: Audiencia }) {
  return (
    <RecorridoContext.Provider value={RECORRIDOS[audiencia]}>
      <ProgramaShellContenido {...props} />
    </RecorridoContext.Provider>
  );
}

/** Actividad que muestra la página (`undefined` en el certificado). */
const actividadAbierta = (vista: ProgramaVista) => (vista.kind === 'actividad' ? vista.actividadId : undefined);

function ProgramaShellContenido(props: ProgramaShellProps) {
  const { programa: inicial, vista, content, quickLinks, loginHref } = props;
  const { rutas } = useRecorrido();
  const { programa, saving, refrescar, confirmar } = useProgramaEnVivo(inicial, loginHref, content.programa, actividadAbierta(vista));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const { hayEnCurso, marcarEnCurso } = useEnCurso();
  const texts = content.programa;
  const { labels } = content;

  const summary = resumenDe(programa.progreso);
  const titulo = programa.programa.proyecto ?? content.shortTitle;
  const continuar = continuarDe(programa, vista, texts, rutas);
  useAtajosActividad(isDesktop, atajosDe(programa, vista, rutas));
  const accionContinuar = continuar && (
    <Button href={continuar.href} icon={continuar.icon} iconPosition="end" className="max-w-full min-w-0" data-continue>
      <span className="truncate">{continuar.label}</span>
    </Button>
  );
  const panel: PanelLateralProps = {
    programa,
    content,
    titulo,
    summary,
    quickLinks,
    abierta: seccionAbierta(vista),
    isDesktop,
  };
  const dockMovil = hayEnCurso ? null : continuar;
  const progressText = formatTemplate(labels.progressTemplate, {
    completed: summary.completed,
    total: summary.total,
    percent: summary.percent,
  });

  return (
    <MotionConfig reducedMotion="user">
      <ProveedorTooltips espera={400}>
        <div data-programa data-completadas={summary.completed} data-total={summary.total} className="desk:h-full">
          <BarraProgresoMovil
            titulo={titulo}
            summary={summary}
            progressText={progressText}
            content={content}
            onAbrirPanel={() => setDrawerOpen(true)}
          />

          {/* Móvil: con la barra inferior fija, espacio para que no tape Anterior/Siguiente. */}
          <Container className={cn('flex flex-col desk:h-full desk:flex-row desk:pb-0', dockMovil ? 'pb-28' : 'pb-4')}>
            <PanelEscritorio {...panel} continuar={continuar} />
            <TrabajoEnCursoContext.Provider value={marcarEnCurso}>
              <ColumnaDetalle
                {...props}
                programa={programa}
                inicial={inicial}
                documentosTexts={props.documentosTexts}
                saving={saving}
                onLogro={() => void refrescar()}
                onConfirmar={(id) => void confirmar(id)}
                accion={accionContinuar}
              />
            </TrabajoEnCursoContext.Provider>
          </Container>

          {dockMovil && <DockMovil continuar={dockMovil} />}

          <DetailSheet
            open={drawerOpen && !isDesktop}
            onClose={() => setDrawerOpen(false)}
            title={texts.sidebarTitle}
            closeLabel={labels.close}
            contentClassName="h-[85dvh]"
          >
            <CabeceraPrograma {...panel} enDrawer />
            <ListaPrograma {...panel} enDrawer />
          </DetailSheet>
          <p aria-live="polite" className="sr-only">
            {progressText}
          </p>
          <Toaster mobileBottomOffset={DOCK_TOAST_OFFSET} />
        </div>
      </ProveedorTooltips>
    </MotionConfig>
  );
}

/**
 * Encabezado, detalle y Anterior/Siguiente. Hasta hidratar, el detalle va en un `<fieldset disabled>` (sin envíos
 * nativos) con "Cargando la actividad…".
 */
function ColumnaDetalle(props: DetalleProps) {
  const { vista, capacitacion } = props;
  const hidratado = useHidratado();
  return (
    <div className="relative min-w-0 desk:flex desk:flex-1 desk:flex-col desk:overflow-y-auto desk:pl-10">
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 py-5 desk:py-8">
        <PlazoEnRecorrido />
        <EstadoConexion onEntregado={props.onLogro} loginHref={props.loginHref} />
        <AvisosEnRecorrido />
        {vista.kind === 'induccion' ? (
          <DetalleInduccion
            datos={vista.datos}
            loginHref={props.loginHref}
            capacitacion={capacitacion}
            onLogro={props.onLogro}
            accion={props.accion}
          />
        ) : (
          <CuerpoDeActividad {...props} hidratado={hidratado} />
        )}
      </div>
    </div>
  );
}

/** Encabezado, detalle (bloqueado hasta hidratar) y Anterior/Siguiente de una actividad o del certificado. */
function CuerpoDeActividad(props: DetalleProps & { readonly hidratado: boolean }) {
  const { programa, vista, content, capacitacion, hidratado } = props;
  const texts = content.programa;
  return (
    <>
      <Encabezado programa={programa} vista={vista} texts={texts} tituloCertificado={capacitacion.certificado.title} />
      {!hidratado && (
        <div data-hidratando>
          <Cargando tamano="sm" conTexto etiqueta={texts.hydrating} className="text-sm" />
        </div>
      )}
      <fieldset disabled={!hidratado} aria-busy={!hidratado} className="m-0 min-w-0 border-0 p-0" data-detalle>
        <DetalleVista {...props} />
      </fieldset>
      <Navegacion programa={programa} vista={vista} content={content} />
    </>
  );
}

interface VistaProps {
  readonly programa: ProgramaTrabajador;
  readonly vista: ProgramaVista;
}

function Encabezado({
  programa,
  vista,
  texts,
  tituloCertificado,
}: VistaProps & { readonly texts: InduccionContent['programa']; readonly tituloCertificado: string }) {
  if (vista.kind === 'certificado') return <EncabezadoCertificado texts={texts} titulo={tituloCertificado} />;
  if (vista.kind === 'induccion') return null;
  const actividad = buscarActividad(programa, vista.actividadId);
  return actividad ? <EncabezadoActividad actividad={actividad} texts={texts} /> : null;
}

/** Anterior / Siguiente (y "Ver mi certificado" al final). */
function Navegacion({ programa, vista, content }: VistaProps & { readonly content: InduccionContent }) {
  const { rutas } = useRecorrido();
  if (vista.kind !== 'actividad' || !buscarActividad(programa, vista.actividadId)) return null;
  const vecinas = adyacentes(programa, vista.actividadId);
  if (vecinas.index === -1) return null;
  const destinoDe = (a: (typeof vecinas)['prev']) => (a ? { title: a.titulo, href: actividadHref(a.id, rutas) } : undefined);
  return (
    <div className="mt-1">
      <ActivityNav
        labels={content.labels.navigation}
        index={vecinas.index}
        total={vecinas.total}
        prev={destinoDe(vecinas.prev)}
        next={destinoDe(vecinas.next)}
        finishHref={certificadoHref(rutas)}
      />
    </div>
  );
}

export const ProgramaShell = conLimiteDeError(ProgramaShellIsla, 'ProgramaShell');
