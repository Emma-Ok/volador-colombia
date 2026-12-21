import type { Actividad, InduccionResumen, ProgramaTrabajador, Seccion } from '@volador/shared';
import { RUTA_INDUCCION } from '@volador/shared/reglas';
import { motion, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import type { StatusDotState } from '@core/ui/atoms/StatusDot';
import { Icon, type IconName } from '@core/ui/icons/Icon';
import { CollapseContent } from '@core/ui/motion/CollapseContent';
import { MOTION } from '@core/ui/motion/MotionList';
import { TaskRow } from '@core/ui/molecules/TaskRow';
import { Collapsible, CollapsibleTrigger } from '@core/ui/primitives/collapsible';
import { focusRing } from '@core/ui/tokens';
import type { InduccionContent, ProgramaTexts, TipoActividadUi } from '@modules/sst/domain/types';
import { induccionGeneralTexts } from '@modules/sst/data/induccionGeneral.data';
import { actividadHref, certificadoHref } from '@modules/sst/lib/capacitacion';
import { estadoAriaInduccion, posicionInduccion, puntoInduccion, textoEstadoInduccion } from '@modules/sst/lib/induccionGeneral';
import { useRecorrido } from '@modules/sst/lib/recorrido';
import { dependenciaDe, estadoDe, resumenPasos } from '@modules/sst/lib/programa';
import { activityDomId, formatTemplate } from '@modules/sst/services/progress';

export const tipoIcon: Readonly<Record<TipoActividadUi, IconName>> = {
  formato: 'file-text',
  enlace: 'link',
  video: 'film',
  evaluacion: 'clipboard',
  peligros: 'hazard',
  asistencia: 'circle-check',
  modulo: 'layers',
  documento: 'upload',
};

export interface ProgramaSidebarProps {
  readonly programa: ProgramaTrabajador;
  readonly content: InduccionContent;
  /** Actividad abierta (`'certificado'` en la entrada final). */
  readonly abierta: string;
  /** Tooltip con el título completo (escritorio, donde se trunca). */
  readonly tooltips: boolean;
  /** `layoutId` del fondo compartido de la fila abierta. */
  readonly indicatorLayoutId?: string | undefined;
  /** `false` en la copia del drawer (móvil): sin ids repetidos en la página. */
  readonly domIds?: boolean | undefined;
}

/** Estado visual de una fila a partir del estado que calcula el servidor. */
function estadoFila(programa: ProgramaTrabajador, actividad: Actividad): StatusDotState {
  const e = estadoDe(programa, actividad.id);
  if (e.estado === 'completada') return 'done';
  if (e.bloqueada) return 'locked';
  if (actividad.id === programa.progreso.siguienteActividadId) return 'next';
  return e.estado === 'en_progreso' ? 'progress' : 'pending';
}

/**
 * Panel lateral del recorrido: una sección plegable por cada sección del programa (contador N/M en mono) con sus
 * actividades como filas-enlace (completada ✓, en progreso, siguiente con pulso, bloqueada con candado y el motivo)
 * y, al final, la entrada "Certificado". Todo sale de `GET /api/sst/programa`.
 */
export function ProgramaSidebar({ programa, content, abierta, tooltips, indicatorLayoutId, domIds = true }: ProgramaSidebarProps) {
  const { rutas } = useRecorrido();
  const texts = content.programa;
  const { certificado } = programa.progreso;
  const { secciones } = programa.programa;
  const corte = posicionInduccion(secciones);
  const grupo = (seccion: Seccion) => (
    <SeccionGrupo
      key={seccion.id}
      seccion={seccion}
      programa={programa}
      content={content}
      abierta={abierta}
      tooltips={tooltips}
      indicatorLayoutId={indicatorLayoutId}
      domIds={domIds}
    />
  );
  return (
    <nav aria-label={texts.sectionsLabel} className="flex flex-col gap-3 pb-4 desk:gap-4 desk:pt-1">
      {secciones.slice(0, corte).map(grupo)}
      {programa.induccion && (
        <SeccionInduccion
          resumen={programa.induccion}
          abierta={abierta}
          tooltips={tooltips}
          indicatorLayoutId={indicatorLayoutId}
          domIds={domIds}
        />
      )}
      {secciones.slice(corte).map(grupo)}
      <ul className="rounded-xl border border-line bg-surface p-1 desk:-mx-3 desk:border-0 desk:bg-transparent desk:p-0">
        <li>
          <TaskRow
            id={domIds ? 'actividad-certificado' : undefined}
            title={texts.certificateEntry}
            href={certificadoHref(rutas)}
            hint={certificado.disponible ? undefined : texts.certificateLocked}
            meta={
              <>
                <Icon name="badge-check" className="size-3" />
                <span>{certificado.codigo ?? texts.certificateLocked}</span>
              </>
            }
            state={certificado.disponible ? 'done' : 'locked'}
            stateText={certificado.disponible ? texts.status.completada : texts.status.bloqueada}
            selected={abierta === 'certificado'}
            tooltip={tooltips}
            indicatorLayoutId={indicatorLayoutId}
          />
        </li>
      </ul>
    </nav>
  );
}

interface SeccionGrupoProps extends Omit<ProgramaSidebarProps, 'programa'> {
  readonly programa: ProgramaTrabajador;
  readonly seccion: Seccion;
}

function SeccionGrupo({ seccion, programa, content, abierta, tooltips, indicatorLayoutId, domIds }: SeccionGrupoProps) {
  const completadas = seccion.actividades.filter((a) => estadoDe(programa, a.id).estado === 'completada').length;
  const total = seccion.actividades.length;
  return (
    <GrupoPlegable
      id={seccion.id}
      orden={seccion.orden}
      nombre={seccion.nombre}
      descripcion={seccion.descripcion}
      contador={formatTemplate(content.labels.stepProgressTemplate, { completed: completadas, total })}
      completa={completadas === total}
      contieneAbierta={seccion.actividades.some((a) => a.id === abierta)}
      domIds={domIds}
    >
      {seccion.actividades.map((actividad) => (
        <li key={actividad.id} className="py-0.5 desk:py-0">
          <FilaActividad
            actividad={actividad}
            programa={programa}
            content={content}
            abierta={abierta}
            tooltips={tooltips}
            indicatorLayoutId={indicatorLayoutId}
            domIds={domIds}
          />
        </li>
      ))}
    </GrupoPlegable>
  );
}

interface GrupoPlegableProps {
  readonly id: string;
  readonly orden: number | string;
  readonly nombre: string;
  readonly descripcion?: string | null | undefined;
  readonly contador: string;
  readonly completa: boolean;
  readonly contieneAbierta: boolean;
  readonly domIds: boolean | undefined;
  readonly children: ReactNode;
}

/** Sección plegable del panel: encabezado con su contador y la lista de filas (las completas se pliegan). */
function GrupoPlegable({ id, orden, nombre, descripcion, contador, completa, contieneAbierta, domIds, children }: GrupoPlegableProps) {
  const reduced = useReducedMotion();
  // Abiertas: la de la actividad en pantalla y las que tienen pendientes. Las completas se pliegan.
  const [open, setOpen] = useState(contieneAbierta || !completa);
  const headingId = `seccion-${id}${domIds ? '' : '-drawer'}`;

  return (
    <Collapsible open={open} onOpenChange={setOpen} asChild>
      <section aria-labelledby={headingId} data-seccion={orden}>
        <h2 id={headingId}>
          <CollapsibleTrigger asChild>
            <button
              type="button"
              className={cn(
                'flex min-h-11 w-full cursor-pointer items-center gap-2 rounded-lg py-1 text-left desk:min-h-8',
                'text-base font-semibold tracking-tight text-ink',
                'desk:text-xs desk:font-medium desk:tracking-wide desk:uppercase',
                contieneAbierta ? 'desk:text-ink' : 'desk:text-ink-subtle desk:hover:text-ink',
                focusRing,
              )}
            >
              <span className="min-w-0 flex-1 desk:truncate">{nombre}</span>
              <span
                data-section-counter
                className={cn(
                  'shrink-0 font-mono text-xs font-normal tabular-nums normal-case',
                  completa ? 'text-success' : 'text-ink-subtle',
                )}
              >
                {contador}
              </span>
              <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ rotate: open ? 180 : 0 }}
                transition={{ duration: reduced ? 0 : MOTION.duration, ease: MOTION.ease }}
                className="flex shrink-0 text-ink-subtle"
              >
                <Icon name="chevron-down" />
              </motion.span>
            </button>
          </CollapsibleTrigger>
        </h2>

        <CollapseContent open={open} animate className="desk:-mx-3">
          {descripcion && <p className="mt-0.5 text-sm text-ink-secondary desk:hidden">{descripcion}</p>}
          <ul className="mt-3 divide-y divide-line-soft rounded-xl border border-line bg-surface p-1 desk:mt-1 desk:divide-y-0 desk:border-0 desk:bg-transparent desk:p-0">
            {children}
          </ul>
        </CollapseContent>
      </section>
    </Collapsible>
  );
}

