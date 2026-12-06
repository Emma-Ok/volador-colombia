/** Elementos donde las teclas sueltas (flechas, letras) pertenecen al control y no a un atajo global. */
const TYPING_SELECTOR =
  'input, textarea, select, iframe, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], [role="slider"], [role="listbox"], [role="menu"], [role="tablist"]';

/** `true` si el evento de teclado ocurre dentro de un control de edición (no se disparan atajos). */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (typeof HTMLElement === 'undefined' || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return target.closest(TYPING_SELECTOR) !== null;
}

/** `true` si hay un modal (dialog/drawer) abierto bajo `root`: los atajos de la página se suspenden. */
export function hasOpenModal(root: ParentNode): boolean {
  return root.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [aria-modal="true"]') !== null;
}

/** `true` si la tecla viene con modificadores (Ctrl/⌘/Alt): se respeta el atajo del navegador o del sistema. */
export function hasModifier(event: KeyboardEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey;
}
