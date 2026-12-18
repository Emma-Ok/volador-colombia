import type { Actividad, ActividadModulo, FormatoAyudas } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Badge } from '@core/ui/atoms/Badge';
import { Button } from '@core/ui/atoms/Button';
import { IconButton } from '@core/ui/atoms/IconButton';
import { Icon } from '@core/ui/icons/Icon';
import { cardSurface, focusRing } from '@core/ui/tokens';
import { adminAsistenciaContent } from '@modules/admin/data/admin.asistencia.data';
import { formatTemplate } from '@modules/admin/lib/admin';
import type { EditorPrograma, TextsProgramaEditor } from '@modules/admin/services/useProgramaEditor';
import { ErrorEditor } from '@modules/admin/components/evaluacion/EvaluacionPiezas';

interface PiezaProps {
  readonly editor: EditorPrograma;
  readonly t: TextsProgramaEditor;
}

/** «Asignar a activos» (solo `sst`): inscribe a las personas vigentes en la inducción publicada. */
function BotonAsignar({ editor, t }: PiezaProps) {
  return (
    <Button variant="outline" icon="users" disabled={editor.ocupado} onClick={editor.acciones.asignar}>
      {t.asignar.boton}
    </Button>
  );
}

/** Acciones del rol `sst`: publicar, agregar y descartar (en borrador), crear el borrador o asignar a activos. */
function AccionesPrograma({ editor, t }: PiezaProps) {
  const { datos, enEdicion, ocupado, acciones } = editor;
  const { audiencia, publicada } = datos;
  return (
    <div className="flex flex-wrap gap-2">
      {enEdicion ? (
        <>
          <Button icon="send" disabled={ocupado} onClick={acciones.abrirPublicar}>
            {t.acciones.publicar}
          </Button>
          <Button variant="outline" icon="plus" disabled={ocupado} onClick={() => acciones.setModal({ tipo: 'agregar' })}>
            {t.acciones.agregar}
          </Button>
          <Button variant="outline" icon="undo" disabled={ocupado} onClick={() => acciones.setModal({ tipo: 'descartar' })}>
            {t.acciones.descartar}
          </Button>
        </>
      ) : (
        <Button icon="pencil" disabled={ocupado} onClick={acciones.crearBorrador}>
          {t.acciones.crearBorrador}
        </Button>
      )}
      {audiencia === 'induccion' && publicada && <BotonAsignar editor={editor} t={t} />}
    </div>
  );
}

/** Volver, nombre con la audiencia y las versiones, acciones del borrador, aviso y error (sin diálogo abierto). */
export function EncabezadoPrograma({ editor, t, volverHref }: PiezaProps & { readonly volverHref: string }) {
  const { datos, version, enEdicion, aviso, error, modal } = editor;
  const { audiencia, borrador, publicada, editable } = datos;
  const etiquetaVersion = (n: number) => formatTemplate(t.version, { n });
  return (
    <div className="flex flex-col gap-3">
      <a href={volverHref} className={cn('flex w-fit items-center gap-1 text-sm text-ink-secondary hover:text-ink', focusRing)}>
        <Icon name="arrow-left" className="size-4" />
        {t.volver}
      </a>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-semibold text-ink">{version?.nombre ?? t.audiencias[audiencia]}</h2>
        <Badge>{t.audiencias[audiencia]}</Badge>
        {publicada && (
          <Badge variant="success">
            {t.estados.publicado} · {etiquetaVersion(publicada.version)}
          </Badge>
        )}
        {borrador && (
          <Badge variant="warning">
            {t.estados.borrador} · {etiquetaVersion(borrador.version)}
          </Badge>
        )}
      </div>
      {editable && <p className="text-sm text-ink-secondary">{enEdicion ? t.enBorradorAviso : t.sinBorradorAviso}</p>}
      {editable && <AccionesPrograma editor={editor} t={t} />}
      <p aria-live="polite" className={cn('text-sm text-success', !aviso && 'sr-only')}>
        {aviso}
      </p>
      {modal === null && <ErrorEditor error={error} />}
    </div>
  );
}

type Seccion = NonNullable<EditorPrograma['version']>['secciones'][number];

/** Una sección del programa con sus actividades en orden. */
export function SeccionPrograma({ editor, t, s }: PiezaProps & { readonly s: Seccion }) {
  return (
    <section className={cn(cardSurface, 'flex flex-col')} aria-labelledby={`sec-${s.id}`}>
      <h3 id={`sec-${s.id}`} className="border-b border-line p-4 text-sm font-semibold text-ink sm:px-5">
        {s.nombre}
      </h3>
      {s.actividades.length === 0 ? (
        <p className="p-5 text-sm text-ink-subtle">{t.seccionVacia}</p>
      ) : (
        <ol className="divide-y divide-line-soft">
          {s.actividades.map((a, i) => (
            <ActividadFila key={a.id} editor={editor} t={t} a={a} i={i} total={s.actividades.length} />
          ))}
        </ol>
      )}
    </section>
  );
}

