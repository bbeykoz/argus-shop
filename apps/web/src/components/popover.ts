/** Tarayıcının `popover` özelliği (iOS 16'da yok): menüler onunla, yoksa `data-open` ile açılır. */
export const hasPopover = () => 'popover' in HTMLElement.prototype;

export function closePanel(panel: HTMLElement | null) {
  if (hasPopover()) panel?.hidePopover();
  else panel?.removeAttribute('data-open');
}
