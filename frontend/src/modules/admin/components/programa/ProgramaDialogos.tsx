import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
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
    <Dialog open={modal?.tipo === 'editar'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.editarDialog.title}</DialogTitle>
          <DialogDescription className="sr-only">{modal?.tipo === 'editar' ? modal.actividad.titulo : ''}</DialogDescription>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}

function DialogoAgregar({ editor, t }: DialogoProps) {
  const { modal, datos, ocupado, error, acciones } = editor;
  return (
    <Dialog open={modal?.tipo === 'agregar'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent className="rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.agregarDialog.title}</DialogTitle>
          <DialogDescription className="sr-only">{t.agregarDialog.title}</DialogDescription>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}

function DialogoAyudas({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  return (
    <Dialog open={modal?.tipo === 'ayudas'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-2xl">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">
            {t.ayudasDialog.title}
            {modal?.tipo === 'ayudas' && <span className="ml-2 font-mono text-sm text-ink-subtle">{modal.formato.codigo}</span>}
          </DialogTitle>
          <DialogDescription className="text-ink-secondary">{t.ayudasDialog.intro}</DialogDescription>
        </DialogHeader>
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
      </DialogContent>
    </Dialog>
  );
}

function DialogoQuitar({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  return (
    <Dialog open={modal?.tipo === 'quitar'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.quitarDialog.title}</DialogTitle>
          <DialogDescription className="text-ink-secondary">
            {modal?.tipo === 'quitar' ? `${modal.actividad.titulo}. ${t.quitarDialog.message}` : ''}
          </DialogDescription>
        </DialogHeader>
        <ErrorEditor error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={acciones.cerrar} disabled={ocupado}>
            {t.quitarDialog.cancelar}
          </Button>
          <Button
            variant="danger"
            icon="x"
            cargando={ocupado}
            onClick={() => modal?.tipo === 'quitar' && acciones.quitar(modal.actividad.id)}
          >
            {t.quitarDialog.confirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Resumen de cambios frente a la versión publicada; con errores no se puede publicar. */
function DialogoPublicar({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  const resumen = modal?.tipo === 'publicar' ? modal.resumen : null;
  return (
    <Dialog open={modal?.tipo === 'publicar'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent showCloseButton={false} className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-lg">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.publicarDialog.title}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{introPublicar(resumen, t.publicarDialog)}</DialogDescription>
        </DialogHeader>
        {resumen && <ResumenPublicacion resumen={resumen} texts={t.publicarDialog} />}
        <ErrorEditor error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={acciones.cerrar} disabled={ocupado}>
            {t.publicarDialog.cancelar}
          </Button>
          <Button icon="send" cargando={ocupado} disabled={!resumen || resumen.errores.length > 0} onClick={acciones.publicar}>
            {t.publicarDialog.confirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DialogoDescartar({ editor, t }: DialogoProps) {
  const { modal, ocupado, error, acciones } = editor;
  return (
    <Dialog open={modal?.tipo === 'descartar'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent showCloseButton={false} className="rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.descartarDialog.title}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{t.descartarDialog.message}</DialogDescription>
        </DialogHeader>
        <ErrorEditor error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={acciones.cerrar} disabled={ocupado}>
            {t.descartarDialog.cancelar}
          </Button>
          <Button variant="danger" icon="undo" cargando={ocupado} onClick={acciones.descartar}>
            {t.descartarDialog.confirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
