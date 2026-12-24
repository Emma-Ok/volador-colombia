import { useId, useState, type ReactNode, type SubmitEvent } from 'react';
import type { ActividadModulo, FormularioAsistencia } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Modal, ModalAcciones } from '@core/ui/molecules/Modal';
import { fieldControl, fieldError, fieldHint, fieldLabel } from '@core/ui/tokens';
import { ErrorEditor } from '@modules/admin/components/evaluacion/EvaluacionPiezas';
import { adminAsistenciaContent, FORMULARIO_EJEMPLO } from '@modules/admin/data/admin.asistencia.data';
import { leerFormularioEscrito } from '@modules/admin/lib/asistencia';
import { useDescargaAsistencia } from '@modules/admin/services/useDescargaAsistencia';
import type { EditorPrograma } from '@modules/admin/services/useProgramaEditor';

const escribir = (formulario: unknown) => JSON.stringify(formulario, null, 2);

/** Formulario de asistencia del módulo del borrador, como JSON (lo valida el servidor al guardar). */
export function DialogoFormulario({ editor }: { readonly editor: EditorPrograma }) {
  const { modal, datos, ocupado, error, acciones } = editor;
  const t = adminAsistenciaContent.formulario;
  const modulo = modal?.tipo === 'formulario' ? modal.actividad : null;
  return (
    <Modal
      abierto={modulo !== null}
      onCerrar={acciones.cerrar}
      titulo={t.title}
      descripcion={modulo ? `${modulo.titulo}. ${t.intro}` : undefined}
      cerrarConFondo={false}
      ocupado={ocupado}
      className="sm:max-w-2xl"
    >
      {modulo && (
        <FormularioJson
          key={modulo.id}
          inicial={datos.borrador?.formulariosAsistencia[modulo.id] ?? null}
          ocupado={ocupado}
          error={<ErrorEditor error={error} />}
          onCancelar={acciones.cerrar}
          onGuardar={(formulario) => acciones.guardarFormulario(modulo.id, formulario)}
        />
      )}
    </Modal>
  );
}

interface FormularioJsonProps {
  readonly inicial: FormularioAsistencia | null;
  readonly ocupado: boolean;
  readonly error: ReactNode;
  readonly onCancelar: () => void;
  /** `null`: quitar el formulario del módulo. */
  readonly onGuardar: (formulario: unknown) => void;
}

function FormularioJson({ inicial, ocupado, error, onCancelar, onGuardar }: FormularioJsonProps) {
  const id = useId();
  const t = adminAsistenciaContent.formulario;
  const [texto, setTexto] = useState(inicial ? escribir(inicial) : '');
  const [problema, setProblema] = useState<'vacio' | 'jsonInvalido' | null>(null);

  const enviar = (e: SubmitEvent<HTMLFormElement>) => {
    e.preventDefault();
    const leido = leerFormularioEscrito(texto);
    if (!leido.ok) return setProblema(leido.motivo);
    onGuardar(leido.formulario);
  };
  const cambiar = (nuevo: string) => {
    setTexto(nuevo);
    setProblema(null);
  };

  return (
    <form onSubmit={enviar} noValidate className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor={id} className={fieldLabel}>
          {t.etiqueta}
        </label>
        <p id={`${id}-ayuda`} className={fieldHint}>
          {t.ayuda}
        </p>
        <textarea
          id={id}
          rows={18}
          spellCheck={false}
          value={texto}
          aria-invalid={problema ? true : undefined}
          aria-describedby={problema ? `${id}-ayuda ${id}-error` : `${id}-ayuda`}
          onChange={(e) => cambiar(e.target.value)}
          className={cn(fieldControl, 'h-auto py-2 font-mono')}
        />
        {problema && (
          <p id={`${id}-error`} role="alert" className={fieldError}>
            {t[problema]}
          </p>
        )}
        {!texto.trim() && (
          <Button variant="ghost" size="sm" icon="copy" className="self-start" onClick={() => cambiar(escribir(FORMULARIO_EJEMPLO))}>
            {t.ejemplo}
          </Button>
        )}
      </div>
      <div className="whitespace-pre-line">{error}</div>
      <ModalAcciones>
        {inicial && (
          <Button variant="outline" icon="x" onClick={() => onGuardar(null)} disabled={ocupado} className="sm:mr-auto">
            {t.quitar}
          </Button>
        )}
        <Button variant="outline" onClick={onCancelar} disabled={ocupado}>
          {t.cancelar}
        </Button>
        <Button type="submit" icon="check" disabled={ocupado}>
          {t.guardar}
        </Button>
      </ModalAcciones>
    </form>
  );
}

/** Listado de asistencia de un módulo en CSV, con su rango de fechas (los dos días incluidos). */
export function DialogoDescarga({ editor }: { readonly editor: EditorPrograma }) {
  const { modal, acciones } = editor;
  const t = adminAsistenciaContent.descarga;
  const modulo = modal?.tipo === 'asistencias' ? modal.actividad : null;
  return (
    <Modal
      abierto={modulo !== null}
      onCerrar={acciones.cerrar}
      titulo={t.accion}
      descripcion={modulo ? `${modulo.titulo}. ${t.intro}` : undefined}
      className="sm:max-w-md"
    >
      {modulo && <RangoDescarga modulo={modulo} onCerrar={acciones.cerrar} />}
    </Modal>
  );
}

function RangoDescarga({ modulo, onCerrar }: { readonly modulo: ActividadModulo; readonly onCerrar: () => void }) {
  const id = useId();
  const t = adminAsistenciaContent.descarga;
  const { rango, cambiar, error, descargando, descargar } = useDescargaAsistencia(modulo.cursoId, t);
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void descargar();
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {(['desde', 'hasta'] as const).map((extremo) => (
          <div key={extremo} className="flex flex-col gap-1.5">
            <label htmlFor={`${id}-${extremo}`} className={fieldLabel}>
              {t[extremo]}
            </label>
            <input
              id={`${id}-${extremo}`}
              type="date"
              required
              value={rango[extremo]}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : undefined}
              onChange={(e) => cambiar({ [extremo]: e.target.value })}
              className={cn(fieldControl, 'h-11')}
            />
          </div>
        ))}
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className={fieldError}>
          {error}
        </p>
      )}
      <ModalAcciones>
        <Button variant="outline" onClick={onCerrar}>
          {t.cerrar}
        </Button>
        <Button type="submit" icon="download" disabled={descargando}>
          {descargando ? t.descargando : t.descargar}
        </Button>
      </ModalAcciones>
    </form>
  );
}
