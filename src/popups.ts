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

export function initPopups() {
  for (const dlg of document.querySelectorAll('dialog')) {
    if (dlg.classList.contains('station')) continue;
    dlg.addEventListener('cancel', (e) => {
      e.preventDefault();
      closePopup(dlg);
    });
  }
}
