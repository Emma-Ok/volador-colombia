import { Confirmacion } from '@core/ui/molecules/Confirmacion';
import { Modal } from '@core/ui/molecules/Modal';
import type { EditorPrograma, TextsProgramaEditor } from '@modules/admin/services/useProgramaEditor';
import { introPublicar, ResumenPublicacion } from '@modules/admin/components/evaluacion/EvaluacionDialogos';
import { ErrorEditor } from '@modules/admin/components/evaluacion/EvaluacionPiezas';
import { ActividadForm } from '@modules/admin/components/programa/ActividadForm';
import { DialogoDescarga, DialogoFormulario } from '@modules/admin/components/programa/AsistenciaDialogos';
import { AgregarForm, AyudasForm } from '@modules/admin/components/programa/FormulariosPrograma';

interface DialogoProps {
  readonly editor: EditorPrograma;
  readonly t: TextsProgramaEditor;
}

interface DialogosProgramaProps extends DialogoProps {
  readonly videosHref: string;
  readonly evaluacionHrefs: Readonly<Record<string, string>>;
}

/** Los diálogos del editor: editar, agregar, ayudas, asistencia, quitar, publicar y descartar (uno abierto a la vez). */
export function DialogosPrograma({ editor, t, videosHref, evaluacionHrefs }: DialogosProgramaProps) {
  return (
    <>
      <DialogoEditar editor={editor} t={t} videosHref={videosHref} evaluacionHrefs={evaluacionHrefs} />
      <DialogoAgregar editor={editor} t={t} />
      <DialogoAyudas editor={editor} t={t} />
      <DialogoFormulario editor={editor} />
      <DialogoDescarga editor={editor} />
      <DialogoQuitar editor={editor} t={t} />
      <DialogoPublicar editor={editor} t={t} />
      <DialogoDescartar editor={editor} t={t} />
    </>
  );
}

function DialogoEditar({ editor, t, videosHref, evaluacionHrefs }: DialogosProgramaProps) {
  const { modal, datos, ocupado, error, acciones } = editor;
  return (
    <Modal
      abierto={modal?.tipo === 'editar'}
      onCerrar={acciones.cerrar}
      titulo={t.editarDialog.title}
      descripcion={modal?.tipo === 'editar' ? modal.actividad.titulo : undefined}
      descripcionOculta
      cerrarConFondo={false}
      ocupado={ocupado}
    >
      {modal?.tipo === 'editar' && (
        <ActividadForm
          key={modal.actividad.id}
          actividad={modal.actividad}
          datos={datos}
          videosHref={videosHref}
          evaluacionHrefs={evaluacionHrefs}
          texts={t}
          ocupado={ocupado}
          error={<ErrorEditor error={error} />}
          onCancelar={acciones.cerrar}
          onGuardar={(cambios) => acciones.editar(modal.actividad.id, cambios)}
        />
      )}
    </Modal>
  );
}

function DialogoAgregar({ editor, t }: DialogoProps) {
  const { modal, datos, ocupado, error, acciones } = editor;
  return (
    <Modal
      abierto={modal?.tipo === 'agregar'}
      onCerrar={acciones.cerrar}
      titulo={t.agregarDialog.title}
      ocupado={ocupado}
      className="sm:max-w-md"
    >
      {modal?.tipo === 'agregar' && (
        <AgregarForm
          datos={datos}
          texts={t.agregarDialog}
          ocupado={ocupado}
          error={<ErrorEditor error={error} />}
          onCancelar={acciones.cerrar}
          onAgregar={acciones.agregar}
        />
      )}
    </Modal>
  );
}

function DialogoAyudas({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  return (
    <Modal
      abierto={modal?.tipo === 'ayudas'}
      onCerrar={acciones.cerrar}
      titulo={
        <>
          {t.ayudasDialog.title}
          {modal?.tipo === 'ayudas' && <span className="ml-2 font-mono text-sm text-ink-subtle">{modal.formato.codigo}</span>}
        </>
      }
      descripcion={t.ayudasDialog.intro}
      cerrarConFondo={false}
      ocupado={ocupado}
      className="sm:max-w-2xl"
    >
      {modal?.tipo === 'ayudas' && (
        <AyudasForm
          key={modal.formato.formatoId}
          formato={modal.formato}
          texts={t.ayudasDialog}
          ocupado={ocupado}
          error={<ErrorEditor error={error} />}
          onCancelar={acciones.cerrar}
          onGuardar={(ayudas) => acciones.guardarAyudas(modal.formato.formatoId, ayudas)}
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
      titulo={t.quitarDialog.title}
      mensaje={modal?.tipo === 'quitar' ? `${modal.actividad.titulo}. ${t.quitarDialog.message}` : ''}
      cancelar={t.quitarDialog.cancelar}
      confirmar={t.quitarDialog.confirmar}
      icono="x"
      peligro
      ocupado={ocupado}
      error={error}
      onConfirmar={() => modal?.tipo === 'quitar' && acciones.quitar(modal.actividad.id)}
    />
  );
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