/**
 * «Inducción general» (audiencia `induccion`): una sección aparte, después de los formatos (`posicionInduccion`), con un solo
 * ítem y su estado. No suma al N/total del programa. Solo existe si la audiencia está publicada para la empresa.
 */
function SeccionInduccion({
  resumen,
  abierta,
  tooltips,
  indicatorLayoutId,
  domIds,
}: Pick<ProgramaSidebarProps, 'abierta' | 'tooltips' | 'indicatorLayoutId' | 'domIds'> & { readonly resumen: InduccionResumen }) {
  const { audiencia } = useRecorrido();
  const hecha = resumen.paso === 'completada';
  return (
    <GrupoPlegable
      id="induccion-general"
      orden="induccion"
      nombre={induccionGeneralTexts.seccion}
      contador={hecha ? '1/1' : '0/1'}
      completa={hecha}
      contieneAbierta={abierta === 'induccion'}
      domIds={domIds}
    >
      <li className="py-0.5 desk:py-0">
        <TaskRow
          id={domIds ? 'actividad-induccion' : undefined}
          title={induccionGeneralTexts.item}
          href={RUTA_INDUCCION[audiencia === 'contratista' ? 'contratista' : 'trabajador']}
          hint={textoEstadoInduccion(resumen)}
          meta={
            <>
              <Icon name={hecha ? 'badge-check' : 'layers'} className="size-3" />
              <span>{induccionGeneralTexts.encabezado}</span>
            </>
          }
          state={puntoInduccion(resumen)}
          stateText={estadoAriaInduccion(resumen)}
          selected={abierta === 'induccion'}
          tooltip={tooltips}
          indicatorLayoutId={indicatorLayoutId}
        />
      </li>
    </GrupoPlegable>
  );
}

