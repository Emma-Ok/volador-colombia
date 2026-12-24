import { useRef, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@core/ui/primitives/dialog';
import { focusRing } from '@core/ui/tokens';

export interface ModalProps {
  readonly abierto: boolean;
  readonly onCerrar: () => void;
  /** Título visible: es el nombre accesible del diálogo (`aria-labelledby`). */
  readonly titulo: ReactNode;
  readonly descripcion?: string | undefined;
  /** La descripción solo la oye el lector de pantalla (p. ej. de quién es el formulario). */
  readonly descripcionOculta?: boolean;
  readonly children?: ReactNode;
  /** Botones del pie: quedan fijos abajo mientras el contenido se desplaza. */
  readonly pie?: ReactNode;
  /** Nombre accesible del botón X ("Cerrar" por defecto). */
  readonly textoCerrar?: string;
  /** Clic en el fondo cierra (sí por defecto). Apágalo en formularios largos para no perder lo escrito. */
  readonly cerrarConFondo?: boolean;
  /** Acción en curso: ni Esc, ni el fondo, ni la X cierran hasta que termine. */
  readonly ocupado?: boolean;
  /** Ancho máximo desde 640px (`sm:max-w-lg` por defecto). */
  readonly className?: string | undefined;
}

/** ¿Se permite cerrar ahora? Pura, para las pruebas. */
export function puedeCerrar(
  motivo: 'esc' | 'fondo' | 'boton',
  { ocupado = false, cerrarConFondo = true }: Pick<ModalProps, 'ocupado' | 'cerrarConFondo'>,
): boolean {
  if (ocupado) return false;
  return motivo !== 'fondo' || cerrarConFondo;
}

/**
 * Diálogo modal del portal sobre el Dialog de Radix (`primitives/dialog`): Esc, botón X de 44px y clic en el fondo
 * (configurable) cierran; bloquea el scroll del body y atrapa el foco, que vuelve al elemento que lo abrió.
 * En el celular (< 640px) es una hoja desde abajo a todo el ancho (hasta 92dvh) con el contenido desplazable y el
 * pie fijo; desde 640px, centrado.
 */
export function Modal({
  abierto,
  onCerrar,
  titulo,
  descripcion,
  descripcionOculta = false,
  children,
  pie,
  textoCerrar = 'Cerrar',
  cerrarConFondo = true,
  ocupado = false,
  className,
}: Readonly<ModalProps>) {
  // Radix solo devuelve el foco a un `Trigger`; el modal es controlado, así que se recuerda quién lo abrió.
  const origen = useRef<HTMLElement | null>(null);
  const reglas = { ocupado, cerrarConFondo };
  const cerrarSi = (motivo: 'esc' | 'fondo' | 'boton') => (evento?: Event) => {
    if (puedeCerrar(motivo, reglas)) return;
    evento?.preventDefault();
  };
  const sinDescripcion = descripcion ? {} : { 'aria-describedby': undefined };

  return (
    <Dialog open={abierto} onOpenChange={(abrir) => !abrir && onCerrar()}>
      <DialogContent
        showCloseButton={false}
        data-modal
        onOpenAutoFocus={() => {
          origen.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        }}
        onCloseAutoFocus={(evento) => {
          evento.preventDefault();
          origen.current?.focus();
        }}
        onEscapeKeyDown={cerrarSi('esc')}
        onPointerDownOutside={cerrarSi('fondo')}
        onInteractOutside={cerrarSi('fondo')}
        className={cn(
          'flex max-h-[92dvh] flex-col gap-0 overflow-hidden rounded-xl border-line bg-surface p-0 shadow-overlay',
          // Celular: hoja desde abajo a todo el ancho.
          'max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:border-x-0 max-sm:border-b-0',
          'sm:max-w-lg',
          className,
        )}
        {...sinDescripcion}
      >
        <div
          className={cn(
            'flex shrink-0 items-start justify-between gap-3 px-4 py-3 sm:px-6 sm:py-4',
            children ? 'border-b border-line-soft' : '',
          )}
        >
          <div className="min-w-0">
            <DialogTitle className="text-lg leading-snug font-semibold tracking-tight text-pretty text-ink">{titulo}</DialogTitle>
            {descripcion && (
              <DialogDescription className={descripcionOculta ? 'sr-only' : 'mt-1 text-sm text-pretty text-ink-secondary'}>
                {descripcion}
              </DialogDescription>
            )}
          </div>
          <button
            type="button"
            onClick={() => puedeCerrar('boton', reglas) && onCerrar()}
            disabled={ocupado}
            className={cn(
              '-mt-1 -mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-subtle hover:bg-surface-muted hover:text-ink disabled:cursor-not-allowed disabled:opacity-50 desk:size-9',
              focusRing,
            )}
          >
            <Icon name="x" className="size-5" label={textoCerrar} />
          </button>
        </div>
        {children && <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 sm:px-6">{children}</div>}
        {pie && (
          <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-line-soft bg-surface px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:flex-row sm:justify-end sm:px-6 sm:pb-4">
            {pie}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Botones de un formulario que va dentro del `Modal` (el de enviar tiene que estar en su `<form>`, no en `pie`). */
export function ModalAcciones({ children }: { readonly children: ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;
}
