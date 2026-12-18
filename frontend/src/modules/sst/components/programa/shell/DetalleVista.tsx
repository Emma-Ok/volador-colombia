import type { ReactNode } from 'react';
import type {
  Actividad,
  ActividadAsistencia,
  ActividadDocumento,
  ActividadEvaluacion,
  ActividadFormato,
  ActividadPeligros,
  EstadoActividad,
  ProgramaTrabajador,
} from '@volador/shared';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import type { CapacitacionContent, DocumentosTexts, InduccionContent } from '@modules/sst/domain/types';
import { CertificadoViewer } from '@modules/sst/components/capacitacion/CertificadoViewer';
import { CursoVideo } from '@modules/sst/components/capacitacion/CursoVideo';
import { EvaluacionWizard } from '@modules/sst/components/capacitacion/EvaluacionWizard';
import { PeligrosWizard } from '@modules/sst/components/capacitacion/PeligrosWizard';
import { EnlacePanel, EstadoCard, FormatoPanel } from '@modules/sst/components/programa/ActividadPaneles';
import { DocumentoPanel } from '@modules/sst/components/programa/DocumentoPanel';
import { FormatoDigital } from '@modules/sst/components/programa/FormatoDigital';
import { ModuloPanel } from '@modules/sst/components/programa/ModuloPanel';
import { actividadHref, verificarHref } from '@modules/sst/lib/capacitacion';
import { buscarActividad, dependenciaDe, estadoDe, fechaCorta, pendientesObligatorias } from '@modules/sst/lib/programa';
import type { ProgramaVista, VistaActividad } from '@modules/sst/lib/programaVista';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { formatTemplate } from '@modules/sst/services/progress';

export interface DetalleProps {
  readonly programa: ProgramaTrabajador;
  /** El programa al cargar la página (evaluación y peligros deciden con él). */
  readonly inicial: ProgramaTrabajador;
  readonly vista: ProgramaVista;
  readonly content: InduccionContent;
  readonly capacitacion: CapacitacionContent;
  readonly loginHref: string;
  readonly documentosTexts: DocumentosTexts | undefined;
  readonly saving: boolean;
  /** Tras un logro automático: se vuelve a pedir el programa. */
  readonly onLogro: () => void;
  /** Formato o enlace: "Marcar como firmado / leído". */
  readonly onConfirmar: (actividadId: string) => void;
  /** "Continuar: …" (siguiente actividad o certificado). */
  readonly accion: ReactNode;
}

/** Contexto de una actividad abierta: su estado ahora y al cargar la página. */
interface ActividadProps<A extends Actividad = Actividad> extends Omit<DetalleProps, 'vista'> {
  readonly vista: VistaActividad;
  readonly actividad: A;
  readonly estado: EstadoActividad;
  readonly alCargar: EstadoActividad;
  readonly dependencia: Actividad | undefined;
}

/** El detalle: el certificado o la actividad abierta (según su tipo). */
export function DetalleVista({ vista, ...props }: DetalleProps) {
  if (vista.kind === 'certificado') return <DetalleCertificado {...props} />;
  if (vista.kind === 'induccion') return null;
  const actividad = buscarActividad(props.programa, vista.actividadId);
  if (!actividad) return null;
  return <DetalleActividad {...props} vista={vista} actividad={actividad} />;
}

