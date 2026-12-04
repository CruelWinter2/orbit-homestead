// Every pop-up zooms and fades in when opened (CSS) and plays that backwards when closed.
// Close pop-ups with closePopup so the exit can play; Escape does the same.

export function closePopup(dlg: HTMLDialogElement) {
  if (!dlg.open || dlg.classList.contains('closing')) return;
  dlg.classList.add('closing');
  if (getComputedStyle(dlg).animationName === 'none') {
    dlg.classList.remove('closing');
    dlg.close();
    return;
  }
  setTimeout(() => {
    dlg.classList.remove('closing');
    dlg.close();
  }, 250);
}

// A popup ignores taps for its first moments, so a quick double tap on the button that opened
// it can't also press whatever sits under the finger inside it (a Travel button, say).
// Keyboard and screen reader presses are never held back.
const TAP_GUARD_MS = 450;
const openedAt = new WeakMap<Element, number>();
new MutationObserver((muts) => {
  for (const m of muts) {
    const d = m.target as HTMLDialogElement;
    if (d.tagName === 'DIALOG' && d.open) openedAt.set(d, performance.now());
  }
}).observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });
document.addEventListener('click', (e) => {
  if (e.detail === 0) return;
  const d = (e.target as Element | null)?.closest?.('dialog');
  if (d && performance.now() - (openedAt.get(d) ?? 0) < TAP_GUARD_MS) {
    e.stopPropagation();
    e.preventDefault();
  }
}, true);

export function initPopups() {
  for (const dlg of document.querySelectorAll('dialog')) {
    if (dlg.classList.contains('station')) continue;
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      closePopup(dlg);
    });
  }
}
