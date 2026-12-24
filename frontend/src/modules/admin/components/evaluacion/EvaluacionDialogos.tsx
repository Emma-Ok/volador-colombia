import type { ResumenCambios, VistaPreviaEvaluacion } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Confirmacion } from '@core/ui/molecules/Confirmacion';
import { Modal } from '@core/ui/molecules/Modal';
import type { AdminEvaluacionesTexts } from '@modules/admin/domain/types';
import { formatTemplate } from '@modules/admin/lib/admin';
import type { EditorEvaluacion, TextsEvaluacionEditor } from '@modules/admin/services/useEvaluacionEditor';
import { PreguntaForm } from '@modules/admin/components/PreguntaForm';
import { ErrorEditor } from '@modules/admin/components/evaluacion/EvaluacionPiezas';

interface DialogoProps {
  readonly editor: EditorEvaluacion;
  readonly t: TextsEvaluacionEditor;
}

/** Los diálogos del editor: pregunta, quitar, vista previa, publicar y descartar (uno abierto a la vez). */
export function DialogosEvaluacion({ editor, t }: DialogoProps) {
  return (
    <>
      <DialogoPregunta editor={editor} t={t} />
      <DialogoQuitar editor={editor} t={t} />
      <DialogoVista editor={editor} t={t} />
      <DialogoPublicar editor={editor} t={t} />
      <DialogoDescartar editor={editor} t={t} />
    </>
  );
}

function DialogoPregunta({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, datos, acciones } = editor;
  return (
    <Modal
      abierto={modal?.tipo === 'pregunta'}
      onCerrar={acciones.cerrar}
      titulo={modal?.tipo === 'pregunta' && modal.pregunta ? t.form.tituloEditar : t.form.tituloNueva}
      descripcion={datos.curso.titulo}
      descripcionOculta
      cerrarConFondo={false}
      ocupado={ocupado}
      className="sm:max-w-2xl"
    >
      {modal?.tipo === 'pregunta' && (
        <PreguntaForm
          key={modal.pregunta?.id ?? 'nueva'}
          inicial={modal.pregunta}
          texts={t}
          enviando={ocupado}
          error={error}
          onCancel={acciones.cerrar}
          onSubmit={acciones.guardarPregunta}
        />
      )}
    </Modal>
  );
}