function DetalleCertificado({ programa, capacitacion, content, accion }: Omit<DetalleProps, 'vista'>) {
  const { api } = useRecorrido();
  const { codigo } = programa.progreso.certificado;
  const texts = content.programa;
  if (!codigo) {
    return (
      <EstadoCard
        icon="lock"
        tone="locked"
        title={texts.certificateLockedTitle}
        message={formatTemplate(texts.certificateLockedMessage, { pendientes: pendientesObligatorias(programa) })}
      >
        {accion}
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

function DetalleActividad(props: Omit<DetalleProps, 'vista'> & { readonly vista: VistaActividad; readonly actividad: Actividad }) {
  const { programa, inicial, actividad } = props;
  const estado = estadoDe(programa, actividad.id);
  // Evaluación y peligros deciden con el estado al abrir la página: si cambia aquí (aprobar, registrar o agotar
  // los intentos, que vuelve a bloquear la evaluación), el asistente conserva su pantalla de resultado
  // ("¡Aprobaste!", "¡Listo!", "Debes volver a ver el video") hasta que el trabajador navegue.
  const alCargar = estadoDe(inicial, actividad.id);
  const conAsistente = actividad.tipo === 'evaluacion' || actividad.tipo === 'peligros' || actividad.tipo === 'modulo';
  const decide = conAsistente ? alCargar : estado;
  const dependencia = dependenciaDe(programa, actividad);
  if (decide.bloqueada && decide.estado !== 'completada') {
    return <ActividadBloqueada dependencia={dependencia} content={props.content} />;
  }
  return <PanelDeTipo {...props} estado={estado} alCargar={alCargar} dependencia={dependencia} />;
}

/** "Ir a …" (la actividad de la que depende). */
function IrA({ dependencia, texto }: { readonly dependencia: Actividad; readonly texto: string }) {
  const { rutas } = useRecorrido();
  return (
    <Button href={actividadHref(dependencia.id, rutas)} icon="arrow-right" iconPosition="end" className="max-w-full min-w-0">
      <span className="truncate">{texto}</span>
    </Button>
  );
}

function ActividadBloqueada({ dependencia, content }: { readonly dependencia: Actividad | undefined; readonly content: InduccionContent }) {
  const texts = content.programa;
  return (
    <EstadoCard
      icon="lock"
      tone="locked"
      title={texts.lockedTitle}
      message={dependencia ? `${formatTemplate(texts.lockedHint, { titulo: dependencia.titulo })}.` : undefined}
    >
      {dependencia && <IrA dependencia={dependencia} texto={formatTemplate(texts.goTo, { titulo: dependencia.titulo })} />}
    </EstadoCard>
  );
}

const completadaEl = (estado: EstadoActividad) => (estado.estado === 'completada' ? estado.completadaAt : null);

/** El panel según el tipo de actividad. */
function PanelDeTipo(props: ActividadProps) {
  const { actividad, vista, estado, alCargar, content, capacitacion, loginHref, onLogro, onConfirmar, accion } = props;
  const { rutas } = useRecorrido();
  switch (actividad.tipo) {
    case 'formato':
      return <PanelFormato {...props} actividad={actividad} />;
    case 'documento':
      return <PanelDocumento {...props} actividad={actividad} />;
    case 'enlace':
      return (
        <EnlacePanel
          actividad={actividad}
          content={content}
          completadaAt={completadaEl(estado)}
          busy={props.saving}
          onConfirm={() => onConfirmar(actividad.id)}
        />
      );
    case 'video':
      return vista.curso ? (
        <CursoVideo curso={vista.curso} texts={capacitacion.player} loginHref={loginHref} onCompletado={onLogro} accion={accion} />
      ) : null;
    case 'evaluacion':
      return <PanelEvaluacion {...props} actividad={actividad} />;
    case 'peligros':
      return <PanelPeligros {...props} actividad={actividad} />;
    case 'modulo':
      return (
        <ModuloPanel
          modulo={actividad}
          pasos={estado.pasos ?? []}
          pasosAlCargar={alCargar.pasos ?? []}
          curso={vista.curso}
          catalogo={vista.catalogo}
          texts={content.programa.modulo}
          capacitacion={capacitacion}
          loginHref={loginHref}
          moduloHref={actividadHref(actividad.id, rutas)}
          onLogro={onLogro}
          continuar={accion}
        />
      );
    case 'asistencia':
      return <PanelAsistencia {...props} actividad={actividad} />;
  }
}

/** Documento del contratista (solo con los textos del recorrido de contratistas). */
function PanelDocumento({ actividad, vista, documentosTexts, loginHref, onLogro, accion }: ActividadProps<ActividadDocumento>) {
  if (!documentosTexts) return null;
  return (
    <DocumentoPanel
      actividad={actividad}
      documentos={vista.documentos}
      texts={documentosTexts}
      loginHref={loginHref}
      onCambio={onLogro}
      accion={accion}
    />
  );
}

/** Formato digital (con su esquema) o de descarga ("Marcar como firmado"). */
function PanelFormato({
  actividad,
  vista,
  estado,
  content,
  capacitacion,
  loginHref,
  saving,
  onLogro,
  onConfirmar,
  accion,
}: ActividadProps<ActividadFormato>) {
  if (actividad.formatoId !== null && vista.formato) {
    return (
      <FormatoDigital
        actividad={actividad}
        formato={vista.formato}
        texts={capacitacion.formato}
        loginHref={loginHref}
        onEnviado={onLogro}
        accion={accion}
      />
    );
  }
  return (
    <FormatoPanel
      actividad={actividad}
      content={content}
      completadaAt={completadaEl(estado)}
      busy={saving}
      onConfirm={() => onConfirmar(actividad.id)}
    />
  );
}

function PanelEvaluacion({
  actividad,
  programa,
  alCargar,
  content,
  capacitacion,
  loginHref,
  onLogro,
  accion,
}: ActividadProps<ActividadEvaluacion>) {
  const { rutas } = useRecorrido();
  const texts = content.programa;
  const completadaAlCargar = completadaEl(alCargar);
  if (completadaAlCargar) {
    return (
      <EstadoCard
        icon="circle-check"
        tone="success"
        title={texts.evaluacionDoneTitle}
        message={`${formatTemplate(texts.completedOn, { fecha: fechaCorta(completadaAlCargar) })}. ${texts.evaluacionDoneMessage}`}
      >
        {accion}
      </EstadoCard>
    );
  }
  const video = programa.programa.secciones
    .flatMap((s) => s.actividades)
    .find((a) => a.tipo === 'video' && a.cursoId === actividad.cursoId);
  return (
    <EvaluacionWizard
      cursoId={actividad.cursoId}
      texts={capacitacion.evaluacion}
      hrefs={{ login: loginHref, video: actividadHref((video ?? actividad).id, rutas) }}
      onResultado={onLogro}
      accion={accion}
    />
  );
}

function PanelPeligros({
  actividad,
  vista,
  alCargar,
  content,
  capacitacion,
  loginHref,
  onLogro,
  accion,
}: ActividadProps<ActividadPeligros>) {
  const texts = content.programa;
  if (completadaEl(alCargar)) {
    return (
      <EstadoCard icon="circle-check" tone="success" title={texts.peligrosDoneTitle} message={texts.peligrosDoneMessage}>
        {accion}
      </EstadoCard>
    );
  }
  return (
    <PeligrosWizard
      cursoId={actividad.cursoId}
      catalogo={vista.catalogo ?? []}
      texts={capacitacion.peligros}
      loginHref={loginHref}
      onRegistrado={onLogro}
      accion={accion}
    />
  );
}

/** La asistencia sigue a su actividad de origen: registrada (con fecha) o pendiente con "Ir a …". */
function PanelAsistencia({ actividad, estado, dependencia, content, accion }: ActividadProps<ActividadAsistencia>) {
  const texts = content.programa;
  const origen = dependencia?.titulo ?? '';
  const completadaAt = completadaEl(estado);
  if (completadaAt) {
    return (
      <EstadoCard
        icon="circle-check"
        tone="success"
        title={actividad.titulo}
        message={formatTemplate(texts.asistenciaDone, { fecha: fechaCorta(completadaAt), titulo: origen })}
      >
        {accion}
      </EstadoCard>
    );
  }
  return (
    <EstadoCard icon="clock" tone="neutral" title={actividad.titulo} message={formatTemplate(texts.asistenciaPending, { titulo: origen })}>
      {dependencia && <IrA dependencia={dependencia} texto={formatTemplate(texts.goTo, { titulo: origen })} />}
    </EstadoCard>
  );
}