/** Formato digital de la actividad (tiene textos de ayuda editables), si lo es. */
function formatoDe(a: Actividad, formatos: readonly FormatoAyudas[]): FormatoAyudas | undefined {
  if (a.tipo !== 'formato' || !a.formatoId) return undefined;
  return formatos.find((f) => f.formatoId === a.formatoId);
}

interface ActividadFilaProps extends PiezaProps {
  readonly a: Actividad;
  readonly i: number;
  readonly total: number;
}

function ActividadFila({ editor, t, a, i, total }: ActividadFilaProps) {
  const { datos, version, enEdicion, ocupado, acciones } = editor;
  const formato = formatoDe(a, datos.formatos);
  const conAsistencia = version?.formulariosAsistencia[a.id] !== undefined;
  return (
    <li className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
      <ActividadInfo t={t} a={a} i={i} digital={formato !== undefined} conAsistencia={conAsistencia} />
      <div className="flex shrink-0 flex-wrap gap-1.5">
        {datos.editable && formato && (
          <IconButton
            icon="file-text"
            label={t.acciones.ayudas}
            disabled={ocupado}
            onClick={() => acciones.setModal({ tipo: 'ayudas', formato })}
          />
        )}
        {datos.editable && a.tipo === 'modulo' && <AccionesAsistencia editor={editor} modulo={a} />}
        {enEdicion && (
          <>
            <IconButton
              icon="arrow-up"
              label={t.acciones.subir}
              disabled={ocupado || i === 0}
              onClick={() => acciones.mover(a.id, 'subir')}
            />
            <IconButton
              icon="arrow-down"
              label={t.acciones.bajar}
              disabled={ocupado || i === total - 1}
              onClick={() => acciones.mover(a.id, 'bajar')}
            />
            <IconButton
              icon="pencil"
              label={t.acciones.editar}
              disabled={ocupado}
              onClick={() => acciones.setModal({ tipo: 'editar', actividad: a })}
            />
            <IconButton
              icon="x"
              tone="danger"
              label={t.acciones.quitar}
              disabled={ocupado}
              onClick={() => acciones.setModal({ tipo: 'quitar', actividad: a })}
            />
          </>
        )}
      </div>
    </li>
  );
}

/** Del módulo (solo rol sst): su listado de asistencia y, en el borrador, el formulario que se llena. */
function AccionesAsistencia({ editor, modulo }: { readonly editor: EditorPrograma; readonly modulo: ActividadModulo }) {
  const { enEdicion, ocupado, acciones } = editor;
  return (
    <>
      <IconButton
        icon="download"
        label={adminAsistenciaContent.descarga.accion}
        disabled={ocupado}
        onClick={() => acciones.setModal({ tipo: 'asistencias', actividad: modulo })}
      />
      {enEdicion && (
        <IconButton
          icon="clipboard"
          label={adminAsistenciaContent.formulario.accion}
          disabled={ocupado}
          onClick={() => acciones.setModal({ tipo: 'formulario', actividad: modulo })}
        />
      )}
    </>
  );
}

interface ActividadInfoProps {
  readonly t: TextsProgramaEditor;
  readonly a: Actividad;
  readonly i: number;
  readonly digital: boolean;
  /** El módulo lleva formulario de asistencia. */
  readonly conAsistencia: boolean;
}

/** Número, título, tipo, código, digital, obligatoria y vigencia (documentos). */
function ActividadInfo({ t, a, i, digital, conAsistencia }: ActividadInfoProps) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-ink-subtle">{i + 1}.</span>
        <span className="text-sm font-medium text-ink">{a.titulo}</span>
      </p>
      <p className="flex flex-wrap items-center gap-1.5">
        <Badge>{t.tipos[a.tipo]}</Badge>
        {a.codigo && <Badge className="font-mono">{a.codigo}</Badge>}
        {digital && <Badge>{t.digital}</Badge>}
        {conAsistencia && <Badge>{adminAsistenciaContent.formulario.conFormulario}</Badge>}
        <Badge variant={a.obligatoria ? 'default' : 'warning'}>{a.obligatoria ? t.obligatoria : t.opcional}</Badge>
        {a.tipo === 'documento' && a.config.vigenciaDias !== null && (
          <span className="font-mono text-xs text-ink-subtle">{a.config.vigenciaDias} d</span>
        )}
      </p>
    </div>
  );
}