/** Línea secundaria: de qué depende (bloqueada), mini-progreso del módulo ("Video ✓ · Evaluación pendiente") u "Opcional". */
function hintDe(programa: ProgramaTrabajador, actividad: Actividad, texts: ProgramaTexts): string | undefined {
  const e = estadoDe(programa, actividad.id);
  const dependencia = e.bloqueada ? dependenciaDe(programa, actividad) : undefined;
  if (dependencia) return formatTemplate(texts.lockedHint, { titulo: dependencia.titulo });
  if (e.pasos) return resumenPasos(e.pasos, texts.modulo);
  return actividad.obligatoria ? undefined : texts.optional;
}

function FilaActividad({
  actividad,
  programa,
  content,
  abierta,
  tooltips,
  indicatorLayoutId,
  domIds,
}: Omit<SeccionGrupoProps, 'seccion'> & { readonly actividad: Actividad }) {
  const { rutas } = useRecorrido();
  const texts = content.programa;
  const e = estadoDe(programa, actividad.id);
  const state = estadoFila(programa, actividad);
  const stateText = e.bloqueada && e.estado !== 'completada' ? texts.status.bloqueada : texts.status[e.estado];
  return (
    <TaskRow
      id={domIds ? activityDomId(actividad.id) : undefined}
      title={actividad.titulo}
      href={actividadHref(actividad.id, rutas)}
      disabled={state === 'locked'}
      hint={hintDe(programa, actividad, texts)}
      meta={
        <>
          <Icon name={tipoIcon[actividad.tipo]} className="size-3" />
          <span>{texts.kinds[actividad.tipo]}</span>
          {actividad.codigo && <span className="font-mono">{actividad.codigo}</span>}
        </>
      }
      state={state}
      stateText={stateText}
      selected={actividad.id === abierta}
      tooltip={tooltips}
      indicatorLayoutId={indicatorLayoutId}
    />
  );
}
