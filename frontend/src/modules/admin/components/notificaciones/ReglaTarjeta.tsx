import type { AdminDestino, ReglaNotificacion } from '@volador/shared';
import { PRIORIDADES_NOTIFICACION, type PrioridadNotificacion } from '@volador/shared/notificaciones-reglas';
import { Button } from '@core/ui/atoms/Button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@core/ui/primitives/dialog';
import { cardSurface, fieldControl, fieldLabel } from '@core/ui/tokens';
import { cn } from '@core/lib/cn';
import type { NotificacionesTexts } from '@modules/admin/data/admin.notificaciones.data';
import { useReglaNotificacion, type EditorRegla } from '@modules/admin/services/useReglaNotificacion';
import { Interruptor } from '@modules/admin/components/Interruptor';
import { CampoDestinatarios, CampoDias, CampoPlantilla } from './ReglaCampos';

export interface ReglaTarjetaProps {
  readonly regla: ReglaNotificacion;
  readonly admins: readonly AdminDestino[];
  readonly texts: NotificacionesTexts;
}

function VistaPrevia({ editor, texts }: { readonly editor: EditorRegla; readonly texts: NotificacionesTexts }) {
  const { prioridad } = editor.borrador;
  return (
    <section aria-label={texts.reglas.vistaPrevia} className="flex flex-col gap-1.5">
      <p className={fieldLabel}>{texts.reglas.vistaPrevia}</p>
      <div className="rounded-lg border border-dashed border-line-strong bg-surface-subtle px-4 py-3" aria-live="polite">
        <p className="text-caption font-medium text-ink-secondary">{texts.prioridades[prioridad]}</p>
        <p className="text-label font-semibold text-ink">{editor.vistaPrevia.titulo || '—'}</p>
        <p className="text-label text-ink-secondary">{editor.vistaPrevia.mensaje || '—'}</p>
      </div>
    </section>
  );
}

function Confirmacion({ editor, texts }: { readonly editor: EditorRegla; readonly texts: NotificacionesTexts }) {
  const evento = texts.eventos[editor.borrador.evento].titulo;
  return (
    <Dialog open={editor.confirmando} onOpenChange={(abierto) => editor.confirmar(abierto)}>
      <DialogContent className="rounded-xl bg-surface sm:max-w-md">
        <DialogHeader className="text-left">
          <DialogTitle className="text-ink">{texts.reglas.confirmarTitulo.replace('{evento}', () => evento)}</DialogTitle>
          <DialogDescription className="text-ink-secondary">{texts.reglas.confirmarTexto}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={() => editor.confirmar(false)} disabled={editor.guardando}>
            {texts.reglas.cancelar}
          </Button>
          <Button size="sm" onClick={() => void editor.guardar()} cargando={editor.guardando}>
            {texts.reglas.confirmar}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Una regla: activa, prioridad, título y mensaje con variables, vista previa, destinatarios y parámetros. */
export function ReglaTarjeta({ regla, admins, texts }: ReglaTarjetaProps) {
  const editor = useReglaNotificacion(regla, texts.reglas.guardado);
  const { evento, prioridad, activa } = editor.borrador;
  const idBase = `regla-${evento}`;
  const textos = { reglas: texts.reglas, variables: texts.variables, destinatarios: texts.destinatarios };

  return (
    <article aria-labelledby={`${idBase}-titulo`} className={cn(cardSurface, 'flex flex-col gap-5 p-5 sm:p-6')}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h2 id={`${idBase}-titulo`} className="text-heading font-semibold text-ink">
            {texts.eventos[evento].titulo}
          </h2>
          <p className="text-label text-ink-secondary">{texts.eventos[evento].descripcion}</p>
        </div>
        <Interruptor
          id={`${idBase}-activa`}
          nombre={texts.eventos[evento].titulo}
          activo={activa}
          onCambiar={editor.activar}
          textos={texts.reglas}
        />
      </header>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${idBase}-prioridad`} className={fieldLabel}>
          {texts.reglas.prioridad}
        </label>
        <select
          id={`${idBase}-prioridad`}
          value={prioridad}
          onChange={(e) => editor.prioridad(e.target.value as PrioridadNotificacion)}
          className={cn(fieldControl, 'h-11 w-48')}
        >
          {PRIORIDADES_NOTIFICACION.map((p) => (
            <option key={p} value={p}>
              {texts.prioridades[p]}
            </option>
          ))}
        </select>
      </div>

      <CampoPlantilla idBase={idBase} campo="tituloPlantilla" evento={evento} editor={editor} textos={textos} />
      <CampoPlantilla idBase={idBase} campo="mensajePlantilla" evento={evento} editor={editor} textos={textos} />
      <VistaPrevia editor={editor} texts={texts} />
      <CampoDestinatarios idBase={idBase} editor={editor} admins={admins} textos={textos} />
      {evento === 'inscripcion_estancada' && <CampoDias idBase={idBase} editor={editor} textos={textos} />}

      <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
        <p role="status" className={cn('mr-auto text-label', editor.aviso?.tipo === 'error' ? 'text-danger' : 'text-success')}>
          {editor.aviso?.texto ?? ''}
        </p>
        <Button variant="ghost" size="sm" onClick={editor.descartar} disabled={!editor.sucio || editor.guardando}>
          {texts.reglas.descartar}
        </Button>
        <Button size="sm" onClick={() => editor.confirmar(true)} disabled={!editor.sucio || !editor.valido || editor.guardando}>
          {editor.sucio ? texts.reglas.guardar : texts.reglas.sinCambios}
        </Button>
      </footer>
      <Confirmacion editor={editor} texts={texts} />
    </article>
  );
}
