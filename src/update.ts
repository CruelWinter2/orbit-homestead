// Keeps the web version current. Each build writes version.json beside index.html with its id
// (vite.config.ts). The page checks it on load, every few minutes and whenever it comes back into
// view; when a newer build is up, it saves and reloads from an address no stale copy can answer.
// The phone apps update through their own installs, so they skip this.
import { Capacitor } from '@capacitor/core';

declare const __BUILD_ID__: string;

const CHECK_MINUTES = 5;
// a page this young has nothing to lose, so it reloads straight away instead of warning first
const FRESH_MS = 8000;
const WARN_MS = 3000;

export function watchForUpdates(o: { save: () => void; warn: (text: string) => void }) {
  if (Capacitor.isNativePlatform() || location.protocol === 'file:') return;
  const started = performance.now();
  let going = false;
  const url = new URL('../version.json', import.meta.url);

  async function check() {
    if (going) return;
    let id: string;
    try {
      const res = await fetch(`${url.href}?t=${Date.now()}`, { cache: 'no-store' });
      if (!res.ok) return;
      id = String((await res.json()).id ?? '');
    } catch {
      return;
    }
    if (!id || id === __BUILD_ID__) return;
    // one reload per new build: if the browser still hands back the old page, stop rather than loop
    if (sessionStorage.getItem('orbit-update') === id) return;
    sessionStorage.setItem('orbit-update', id);
    going = true;
    const reload = () => {
      o.save();
      const to = new URL(location.href);
      to.searchParams.set('v', id);
      location.replace(to.href);
    };
    if (performance.now() - started < FRESH_MS) reload();
    else {
      o.warn('A new version of the game is out.\nUpdating in 3 seconds.');
      setTimeout(reload, WARN_MS);
    }
  }

  check();
  setInterval(check, CHECK_MINUTES * 60e3);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  // phone browsers often restore a page from memory when you return to it, without a visibility change
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) check();
  });
  window.addEventListener('focus', check);
}
