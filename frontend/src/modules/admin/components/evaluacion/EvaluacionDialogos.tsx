import type { ResumenCambios, VistaPreviaEvaluacion } from '@volador/shared';
import { cn } from '@core/lib/cn';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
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
    <Dialog open={modal?.tipo === 'pregunta'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-2xl">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">
            {modal?.tipo === 'pregunta' && modal.pregunta ? t.form.tituloEditar : t.form.tituloNueva}
          </DialogTitle>
          <DialogDescription className="sr-only">{datos.curso.titulo}</DialogDescription>
        </DialogHeader>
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
          <DialogTitle className="text-ink">{t.preguntas.quitarConfirm}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{modal?.tipo === 'quitar' ? modal.pregunta.enunciado : ''}</DialogDescription>
        </DialogHeader>
        <ErrorEditor error={error} />
        <DialogFooter>
          <Button variant="outline" onClick={acciones.cerrar} disabled={ocupado}>
            {t.form.cancelar}
          </Button>
          <Button
            variant="danger"
            icon="x"
            cargando={ocupado}
            onClick={() => {
              if (modal?.tipo === 'quitar') acciones.quitar(modal.pregunta.id);
            }}
          >
            {t.preguntas.quitar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
    <Dialog open={modal?.tipo === 'vista'} onOpenChange={(o) => !o && acciones.cerrar()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto rounded-xl bg-surface sm:max-w-2xl">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{t.vistaPreviaDialog.title}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{introVista(datos, t)}</DialogDescription>
        </DialogHeader>
        <ErrorEditor error={error} />
        {datos && (
          <ol className="flex flex-col gap-4">
            {datos.preguntas.map((p, i) => (
              <PreguntaVista key={p.id} p={p} i={i} t={t} />
            ))}
          </ol>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={acciones.cerrar}>
            {t.vistaPreviaDialog.cerrar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
