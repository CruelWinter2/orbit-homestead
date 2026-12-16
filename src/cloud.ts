// The game saved to the player's account. While signed in (and not set to start offline), this
// device claims the account as "the one playing", uploads the save every couple of minutes and
// when the game goes to the background, and checks in every few seconds. Only the device
// playing may upload, and only over the version it last saw, so an older game never lands on a
// newer one. When the account holds a different game from this device, the player picks which
// to keep. Each device keeps its own sign-in key and its own settings.
import { Capacitor } from '@capacitor/core';
import type { Game, SaveData } from './game';
import { normalizeSave } from './game';
import { call } from './leaderboard';
import { fmt, say, sayMoney, money, shortSpan, saySpan } from './format';
import { isOnline } from './net';
import { closePopup } from './popups';

const META_KEY = 'orbit-homestead-cloud';
const PING_MS = 8_000;
const PUSH_MS = 2 * 60_000;
const CLAIM_POLL_MS = 1500;
// how long to wait for the other device to save before taking over anyway
const CLAIM_GIVE_UP_MS = 15_000;

// What this device knows about its last sync: the account it was for, the save version it last
// saw, the play time the game had then (`mark`), whether it has saved since, and whether another
// device took over since then.
interface Meta { name: string; base: number; mark: number; dirty: boolean; superseded: boolean; synced: number }
// More play than this since the last sync counts as having played (a few seconds at start-up
// don't); time away and saves made while closing never add play time.
const PLAYED_SECONDS = 15;
interface Summary { sector?: number; coins?: number; crystals?: number; playtime?: number }

function readMeta(): Meta {
  try {
    const m = JSON.parse(localStorage.getItem(META_KEY) ?? 'null');
    if (m && typeof m.base === 'number') return { name: '', mark: 0, dirty: false, superseded: false, synced: 0, ...m };
  } catch { /* unreadable: start over */ }
  return { name: '', base: -1, mark: 0, dirty: false, superseded: false, synced: 0 };
}

// What the device is called in the account's device list.
export function deviceLabel(): string {
  const p = Capacitor.getPlatform();
  if (p === 'android') return 'Android phone';
  if (p === 'ios') return /iPad/.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent)) ? 'iPad' : 'iPhone';
  return 'Web browser';
}

export interface Cloud {
  // after the game has loaded: connect if signed in and not set to start offline
  start(): void;
  // just signed in (or made an account): match this device's game with the account's
  signedIn(isNew: boolean): Promise<void>;
  // signing out: upload once more and let go
  signingOut(): Promise<void>;
  // every local save: this device has played since its last upload
  saved(): void;
  // the Start in Offline Mode setting changed
  offlineChanged(): void;
  // a line for the Profile screen about the last upload
  status(): string;
  // the account is gone or forgot this device: drop what this device knew about it
  forget(): void;
}

