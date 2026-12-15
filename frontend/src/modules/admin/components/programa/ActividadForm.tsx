import { omitir } from '@volador/shared/utilidades';
import { useId, type ReactNode } from 'react';
import type { Actividad, ActividadCambios, ProgramaContenido } from '@volador/shared';
import { REGLAS_REQUISITO, VACUNAS, VACUNAS_CONTRATISTA, VIGENCIA_INICIAL_DIAS, type VacunaContratista } from '@volador/shared/reglas';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Icon } from '@core/ui/icons/Icon';
import { DialogFooter } from '@core/ui/primitives/dialog';
import { fieldControl, fieldHint, fieldLabel, focusRing } from '@core/ui/tokens';
import type { AdminProgramasTexts } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import {
  dosisValida,
  useActividadForm,
  type CamposActividad,
  type DocumentoForm,
  type Modulo,
} from '@modules/admin/services/useActividadForm';

type TextsEditar = AdminProgramasTexts['editarDialog'];

const casilla = 'size-4 shrink-0 rounded border-line-control accent-brand';

export interface ActividadFormProps {
  readonly actividad: Actividad;
  readonly datos: ProgramaContenido;
  readonly videosHref: string;
  readonly evaluacionHrefs: Readonly<Record<string, string>>;
  readonly texts: AdminProgramasTexts;
  readonly ocupado: boolean;
  readonly error: ReactNode;
  readonly onCancelar: () => void;
  readonly onGuardar: (cambios: ActividadCambios) => void;
}

/** Edición de una actividad del borrador: título, descripción, obligatoria y lo propio del módulo o del documento. */
export function ActividadForm({
  actividad: a,
  datos,
  videosHref,
  evaluacionHrefs,
  texts: t,
  ocupado,
  error,
  onCancelar,
  onGuardar,
}: ActividadFormProps) {
  const id = useId();
  const e = t.editarDialog;
  const { campos, modulo, setModulo, documento, setDocumento, esVacunas, sinVacunas, enviar } = useActividadForm(a, onGuardar);

  return (
    <form onSubmit={enviar} className="flex flex-col gap-4">
      <CamposComunes id={id} e={e} campos={campos} />

      {modulo && (
        <CamposModulo
          id={id}
          e={e}
          modulo={modulo}
          datos={datos}
          videosHref={videosHref}
          evaluacionHref={evaluacionHrefs[modulo.cursoId]}
          onModulo={setModulo}
        />
      )}

      {documento && (
        <CamposDocumento
          id={id}
          e={e}
          documento={documento}
          esVacunas={esVacunas}
          pistaVigencia={pistaVigencia(a, e)}
          onDocumento={setDocumento}
        />
      )}

      {error}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancelar} disabled={ocupado}>
          {e.cancelar}
        </Button>
        <Button type="submit" icon="check" disabled={ocupado || sinVacunas}>
          {e.guardar}
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Título, descripción y si es obligatoria (comunes a todos los tipos). */
function CamposComunes({ id, e, campos }: { readonly id: string; readonly e: TextsEditar; readonly campos: CamposActividad }) {
  return (
    <>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-t`} className={fieldLabel}>
          {e.titulo}
        </label>
        <input
          id={`${id}-t`}
          required
          maxLength={200}
          value={campos.titulo}
          onChange={(x) => campos.setTitulo(x.target.value)}
          className={fieldControl}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-d`} className={fieldLabel}>
          {e.descripcion}
        </label>
        <textarea
          id={`${id}-d`}
          rows={2}
          maxLength={600}
          value={campos.descripcion}
          onChange={(x) => campos.setDescripcion(x.target.value)}
          className={cn(fieldControl, 'h-auto py-2')}
        />
      </div>
      <Casilla
        id={`${id}-o`}
        label={e.obligatoria}
        hint={e.obligatoriaHint}
        checked={campos.obligatoria}
        onChange={campos.setObligatoria}
      />
    </>
  );
}

type Curso = ProgramaContenido['cursos'][number];

/** "Video: … · Evaluación: …" del curso elegido. */
function infoCurso(curso: Curso, e: TextsEditar): string {
  const video = curso.videoListo ? (curso.videoTitulo ?? e.videoPropio) : e.sinVideo;
  const evaluacion =
    curso.evaluacionVersion === null ? e.sinEvaluacion : formatTemplate(e.evaluacionVersion, { n: curso.evaluacionVersion });
  return formatTemplate(e.cursoInfo, { video, evaluacion });
}

interface CamposModuloProps {
  readonly id: string;
  readonly e: TextsEditar;
  readonly modulo: Modulo;
  readonly datos: ProgramaContenido;
  readonly videosHref: string;
  readonly evaluacionHref: string | undefined;
  readonly onModulo: (modulo: Modulo) => void;
}