function DialogoQuitar({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  return (
    <Confirmacion
      abierto={modal?.tipo === 'quitar'}
      onCerrar={acciones.cerrar}
      titulo={t.preguntas.quitarConfirm}
      mensaje={modal?.tipo === 'quitar' ? modal.pregunta.enunciado : ''}
      cancelar={t.form.cancelar}
      confirmar={t.preguntas.quitar}
      icono="x"
      peligro
      ocupado={ocupado}
      error={error}
      onConfirmar={() => modal?.tipo === 'quitar' && acciones.quitar(modal.pregunta.id)}
    />
  );
}

function introVista(datos: VistaPreviaEvaluacion | null, t: TextsEvaluacionEditor): string {
  if (!datos) return t.publicarDialog.cargando;
  return formatTemplate(t.vistaPreviaDialog.intro, {
    n: datos.preguntasPorIntento,
    orden: datos.ordenFijo ? t.vistaPreviaDialog.enOrden : t.vistaPreviaDialog.alAzar,
  });
}

/** Vista previa como la ve el trabajador (sin claves). */
function DialogoVista({ editor, t }: DialogoProps) {
  const { modal, error, acciones } = editor;
  const datos = modal?.tipo === 'vista' ? modal.datos : null;
  return (
    <Modal
      abierto={modal?.tipo === 'vista'}
      onCerrar={acciones.cerrar}
      titulo={t.vistaPreviaDialog.title}
      descripcion={introVista(datos, t)}
      className="sm:max-w-2xl"
      pie={
        <Button variant="outline" onClick={acciones.cerrar}>
          {t.vistaPreviaDialog.cerrar}
        </Button>
      }
    >
      {(datos || error) && (
        <div className="flex flex-col gap-4">
          <ErrorEditor error={error} />
          {datos && (
            <ol className="flex flex-col gap-4">
              {datos.preguntas.map((p, i) => (
                <PreguntaVista key={p.id} p={p} i={i} t={t} />
              ))}
            </ol>
          )}
        </div>
      )}
    </Modal>
  );
}

type PreguntaPrevia = VistaPreviaEvaluacion['preguntas'][number];

function PreguntaVista({ p, i, t }: { readonly p: PreguntaPrevia; readonly i: number; readonly t: TextsEvaluacionEditor }) {
  return (
    <li className="flex flex-col gap-2 rounded-lg border border-line p-4">
      <p className="text-sm font-medium text-pretty text-ink">
        <span className="mr-1 font-mono text-ink-subtle">{i + 1}.</span>
        {p.enunciado}
      </p>
      {p.ayuda && <p className="text-xs text-ink-secondary">{p.ayuda}</p>}
      {p.tipo === 'abierta' ? (
        <p className="rounded-lg border border-dashed border-line-control px-3 py-2 text-sm text-ink-subtle">
          {t.vistaPreviaDialog.abierta}
        </p>
      ) : (
        <>
          {p.grupos && <p className="text-xs text-ink-subtle">{p.grupos.map((g) => `${g.titulo} (${g.seleccionar})`).join(' · ')}</p>}
          <ul className="flex flex-col gap-1.5">
            {p.opciones.map((o) => (
              <li key={o.id} className="flex items-center gap-2 rounded-lg border border-line-control px-3 py-2 text-sm text-ink">
                <span
                  aria-hidden="true"
                  className={cn('size-4 shrink-0 border border-line-strong', p.tipo === 'unica' ? 'rounded-full' : 'rounded')}
                />
                {o.texto}
              </li>
            ))}
          </ul>
        </>
      )}
    </li>
  );
}

type TextosIntro = Pick<AdminEvaluacionesTexts['publicarDialog'], 'cargando' | 'introPrimera' | 'intro'>;

/** Introducción del diálogo de publicar (primera versión o reemplazo de la anterior). */
export function introPublicar(resumen: ResumenCambios | null, t: TextosIntro): string {
  if (!resumen) return t.cargando;
  if (resumen.reemplaza === null) return formatTemplate(t.introPrimera, { v: resumen.version });
  return formatTemplate(t.intro, { v: resumen.version, anterior: resumen.reemplaza });
}

/** Resumen de cambios frente a la versión publicada; con errores no se puede publicar. */
function DialogoPublicar({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  const resumen = modal?.tipo === 'publicar' ? modal.resumen : null;
  return (
    <Confirmacion
      abierto={modal?.tipo === 'publicar'}
      onCerrar={acciones.cerrar}
      titulo={t.publicarDialog.title}
      mensaje={introPublicar(resumen, t.publicarDialog)}
      cancelar={t.publicarDialog.cancelar}
      confirmar={t.publicarDialog.confirmar}
      icono="send"
      ocupado={ocupado}
      deshabilitado={!resumen || resumen.errores.length > 0}
      error={error}
      className="sm:max-w-lg"
      onConfirmar={acciones.publicar}
    >
      {resumen && <ResumenPublicacion resumen={resumen} texts={t.publicarDialog} />}
    </Confirmacion>
  );
}

function DialogoDescartar({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  return (
    <Confirmacion
      abierto={modal?.tipo === 'descartar'}
      onCerrar={acciones.cerrar}
      titulo={t.descartarDialog.title}
      mensaje={t.descartarDialog.message}
      cancelar={t.descartarDialog.cancelar}
      confirmar={t.descartarDialog.confirmar}
      icono="undo"
      peligro
      ocupado={ocupado}
      error={error}
      onConfirmar={acciones.descartar}
    />
  );
}

/** Cambios agrupados (agregadas, quitadas, modificadas, configuración) y errores que impiden publicar. */
export function ResumenPublicacion({
  resumen,
  texts,
}: {
  readonly resumen: ResumenCambios;
  readonly texts: AdminEvaluacionesTexts['publicarDialog'];
}) {
  const grupos = [
    { titulo: texts.agregadas, items: resumen.agregadas },
    { titulo: texts.quitadas, items: resumen.quitadas },
    { titulo: texts.modificadas, items: resumen.modificadas },
    { titulo: texts.configuracion, items: resumen.configuracion },
  ].filter((g) => g.items.length > 0);
  return (
    <div className="flex flex-col gap-3 text-sm">
      {resumen.errores.length > 0 && (
        <div role="alert" className="rounded-lg border border-danger-line bg-danger-soft p-3 text-danger">
          <p className="font-medium">{texts.errores}</p>
          <ul className="mt-1 list-disc pl-5">
            {resumen.errores.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
      {grupos.length === 0 ? (
        <p className="text-ink-secondary">{texts.sinCambios}</p>
      ) : (
        grupos.map((g) => (
          <div key={g.titulo}>
            <p className="font-medium text-ink">
              {g.titulo} <span className="font-mono text-ink-subtle">({g.items.length})</span>
            </p>
            <ul className="mt-1 list-disc pl-5 text-ink-secondary">
              {g.items.map((item) => (
                <li key={item} className="text-pretty">
                  {item}
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
      <p className="text-xs text-pretty text-ink-subtle">{texts.aviso}</p>
    </div>
  );
}