export function initCloud(o: {
  game: Game;
  save: () => void;
  // swaps in the account's game, keeping this device's key and settings
  apply: (s: SaveData) => void;
  speak: (t: string) => void;
  toast: (t: string) => void;
  // the account forgot this device's key
  lost: () => void;
}): Cloud {
  const { game } = o;
  let meta = readMeta();
  let held = false;
  let busy = false;
  // a connect asked for while one was running: run it once that one finishes
  let again = false;
  let pingTimer = 0;
  let pushTimer = 0;
  // the player chose to play offline this session
  let offlineNow = false;

  const writeMeta = () => {
    try {
      localStorage.setItem(META_KEY, JSON.stringify(meta));
    } catch { /* storage unavailable */ }
  };
  const token = () => game.s.board.token;
  const name = () => game.s.board.name;
  const on = () => !!token() && !game.s.settings.startOffline && !offlineNow;

  const summary = (s: SaveData): Summary => ({ sector: s.maxSector, coins: Math.floor(s.credits), crystals: s.crystals, playtime: Math.floor(s.playSeconds) });
  // a fresh game with nothing worth asking about
  const isFresh = (s: SaveData) => s.maxSector <= 2 && s.playSeconds < 600;

  // ---- dialogs
  const pick = document.getElementById('cloud-pick') as HTMLDialogElement;
  const busyDlg = document.getElementById('cloud-busy') as HTMLDialogElement;
  const busyTitle = busyDlg.querySelector<HTMLElement>('h2')!;
  const busyText = busyDlg.querySelector<HTMLElement>('p')!;
  const playHere = document.getElementById('cloud-here') as HTMLButtonElement;
  const playOffline = document.getElementById('cloud-offline') as HTMLButtonElement;

  function describe(s: Summary | null, el: HTMLElement) {
    el.replaceChildren();
    if (!s) return;
    const rows: [string, string, string][] = [
      ['Sector', fmt(s.sector ?? 1), `Sector ${say(s.sector ?? 1)}`],
      ['Coins', money(s.coins ?? 0), `${sayMoney(s.coins ?? 0)} coins`],
      ['Eon Crystals', fmt(s.crystals ?? 0), `${say(s.crystals ?? 0)} Eon Crystals`],
      ['Played', shortSpan(s.playtime ?? 0), `played ${saySpan(s.playtime ?? 0)}`],
    ];
    for (const [k, v] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      el.append(dt, dd);
    }
    el.setAttribute('aria-label', rows.map((r) => r[2]).join(', '));
  }

  // Asks which game to keep: resolves 'here' or 'account'.
  function choose(cloud: Summary | null): Promise<'here' | 'account'> {
    describe(summary(game.s), pick.querySelector<HTMLElement>('#cloud-pick-here dl')!);
    describe(cloud, pick.querySelector<HTMLElement>('#cloud-pick-account dl')!);
    return new Promise((resolve) => {
      const done = (which: 'here' | 'account') => () => {
        closePopup(pick);
        resolve(which);
      };
      (document.getElementById('cloud-keep-here') as HTMLButtonElement).onclick = done('here');
      (document.getElementById('cloud-keep-account') as HTMLButtonElement).onclick = done('account');
      if (!pick.open) pick.showModal();
    });
  }

  // The account is in use elsewhere: Play Here takes it over; Play Offline (when offered) carries
  // on without it this session.
  function showBusy(title: string, text: string, offline: boolean) {
    busyTitle.textContent = title;
    busyText.textContent = text;
    playHere.hidden = false;
    playOffline.hidden = !offline;
    playHere.disabled = false;
    if (!busyDlg.open) busyDlg.showModal();
    o.speak(`${title}. ${text}`);
  }
  playHere.onclick = () => void takeOver();
  playOffline.onclick = () => {
    offlineNow = true;
    closePopup(busyDlg);
    o.toast('Playing offline');
  };
  // Escape can't close it: the choice has to be made
  busyDlg.addEventListener('cancel', (e) => e.preventDefault());
  pick.addEventListener('cancel', (e) => e.preventDefault());

  // ---- talking to the account
  async function upload(keepalive = false): Promise<boolean> {
    if (!held || !token()) return false;
    const data = JSON.parse(JSON.stringify(game.s)) as SaveData;
    // this device's key and settings stay on this device
    data.board = { name: data.board.name, token: '' };
    const body = { token: token(), base: meta.base, data: JSON.stringify(data), summary: summary(game.s) };
    const mark = game.s.playSeconds;
    try {
      const r = await call('push', { body }, keepalive);
      if (r.status === 200) {
        meta = { ...meta, name: name(), base: r.data.version, mark, dirty: false, superseded: false, synced: Date.now() };
        writeMeta();
        return true;
      }
      if (r.status === 401) o.lost();
      else if (r.status === 409) {
        // another device saved or took over: find out where things stand
        held = false;
        stopTimers();
        void connect();
      }
    } catch { /* offline: next time */ }
    return false;
  }

  async function download(): Promise<boolean> {
    try {
      const r = await call('pull', { query: { token: token() } });
      if (r.status !== 200) return false;
      if (r.data.data) {
        const s = normalizeSave(JSON.parse(r.data.data) as Partial<SaveData>);
        s.board = { ...game.s.board };
        s.settings = { ...game.s.settings };
        o.apply(s);
      }
      meta = { ...meta, name: name(), base: r.data.version, mark: game.s.playSeconds, dirty: false, superseded: false, synced: Date.now() };
      writeMeta();
      return true;
    } catch {
      return false;
    }
  }

  // Matches this device's game with the account's once it holds the account.
  async function settle(version: number, cloud: Summary | null) {
    const sameAccount = meta.name === name() && meta.base >= 0;
    if (version === 0) {
      // nothing on the account yet: this device's game becomes it
      meta.base = 0;
      await upload();
      return;
    }
    if (sameAccount && version === meta.base) {
      if (meta.dirty) await upload();
      return;
    }
    // the account has moved on (or this device hasn't synced with it before)
    const played = game.s.playSeconds - meta.mark > PLAYED_SECONDS;
    if ((sameAccount && (!played || meta.superseded)) || isFresh(game.s)) {
      if (await download()) o.toast('Loaded your game from your account');
      return;
    }
    const which = await choose(cloud);
    if (which === 'account') {
      if (await download()) o.toast('Loaded your game from your account');
    } else {
      meta.base = version;
      if (await upload()) o.toast('Your account now has this game');
    }
  }

  function startTimers() {
    stopTimers();
    pingTimer = window.setInterval(() => void ping(), PING_MS);
    pushTimer = window.setInterval(() => {
      if (meta.dirty) void upload();
    }, PUSH_MS);
  }
  function stopTimers() {
    clearInterval(pingTimer);
    clearInterval(pushTimer);
  }

  // Claims the account for this device. Busy elsewhere: asks the player (`force` takes over).
  async function connect(force = false) {
    if (!on() || !isOnline()) return;
    if (busy) {
      again = true;
      return;
    }
    busy = true;
    let reached = false;
    try {
      const started = Date.now();
      for (;;) {
        const r = await call('claim', { body: { token: token(), force } });
        reached = true;
        if (r.status === 401) return o.lost();
        if (r.status === 409 && r.data.error === 'in_use') {
          const named = r.data.device && r.data.device !== 'another device';
          showBusy('Playing on Another Device', `Your account is being played on ${named ? `your ${r.data.device}` : 'another device'}. Play here instead? Your game there saves first.`, true);
          return;
        }
        if (r.status === 202 && Date.now() - started < CLAIM_GIVE_UP_MS) {
          await new Promise((res) => setTimeout(res, CLAIM_POLL_MS));
          continue;
        }
        if (r.status !== 200) return;
        held = true;
        if (busyDlg.open) closePopup(busyDlg);
        startTimers();
        await settle(r.data.version, r.data.summary);
        return;
      }
    } catch {
      // offline: tried again when the connection comes back
    } finally {
      busy = false;
      // taking over and the account couldn't be reached: say so and let the player try again
      if (force && !held && busyDlg.open) {
        playHere.disabled = false;
        busyText.textContent = reached ? 'Your other device didn’t answer. Try again in a moment.' : 'Couldn’t reach your account. Check your connection and try again.';
        o.speak(busyText.textContent);
      }
      if (again) {
        again = false;
        void connect();
      }
    }
  }

  async function takeOver() {
    offlineNow = false;
    playHere.disabled = true;
    playOffline.hidden = true;
    busyText.textContent = 'Waiting for your other device to save…';
    o.speak('Waiting for your other device to save.');
    busy = false;
    await connect(true);
  }

  async function ping() {
    if (!held || !token()) return;
    try {
      const r = await call('ping', { body: { token: token() } });
      if (r.status === 401) return o.lost();
      if (r.status !== 200) return;
      if (r.data.held && r.data.handoff) {
        // another device asked to take over: save, let go and stand aside
        await upload();
        await call('release', { body: { token: token() } }).catch(() => {});
        standAside('your other device');
      } else if (!r.data.held) {
        if (r.data.device) standAside(`your ${r.data.device}`);
        else {
          // nobody holds it (this device was away a while): take it back quietly
          held = false;
          void connect();
        }
      }
    } catch { /* offline: next time */ }
  }

  // Another device is playing now: this one stops saving to the account until Play Here.
  function standAside(where: string) {
    held = false;
    stopTimers();
    meta.superseded = true;
    writeMeta();
    showBusy('Playing on Another Device', `You're now playing on ${where}, so this device has stopped saving to your account.`, false);
  }

  // going to the background: upload and let go, so another device can pick up straight away
  document.addEventListener('visibilitychange', () => {
    if (!token()) return;
    if (document.visibilityState === 'hidden') {
      if (!held) return;
      stopTimers();
      void upload(true).then(() => call('release', { body: { token: token() } }, true).catch(() => {}));
      held = false;
    } else if (on() && !busyDlg.open && !pick.open) void connect();
  });
  addEventListener('online', () => {
    if (on() && !held) void connect();
  });

  return {
    start() {
      void connect();
    },
    async signedIn(isNew) {
      offlineNow = false;
      if (isNew) {
        // a new account starts with this device's game
        meta = { name: name(), base: 0, mark: 0, dirty: true, superseded: false, synced: 0 };
        writeMeta();
      }
      held = false;
      await connect();
    },
    async signingOut() {
      if (held) {
        await upload();
        await call('release', { body: { token: token() } }).catch(() => {});
      }
      held = false;
      stopTimers();
      meta = { name: '', base: -1, mark: 0, dirty: false, superseded: false, synced: 0 };
      writeMeta();
    },
    saved() {
      if (!meta.dirty) {
        meta.dirty = true;
        writeMeta();
      }
    },
    offlineChanged() {
      if (game.s.settings.startOffline) {
        // going offline: one last upload, then let another device pick it up
        if (held) {
          stopTimers();
          void upload().then(() => call('release', { body: { token: token() } }).catch(() => {}));
        }
        held = false;
        return;
      }
      offlineNow = false;
      void connect();
    },
    forget() {
      held = false;
      stopTimers();
      meta = { name: '', base: -1, mark: 0, dirty: false, superseded: false, synced: 0 };
      writeMeta();
    },
    status() {
      if (!token()) return '';
      if (game.s.settings.startOffline || offlineNow) return 'Playing offline: this device isn’t saving to your account right now.';
      if (!meta.synced || meta.name !== name()) return 'Your game will be saved to your account.';
      const mins = Math.floor((Date.now() - meta.synced) / 60000);
      return `Saved to your account ${mins < 1 ? 'just now' : mins < 60 ? `${mins} minute${mins === 1 ? '' : 's'} ago` : `${Math.floor(mins / 60)} hour${mins < 120 ? '' : 's'} ago`}.`;
    },
  };
}