/** Curso del módulo (con su video y evaluación) y si lleva evaluación e identificación de peligros. */
function CamposModulo({ id, e, modulo, datos, videosHref, evaluacionHref, onModulo }: CamposModuloProps) {
  const curso = datos.cursos.find((c) => c.id === modulo.cursoId);
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-c`} className={fieldLabel}>
          {e.curso}
        </label>
        <select
          id={`${id}-c`}
          value={modulo.cursoId}
          onChange={(x) => onModulo({ ...modulo, cursoId: x.target.value })}
          className={fieldControl}
        >
          {datos.cursos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.titulo}
            </option>
          ))}
        </select>
        <p className={fieldHint}>{e.cursoHint}</p>
        {curso && <p className="text-xs text-ink-secondary">{infoCurso(curso, e)}</p>}
        {curso?.videoRespaldo && (
          <p className="flex items-start gap-1.5 text-xs font-medium text-warning" data-video-respaldo>
            <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
            {e.videoRespaldo}
          </p>
        )}
        <p className="flex flex-wrap gap-3 text-xs">
          <a href={videosHref} className={cn('text-ink-secondary underline underline-offset-4 hover:text-ink', focusRing)}>
            {e.irVideos}
          </a>
          {evaluacionHref && (
            <a href={evaluacionHref} className={cn('text-ink-secondary underline underline-offset-4 hover:text-ink', focusRing)}>
              {e.irEvaluacion}
            </a>
          )}
        </p>
      </div>
      <Casilla
        id={`${id}-me`}
        label={e.conEvaluacion}
        checked={modulo.evaluacion}
        onChange={(v) => onModulo({ ...modulo, evaluacion: v })}
      />
      <Casilla id={`${id}-mp`} label={e.conPeligros} checked={modulo.peligros} onChange={(v) => onModulo({ ...modulo, peligros: v })} />
    </fieldset>
  );
}

interface DocumentoProps {
  readonly id: string;
  readonly e: TextsEditar;
  readonly documento: DocumentoForm;
  readonly onDocumento: (documento: DocumentoForm) => void;
}

/** Requisito del documento: dosis por vacuna o vigencia, y si admite "No poseo". */
function CamposDocumento({
  id,
  e,
  documento,
  esVacunas,
  pistaVigencia,
  onDocumento,
}: DocumentoProps & { readonly esVacunas: boolean; readonly pistaVigencia: string }) {
  return (
    <fieldset className="flex flex-col gap-3 rounded-lg border border-line p-3">
      {esVacunas ? (
        <DosisVacunas id={id} e={e} documento={documento} onDocumento={onDocumento} />
      ) : (
        <VigenciaCampo id={id} e={e} documento={documento} pista={pistaVigencia} onDocumento={onDocumento} />
      )}
      <Casilla
        id={`${id}-np`}
        label={e.permiteNoPosee}
        hint={e.permiteNoPoseeHint}
        checked={documento.permiteNoPosee}
        onChange={(v) => onDocumento({ ...documento, permiteNoPosee: v })}
      />
    </fieldset>
  );
}

/** Vacunas exigidas y cuántas dosis de cada una. */
function DosisVacunas({ id, e, documento, onDocumento }: DocumentoProps) {
  const alternar = (v: VacunaContratista, on: boolean) => {
    const resto = omitir(documento.dosis, v);
    onDocumento({ ...documento, dosis: on ? { ...resto, [v]: VACUNAS_CONTRATISTA[v] } : resto });
  };
  return (
    <div className="flex flex-col gap-2">
      <p className={fieldLabel}>{e.vacunas}</p>
      <p className={fieldHint}>{e.vacunasHint}</p>
      {VACUNAS.map((v) => {
        const dosis = documento.dosis[v];
        return (
          <div key={v} className="flex items-center justify-between gap-3">
            <Casilla id={`${id}-v-${v}`} label={e.nombresVacuna[v]} checked={dosis !== undefined} onChange={(on) => alternar(v, on)} />
            {dosis !== undefined && (
              <input
                type="number"
                min={1}
                max={REGLAS_REQUISITO.maxDosis}
                value={dosis}
                aria-label={`${e.dosis} · ${e.nombresVacuna[v]}`}
                onChange={(x) => onDocumento({ ...documento, dosis: { ...documento.dosis, [v]: dosisValida(x.target.value) } })}
                className={cn(fieldControl, 'h-9 w-20 font-mono')}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Desde cuándo cuenta la vigencia, según el documento. */
function pistaVigencia(a: Actividad, e: DocumentoProps['e']): string {
  const requisito = a.tipo === 'documento' ? a.config.requisito : null;
  if (requisito === 'seguridad_social') return e.vigenciaSeguridadSocial;
  return requisito !== null && requisito in VIGENCIA_INICIAL_DIAS ? e.vigenciaDesdeDocumento : e.vigenciaHint;
}

/** Vigencia en días del documento. */
function VigenciaCampo({ id, e, documento, pista, onDocumento }: DocumentoProps & { readonly pista: string }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={`${id}-vd`} className={fieldLabel}>
        {e.vigencia}
      </label>
      <input
        id={`${id}-vd`}
        type="number"
        inputMode="numeric"
        min={1}
        max={REGLAS_REQUISITO.maxVigenciaDias}
        value={documento.vigencia}
        onChange={(x) => onDocumento({ ...documento, vigencia: x.target.value })}
        className={cn(fieldControl, 'w-32 font-mono')}
      />
      <p className={fieldHint}>{pista}</p>
    </div>
  );
}

function Casilla({
  id,
  label,
  hint,
  checked,
  onChange,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly onChange: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-2">
      <input id={id} type="checkbox" checked={checked} onChange={(x) => onChange(x.target.checked)} className={cn(casilla, 'mt-0.5')} />
      <div className="flex flex-col gap-0.5">
        <label htmlFor={id} className="text-sm text-ink">
          {label}
        </label>
        {hint && <p className={fieldHint}>{hint}</p>}
      </div>
    </div>
  );
}
