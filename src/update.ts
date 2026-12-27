// Keeps the game current, in the browser and in the phone apps. Each build writes version.json
// (its id, its build number and the app shell it needs) and files.json (every file with its
// SHA-256) beside index.html; see vite.config.ts.
//
// Browser: the page checks version.json as it opens and whenever it comes back into view. When a newer build is up it saves and reloads from an address no stale copy can answer.
//
// Phone apps: the same checks, by build number. A newer build is fetched in the background, only
// the files that changed, and starts as the game opens, on coming back after a break, or from the
// button in Settings. A build that fails to start is rolled back by the updater and not tried
// again. A build that needs a newer app shell can't be fetched this way, so the player is asked to
// download the app instead. Store builds update through their store.
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';

declare const __BUILD_ID__: string;
declare const __BUILD_NUMBER__: number;
declare const __APP_SHELL__: number;
declare const __STORE__: boolean;

// where the phone apps look for new builds (scripts/deploy-web.sh publishes there)
const SITE = 'https://cruelwinter.org/orbit/';
// a page this young has nothing to lose, so it moves to the new build straight away
const FRESH_MS = 8000;
const WARN_MS = 3000;
// away at least this long and the app starts a waiting update on return
const BREAK_MS = 60e3;
const NET_MS = 15e3;
// how many times a build may be started before it counts as one that doesn't work here
const TRIES = 2;
// what the app remembers between starts: the build waiting, and the one last started
const WAITING_KEY = 'orbit-update-waiting';
const TRIED_KEY = 'orbit-update-tried';

export type UpdateState = 'none' | 'ready' | 'download';

interface Deps {
  save: () => void;
  warn: (text: string) => void;
  /** the row in Settings: nothing to do, an update ready to start, or a new app to download */
  show: (state: UpdateState, start: () => void) => void;
}
interface Published { id: string; build: number; shell: number; version: string }
interface Waiting { id: string; build: number }

export function watchForUpdates(o: Deps) {
  if (location.protocol === 'file:') return;
  if (!Capacitor.isNativePlatform()) watchWeb(o);
  else if (!__STORE__) void watchApp(o);
}

function watchWeb(o: Deps) {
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
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') check();
  });
  // phone browsers often restore a page from memory when you return to it, without a visibility change
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) check();
  });
  window.addEventListener('focus', check);
}

function recall<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null') as T | null;
  } catch {
    return null;
  }
}
function remember(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* storage unavailable: the update is found again next time */ }
}

async function siteJson<T>(name: string): Promise<T | null> {
  try {
    const res = await CapacitorHttp.get({
      url: `${SITE}${name}?t=${Date.now()}`,
      responseType: 'json',
      connectTimeout: NET_MS,
      readTimeout: NET_MS,
    });
    if (res.status !== 200) return null;
    return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
  } catch {
    return null;
  }
}

async function watchApp(o: Deps) {
  const started = performance.now();
  let waiting = recall<Waiting>(WAITING_KEY);
  let busy = false;
  let starting = false;
  let hiddenAt = 0;
  let toldShell = 0;

  // started this many times already without ever running
  const tries = (build: number) => {
    const t = recall<{ build: number; tries: number }>(TRIED_KEY);
    return t?.build === build ? t.tries : 0;
  };

  async function start() {
    if (!waiting || starting) return;
    starting = true;
    const { id, build } = waiting;
    remember(TRIED_KEY, { build, tries: tries(build) + 1 });
    remember(WAITING_KEY, null);
    waiting = null;
    o.save();
    try {
      await CapacitorUpdater.set({ id });
    } catch {
      // the phone cleared the files away: the next check fetches them again
      starting = false;
      o.show('none', start);
    }
  }

  async function check() {
    if (busy || starting) return;
    busy = true;
    try {
      const now = await siteJson<Published>('version.json');
      if (!now || !(now.build > __BUILD_NUMBER__) || starting) return;
      if (now.shell > __APP_SHELL__) {
        o.show('download', start);
        if (toldShell !== now.build) o.warn('A new version of the game is out.\nSee the bottom of Settings to get it.');
        toldShell = now.build;
        return;
      }
      if (waiting?.build === now.build || tries(now.build) >= TRIES) return;
      const files = await siteJson<{ build: number; files: [string, string][] }>('files.json');
      if (files?.build !== now.build || !files.files?.length) return;
      const got = await CapacitorUpdater.download({
        url: `${SITE}index.html`,
        version: `${now.version}-${now.build}`,
        manifest: files.files.map(([name, hash]) => ({
          file_name: name,
          file_hash: hash,
          download_url: `${SITE}${name.split('/').map(encodeURIComponent).join('/')}?h=${hash}`,
        })),
      });
      const older = waiting;
      waiting = { id: got.id, build: now.build };
      remember(WAITING_KEY, waiting);
      if (older) void CapacitorUpdater.delete({ id: older.id }).catch(() => {});
      o.show('ready', start);
      if (performance.now() - started < FRESH_MS) void start();
      else if (!document.hidden) o.warn('A new version is ready.\nIt starts next time you open the game.');
    } catch {
      // no connection or a broken download: the next check tries again
    } finally {
      busy = false;
    }
  }

  // this build has started properly; without this the updater goes back to the one before
  try {
    await CapacitorUpdater.notifyAppReady();
  } catch { /* nothing to confirm */ }
  if (waiting && !(waiting.build > __BUILD_NUMBER__)) {
    waiting = null;
    remember(WAITING_KEY, null);
  }
  if (waiting) {
    o.show('ready', start);
    await start();
  }

  void check();
  const left = () => {
    hiddenAt ||= Date.now();
  };
  const back = () => {
    if (!hiddenAt) return;
    const away = Date.now() - hiddenAt;
    hiddenAt = 0;
    if (waiting && away >= BREAK_MS) void start();
    else void check();
  };
  document.addEventListener('visibilitychange', () => (document.hidden ? left() : back()));
  // the Android app reports its own pauses
  window.addEventListener('apppause', left);
  window.addEventListener('appresume', back);
}
