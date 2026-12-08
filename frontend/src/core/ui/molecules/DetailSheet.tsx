import { useRef, type ReactNode } from 'react';
import { cn } from '@core/lib/cn';
import { Icon } from '@core/ui/icons/Icon';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@core/ui/primitives/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from '@core/ui/primitives/drawer';

export interface DetailSheetProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly title: string;
  /** Fila de badges sobre el título (tipo, código…). */
  readonly eyebrow?: ReactNode;
  readonly description?: string;
  readonly children?: ReactNode;
  /** Acciones fijas al pie (CTA a ancho completo: única excepción permitida). */
  readonly footer?: ReactNode;
  /** Texto genérico del botón de cierre. */
  readonly closeLabel: string;
  /** `drawer` (vaul, móvil) o `dialog` (escritorio). */
  readonly variant?: 'drawer' | 'dialog';
  /** Elemento que recibe el foco al cerrar; si devuelve `null`, el foco vuelve al disparador. */
  readonly finalFocus?: () => HTMLElement | null;
  /** Ajustes de tamaño del contenedor (p. ej. hoja casi a pantalla completa o diálogo angosto). */
  readonly contentClassName?: string | undefined;
}

/**
 * Detalle en hoja: Drawer de vaul (handle, arrastrar para cerrar, máx. 85dvh) o Dialog centrado.
 * Cierre con el botón, Esc o clic en el fondo; el foco vuelve al disparador o a `finalFocus`.
 */
export function DetailSheet({
  open,
  onClose,
  title,
  eyebrow,
  description,
  children,
  footer,
  closeLabel,
  variant = 'drawer',
  finalFocus,
  contentClassName,
}: DetailSheetProps) {
  // Radix solo devuelve el foco a un `Trigger`; aquí el diálogo es controlado, así que se recuerda el origen.
  const returnTo = useRef<HTMLElement | null>(null);
  const onOpenAutoFocus = () => {
    returnTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };
  const onOpenChange = (next: boolean) => {
    if (!next) onClose();
  };
  const onCloseAutoFocus = (event: Event) => {
    const target = finalFocus?.() ?? returnTo.current;
    event.preventDefault();
    target?.focus();
  };
  const describedBy = description ? {} : { 'aria-describedby': undefined };

  const header = (Title: typeof DrawerTitle, Description: typeof DrawerDescription) => (
    <div data-sheet-handle className="flex shrink-0 items-start justify-between gap-3 px-4 pt-3 pb-3 md:px-6 md:pt-6">
      <div className="min-w-0">
        {eyebrow && <div className="mb-2 flex flex-wrap items-center gap-1.5">{eyebrow}</div>}
        <Title className="text-lg leading-snug font-semibold tracking-tight text-ink">{title}</Title>
        {description && <Description className="mt-1 text-sm text-ink-secondary">{description}</Description>}
      </div>
      <button
        type="button"
        onClick={onClose}
        className="-mt-1 -mr-2 flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-ink-subtle hover:bg-surface-muted hover:text-ink focus-visible:ring-2 focus-visible:ring-focus focus-visible:ring-offset-2 focus-visible:outline-none md:size-9"
      >
        <Icon name="x" className="size-5" label={closeLabel} />
      </button>
    </div>
  );

  const body = <CuerpoHoja footer={footer}>{children}</CuerpoHoja>;

  if (variant === 'dialog') {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          showCloseButton={false}
          onOpenAutoFocus={onOpenAutoFocus}
          onCloseAutoFocus={onCloseAutoFocus}
          className={cn('flex max-h-[90dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl', contentClassName)}
          {...describedBy}
        >
          {header(DialogTitle, DialogDescription)}
          {body}
        </DialogContent>
      </Dialog>
    );
  }

  // `autoFocus`: vaul cancela por defecto el foco inicial de Radix. El foco se quedaba en el disparador mientras
  // Radix ocultaba el resto de la página con `aria-hidden` (aviso "Blocked aria-hidden…" de Chrome y un lector de
  // pantalla apuntando a contenido oculto). Así entra en la hoja, igual que en el Dialog de escritorio.
  return (
    <Drawer open={open} onOpenChange={onOpenChange} autoFocus>
      <DrawerContent
        onOpenAutoFocus={onOpenAutoFocus}
        onCloseAutoFocus={onCloseAutoFocus}
        className={cn('bg-surface', contentClassName)}
        {...describedBy}
      >
        {header(DrawerTitle, DrawerDescription)}
        {body}
      </DrawerContent>
    </Drawer>
  );
}

/** Contenido desplazable (enfocable con el teclado) y pie fijo opcional. */
function CuerpoHoja({ children, footer }: Pick<DetailSheetProps, 'children' | 'footer'>) {
  return (
    <>
      {/* Enfocable: si el contenido desborda, también se desplaza con el teclado (WCAG 2.1.1). */}
      <div
        tabIndex={0}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-4 focus-visible:ring-2 focus-visible:ring-focus focus-visible:outline-none focus-visible:ring-inset md:px-6"
      >
        {children}
      </div>
      {footer && (
        <div className="flex shrink-0 flex-col gap-2 border-t border-line px-4 pt-3 pb-[max(env(safe-area-inset-bottom),0.75rem)] md:px-6 md:pb-6">
          {footer}
        </div>
      )}
    </>
  );
}
