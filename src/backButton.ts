// The phone's back button (Android): it closes the pop-up or menu on top, then leaves the colony
// for orbit, and from orbit with nothing open asks "Quit Game?" before closing the app.
// Each pop-up's back action is its close button (.sheet-close) or the button marked data-back.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { closePopup } from './popups';

interface AppPlugin {
  addListener(event: 'backButton', fn: () => void): Promise<PluginListenerHandle>;
  exitApp(): Promise<void>;
}

export function initBackButton(save: () => void) {
  if (Capacitor.getPlatform() !== 'android') return;
  const app = registerPlugin<AppPlugin>('App');
  const quit = document.getElementById('quit') as HTMLDialogElement;
  const colony = document.getElementById('colony-screen')!;

  // pop-ups in the order they opened, so back closes the newest first
  const opened: HTMLDialogElement[] = [];
  new MutationObserver((muts) => {
    for (const m of muts) {
      const d = m.target as HTMLDialogElement;
      if (d.tagName !== 'DIALOG') continue;
      const i = opened.indexOf(d);
      if (i >= 0) opened.splice(i, 1);
      if (d.open) opened.push(d);
    }
  }).observe(document.body, { attributes: true, attributeFilter: ['open'], subtree: true });

  document.getElementById('quit-yes')!.addEventListener('click', () => {
    save();
    app.exitApp();
  });
  document.getElementById('quit-no')!.addEventListener('click', () => closePopup(quit));

  const back = () => {
    const top = opened.filter((d) => d.open).pop();
    if (top) {
      // an ad playing can't be skipped, and a pop-up already on its way out needs nothing
      if (top.classList.contains('closing')) return;
      top.querySelector<HTMLElement>('.sheet-close, [data-back]')?.click();
      return;
    }
    if (!colony.hidden) {
      document.getElementById('colony-back')?.click();
      return;
    }
    if (document.getElementById('launch')) return;
    quit.showModal();
  };

  app.addListener('backButton', back).catch(() => {});
}
