// The Profile screen: the player's account, their stats, then the online leaderboards. An account
// is a unique username with a password, a Google or an Apple sign-in, or several of them (see social.ts);
// the server hands back a key for
// this device that proves the scores are theirs, and the game itself is saved to the account
// (see cloud.ts). An account can be signed in on two devices at once. A forgotten password is reset with a code
// emailed to the account's address, or with the recovery code shown once when the account was
// made. Scores go up when the screen is opened and every few minutes while playing. Saves changed
// with the developer panel never post.
import { rudeName } from './names';
import type { Game } from './game';
import { fmt, say, sayDuration } from './format';
import { ECON, weaponName, wTier } from './balance';
import { closePopup } from './popups';
import { isOnline, netNote } from './net';
import { Capacitor } from '@capacitor/core';
import type { Cloud } from './cloud';
import { deviceLabel } from './cloud';
import { PROVIDER_NAME, beginSocial, socialButton, socialWorks, watchSocial, type Provider, type Returned } from './social';

const API = 'https://cruelwinter.org/orbit-api/index.php';
const SUBMIT_EVERY = 5 * 60 * 1000;

type BoardId = 'sector' | 'credits' | 'weapon' | 'crops' | 'fortitude' | 'raids';
// boards that also rank this week's gain
const WEEKLY: BoardId[] = ['sector', 'raids'];
const BOARDS: { id: BoardId; tab: string; title: string; unit: (n: number) => string; spoken: (n: number) => string }[] = [
  { id: 'sector', tab: 'Sector', title: 'Furthest Sector', unit: (n) => `Sector ${fmt(n)}`, spoken: (n) => `sector ${say(n)}` },
  { id: 'credits', tab: 'Coins', title: 'Coins Earned', unit: (n) => fmt(n), spoken: (n) => `${say(n)} coins` },
  { id: 'weapon', tab: 'Weapon', title: 'Strongest Weapon', unit: (n) => `Rank ${n}`, spoken: (n) => `weapon rank ${n}` },
  { id: 'crops', tab: 'Crops', title: 'Crops Harvested', unit: (n) => fmt(n), spoken: (n) => `${say(n)} crops` },
  { id: 'fortitude', tab: 'Fortitude', title: 'Fortitude', unit: (n) => `Level ${n}`, spoken: (n) => `Fortitude level ${n}` },
  { id: 'raids', tab: 'Raids', title: 'Raids Won', unit: (n) => fmt(n), spoken: (n) => `${say(n)} raids won` },
];

interface Row { rank: number | null; name: string; value: number; colony?: string }
interface Card { name: string; colony: string; since: number; sector: number; weapon: number; built: boolean; stage: number; fort: number; green: number; civ: number; won: number; safe: boolean }
interface Device { id: string; device: string; lastSeen: number; this: boolean }

// "2 days ago" for a device's last use.
function ago(secs: number): string {
  const m = Math.max(0, Math.floor((Date.now() / 1000 - secs) / 60));
  if (m < 2) return 'just now';
  if (m < 60) return `${m} minutes ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? '' : 's'} ago`;
  return `${Math.floor(h / 24)} days ago`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

// One request to the account server. `keepalive` lets a request finish as the game closes
// (bodies up to 64 KB). With `wait` (milliseconds) a request that has not answered by then is
// given up and fails like one made offline.
export async function call(action: string, init?: { body?: unknown; query?: Record<string, string> }, keepalive = false, wait = 0) {
  const q = new URLSearchParams({ a: action, econ: String(ECON), ...(init?.query ?? {}) });
  const stop = wait > 0 && typeof AbortController === 'function' ? new AbortController() : null;
  const timer = stop ? setTimeout(() => stop.abort(), wait) : 0;
  try {
    const res = await fetch(`${API}?${q}`, init?.body === undefined ? { cache: 'no-store', signal: stop?.signal } : {
      method: 'POST', cache: 'no-store', keepalive, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.body), signal: stop?.signal,
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
}

export function initLeaderboard(o: {
  game: Game;
  dlg: HTMLDialogElement;
  save: () => void;
  speak: (t: string) => void;
  cloud: () => Cloud;
}) {
  const { game, dlg } = o;
  const body = dlg.querySelector<HTMLElement>('.sheet-body')!;
  let board: BoardId = 'sector';
  // this week's gain in place of the all-time totals, on the boards that have one
  let weekly = false;
  // the colony card opened from a row, shown above the list
  let card: Card | 'loading' | 'failed' | null = null;
  let lastSubmit = 0;
  // which account form is showing while signed out
  let mode: 'signin' | 'create' | 'forgot' | 'reset' | 'username' = 'signin';
  // what the player has typed, kept when the forms switch
  const draft = { name: '', email: '' };
  // a recovery code to show once, until the player says it's saved
  let recovery: string | null = null;
  // the signed-in account, as the server sees it
  let account: { hasPassword: boolean; hasEmail: boolean; linked?: Provider[]; ranks: Record<string, { rank: number | null; players: number }> } | null = null;
  let note = '';
  // the optional Add an Email form, folded away until asked for
  let emailOpen = false;
  // signing in with two devices already on the account: the details typed, and those devices
  let devicePick: { send: (replace: string) => ReturnType<typeof call>; devices: Device[] } | null = null;
  // the ways to sign in the server offers besides a password
  let offered: Provider[] = [];
  // a Google or Apple sign-in waiting for a username, or for the player to sign in and have it linked
  let social: { provider: Provider; code: string; secret: string } | null = null;
  // the optional Add a Password form, folded away until asked for
  let passwordOpen = false;
  // the devices signed in to this account, once loaded
  let devices: Device[] | null = null;

  const stats = () => {
    const s = game.s;
    return {
      sector: s.maxSector,
      credits: Math.floor(s.totalEarned),
      weapon: game.bestWeaponTier() + 1,
      crops: Object.values(s.home.grown).reduce((a, b) => a + b, 0),
      fortitude: s.cc.tracks.fort,
    };
  };

  async function submit(force = false) {
    const b = game.s.board;
    if (!b.token || game.s.devUsed) return;
    if (!force && Date.now() - lastSubmit < SUBMIT_EVERY) return;
    lastSubmit = Date.now();
    try {
      const r = await call('submit', { body: { token: b.token, stats: stats() } });
      // the server doesn't know this key (signed out elsewhere, or a reset): sign out here too
      if (r.status === 401) signedOut('You were signed out. Sign in again to keep posting scores.');
    } catch {
      // offline: try again next time
    }
  }

  function signedOut(why = '') {
    o.cloud().forget();
    game.s.board = { name: '', token: '' };
    account = null;
    devices = null;
    passwordOpen = emailOpen = false;
    mode = 'signin';
    note = why;
    o.save();
  }

  async function loadAccount() {
    if (!game.s.board.token) return;
    try {
      const token = game.s.board.token;
      const [r, d] = await Promise.all([call('me', { query: { token } }), call('devices', { query: { token } }).catch(() => null)]);
      if (r.status === 401) signedOut('You were signed out. Sign in again to keep posting scores.');
      else if (r.status === 200) account = r.data;
      if (d?.status === 200) devices = d.data.devices;
    } catch {
      account = null;
    }
  }

  // The words for a server's answer, for the player.
  const said = (err: string, status: number) => ({
    taken: 'That name is taken. Try another, or sign in if it’s yours.',
    blocked_name: 'That name isn’t allowed. Pick one without rude words.',
    bad_name: 'Use 3 to 16 letters, numbers, spaces or _.',
    bad_password: 'Passwords need at least 8 characters.',
    bad_email: 'That doesn’t look like an email address.',
    no_email: 'Type your email address.',
    wrong: 'That username and password don’t match.',
    no_password: 'That account has no password. Sign in with Google or Apple if you made it that way, or on the phone it was made on.',
    wrong_code: 'That code didn’t work. Check it and try again, or ask for a new one.',
    signin_expired: 'That sign-in took too long. Try again.',
    signin_cancelled: 'Sign-in cancelled.',
    signin_failed: 'That sign-in didn’t work. Try again in a moment.',
    linked_elsewhere: 'That one is already linked to another account here. Sign out, then sign in with it to use that account.',
    has_link: 'This account already has one of those linked. Unlink it first.',
    last_way: 'That’s the only way into this account. Add a password first.',
    slow_down: 'Too many tries. Wait a few minutes and try again.',
    mail_failed: 'The email couldn’t be sent right now. Try again soon, or use your recovery code.',
  } as Record<string, string>)[err] ?? (status ? 'Something went wrong. Try again in a moment.' : 'Couldn’t reach the server. Check your connection and try again.');

  // A labelled text field; `key` keeps focus on it across redraws.
  function field(label: string, type: string, key: string, auto: string, value = '', hint = '') {
    const id = `pf-${key}`;
    const l = el('label', 'lb-label', label);
    l.htmlFor = id;
    const input = el('input', 'lb-input');
    input.type = type;
    input.id = id;
    input.setAttribute('autocomplete', auto);
    input.spellcheck = false;
    input.value = value;
    input.dataset.fk = id;
    if (type === 'text') input.maxLength = 16;
    const parts: HTMLElement[] = [l, input];
    // a password can be shown while typing it, and hidden again
    if (type === 'password') {
      const show = el('button', 'mini lb-show', 'Show Password');
      show.type = 'button';
      show.dataset.fk = `${id}-show`;
      show.setAttribute('aria-pressed', 'false');
      show.onclick = () => {
        const shown = input.type === 'password';
        input.type = shown ? 'text' : 'password';
        show.textContent = shown ? 'Hide Password' : 'Show Password';
        show.setAttribute('aria-pressed', String(shown));
      };
      const row = el('div', 'lb-pw');
      row.append(input, show);
      parts[1] = row;
    }
    if (hint) {
      const h = el('small', 'lb-rules', hint);
      h.id = `${id}-hint`;
      input.setAttribute('aria-describedby', h.id);
      parts.push(h);
    }
    return { input, parts };
  }

  function linkBtn(text: string, key: string, go: () => void) {
    const b = el('button', 'lb-link', text);
    b.type = 'button';
    b.dataset.fk = key;
    b.onclick = go;
    return b;
  }

  // One form: its fields, a main button and a status line; `send` returns a message to show, or
  // nothing once it has moved on.
  function form(fields: HTMLElement[], label: string, key: string, send: (msg: HTMLElement) => Promise<string | void>, extra: HTMLElement[] = []) {
    const f = el('form', 'lb-join');
    const msg = el('p', 'lb-msg');
    msg.setAttribute('role', 'status');
    if (note) {
      msg.textContent = note;
      note = '';
    }
    const go = el('button', 'primary lb-go', label);
    go.type = 'submit';
    go.dataset.fk = key;
    f.onsubmit = async (e) => {
      e.preventDefault();
      if (!isOnline()) {
        if (await netNote('offline', 'Your account')) f.requestSubmit();
        return;
      }
      go.disabled = true;
      msg.textContent = 'One moment…';
      try {
        const out = await send(msg);
        if (out !== undefined) {
          msg.textContent = out;
          o.speak(out);
        }
      } catch {
        msg.textContent = said('', 0);
      }
      go.disabled = false;
    };
    f.append(...fields, go, msg, ...extra);
    return f;
  }

  // the player's name as typed, tidied the way the server tidies it
  const tidy = (v: string) => v.trim().replace(/\s+/g, ' ');

  async function signedIn(name: string, token: string, code?: string, isNew = false) {
    game.s.board = { name, token };
    devicePick = null;
    mode = 'signin';
    o.save();
    await o.cloud().signedIn(isNew);
    if (code) recovery = code;
    // a Google or Apple sign-in that was waiting for this account
    if (social) {
      const w = social;
      social = null;
      await link(w);
    }
    o.speak(code ? `Signed in as ${name}. Your recovery code is on screen: save it somewhere safe.` : `Signed in as ${name}.`);
    await submit(true);
    await loadAccount();
    render();
    (body.querySelector<HTMLElement>(code ? '[data-fk="pf-saved"]' : '[data-fk="pf-out"]'))?.focus();
  }

  // ---- Google and Apple

  async function startSocial(p: Provider) {
    if (!isOnline()) {
      if (await netNote('offline', 'Your account')) await startSocial(p);
      return;
    }
    try {
      const r = await call('oauth_begin', { body: { provider: p, back: Capacitor.isNativePlatform() ? 'app' : 'web' } });
      if (r.status !== 200) throw new Error(r.data.error);
      o.save();
      o.speak(`Opening ${PROVIDER_NAME[p]}.`);
      await beginSocial(p, r.data.url, r.data.secret);
    } catch (e) {
      tell(said(e instanceof Error ? e.message : '', isOnline() ? 1 : 0));
    }
  }

  // Shows a line in the Account section and reads it out.
  function tell(text: string, focus = '') {
    note = text;
    render();
    o.speak(text);
    if (focus) body.querySelector<HTMLElement>(`[data-fk="${focus}"]`)?.focus();
  }

  const finish = (w: NonNullable<typeof social>, more: Record<string, string> = {}) =>
    call('oauth_finish', { body: { code: w.code, secret: w.secret, device: deviceLabel(), ...more } });

  async function link(w: NonNullable<typeof social>) {
    const r = await finish(w, { token: game.s.board.token }).catch(() => ({ status: 0, data: {} as Record<string, string> }));
    if (r.status === 200) {
      await loadAccount();
      tell(`${PROVIDER_NAME[w.provider]} is linked. You can sign in with it from now on.`, 'pf-out');
    } else tell(said(r.data.error, r.status), 'pf-out');
  }

  // The player is back from Google or Apple.
  async function returned(r: Returned) {
    render();
    if (!dlg.open) dlg.showModal();
    await loadOffered();
    if ('error' in r) return tell(said(r.error, 1), `pf-${r.provider}`);
    if (game.s.board.token) return link(r);
    const a = await finish(r).catch(() => ({ status: 0, data: {} as Record<string, never> }));
    if (a.status === 200 && a.data.token) return void (await signedIn(a.data.name, a.data.token));
    if (a.status === 200 && a.data.new) {
      social = r;
      mode = 'username';
      render();
      o.speak(`Signed in with ${PROVIDER_NAME[r.provider]}. Pick a username to finish.`);
      body.querySelector<HTMLElement>('[data-fk="pf-name"]')?.focus();
      return;
    }
    if (a.status === 409 && a.data.error === 'devices') return askDevice((replace) => finish(r, { replace }), a.data.devices);
    tell(said(a.data.error, a.status), `pf-${r.provider}`);
  }

  function askDevice(send: (replace: string) => ReturnType<typeof call>, list: Device[]) {
    devicePick = { send, devices: list };
    render();
    body.querySelector<HTMLElement>('[data-fk="pf-pick-0"]')?.focus();
    o.speak('This account is already signed in on 2 devices. Sign one out to use this one.');
  }

  // The Continue with Google and Apple buttons, above the username and password.
  function socialRow(): HTMLElement[] {
    if (!offered.length || !socialWorks() || social) return [];
    const box = el('div', 'socials');
    for (const p of offered) box.append(socialButton(p, 'Continue with', () => void startSocial(p)));
    return [box, el('p', 'lb-or', 'or use a username and password')];
  }

  // Signed in: what the account can be signed in with besides its password.
  function linksList(): HTMLElement | null {
    const has = account?.linked ?? [];
    const all = (['google', 'apple'] as Provider[]).filter((p) => has.includes(p) || (offered.includes(p) && socialWorks()));
    if (!account || !all.length) return null;
    const box = el('div', 'lb-devices');
    box.append(el('h4', 'p-sub', 'Linked Sign-Ins'));
    for (const p of all) {
      const on = has.includes(p);
      const row = el('div', 'lb-device');
      row.append(el('span', 'lb-dev-name', PROVIDER_NAME[p]), el('small', 'lb-dev-when', on ? 'Linked' : 'Not linked'));
      const b = el('button', 'mini', on ? 'Unlink' : 'Link');
      b.type = 'button';
      b.dataset.fk = `pf-${p}`;
      b.setAttribute('aria-label', `${on ? 'Unlink' : 'Link'} ${PROVIDER_NAME[p]}`);
      b.onclick = async () => {
        if (!on) return void startSocial(p);
        b.disabled = true;
        const r = await call('oauth_unlink', { body: { token: game.s.board.token, provider: p } }).catch(() => ({ status: 0, data: {} as Record<string, never> }));
        if (r.status === 200) account!.linked = r.data.linked;
        tell(r.status === 200 ? `${PROVIDER_NAME[p]} is no longer linked.` : said(r.data.error, r.status), `pf-${p}`);
      };
      row.append(b);
      box.append(row);
    }
    return box;
  }

  function recoveryCard() {
    const card = el('div', 'lb-recovery');
    card.append(
      el('h4', '', 'Your Recovery Code'),
      el('p', 'lb-code', recovery!),
      el('p', 'hint', 'Copy it or write it down somewhere safe. If you forget your password, it lets you set a new one. It won’t be shown again.'),
    );
    const row = el('div', 'lb-btns even-grid even-fill');
    const copy = el('button', 'mini', 'Copy');
    copy.type = 'button';
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(recovery!);
        o.speak('Recovery code copied.');
        copy.textContent = 'Copied';
      } catch {
        o.speak('Couldn’t copy. Write the code down instead.');
      }
    };
    const ok = el('button', 'mini buy', 'I’ve Saved It');
    ok.type = 'button';
    ok.dataset.fk = 'pf-saved';
    ok.onclick = () => {
      recovery = null;
      render();
      body.querySelector<HTMLElement>('[data-fk="pf-out"]')?.focus();
    };
    row.append(copy, ok);
    card.append(row);
    return card;
  }

  function signedOutForms(): HTMLElement[] {
    const swap = (m: typeof mode, key: string) => () => {
      mode = m;
      render();
      body.querySelector<HTMLElement>(`[data-fk="${key}"]`)?.focus();
    };
    if (mode === 'username' && social) {
      const n = field('Username', 'text', 'name', 'username', draft.name, '3 to 16 letters, numbers, spaces or _. Shown on the leaderboards and can’t be changed. Rude names are refused.');
      n.input.oninput = () => (draft.name = n.input.value);
      const w = social;
      return [
        el('p', 'hint', `You’re signed in with ${PROVIDER_NAME[w.provider]}. Pick a username to finish. Other players see only that name.`),
        form(n.parts, 'Create Account', 'pf-create', async () => {
          const name = tidy(n.input.value);
          if (!/^[A-Za-z0-9_ ]{3,16}$/.test(name)) return said('bad_name', 400);
          if (rudeName(name)) return said('blocked_name', 400);
          const r = await finish(w, { name });
          if (r.status === 200 && r.data.token) {
            social = null;
            return void (await signedIn(r.data.name, r.data.token, undefined, true));
          }
          if (r.data.error === 'signin_expired') {
            social = null;
            mode = 'signin';
            tell(said('signin_expired', 401), `pf-${w.provider}`);
            return;
          }
          return said(r.data.error, r.status);
        }, [linkBtn('Already Have an Account? Link It', 'pf-to-signin', () => {
          note = `Sign in, and ${PROVIDER_NAME[w.provider]} will be linked to your account.`;
          swap('signin', 'pf-name')();
        }), linkBtn('Cancel', 'pf-social-cancel', () => {
          social = null;
          swap('signin', 'pf-name')();
        })]),
      ];
    }
    if (mode === 'create') {
      const n = field('Username', 'text', 'name', 'username', draft.name, '3 to 16 letters, numbers, spaces or _. Shown on the leaderboards and can’t be changed. Rude names are refused.');
      const p = field('Password', 'password', 'pw', 'new-password', '', 'At least 8 characters.');
      const m = field('Email', 'email', 'email', 'email', draft.email, 'Where we send a code if you forget your password. Never shown to other players.');
      n.input.oninput = () => (draft.name = n.input.value);
      m.input.oninput = () => (draft.email = m.input.value);
      return [
        el('p', 'hint', 'Make an account to save your game, play it on another device and join the leaderboards.'),
        ...socialRow(),
        form([...n.parts, ...p.parts, ...m.parts], 'Create Account', 'pf-create', async () => {
          const name = tidy(n.input.value);
          if (!/^[A-Za-z0-9_ ]{3,16}$/.test(name)) return said('bad_name', 400);
          if (rudeName(name)) return said('blocked_name', 400);
          if (p.input.value.length < 8) return said('bad_password', 400);
          if (!m.input.value.trim()) return said('no_email', 400);
          const r = await call('register', { body: { name, password: p.input.value, email: m.input.value.trim(), device: deviceLabel() } });
          if (r.status === 200 && r.data.token) return void (await signedIn(r.data.name, r.data.token, r.data.recovery, true));
          return said(r.data.error, r.status);
        }, [linkBtn('Have an Account? Sign In', 'pf-to-signin', swap('signin', 'pf-name'))]),
      ];
    }
    if (mode === 'forgot') {
      const n = field('Username', 'text', 'name', 'username', draft.name);
      n.input.oninput = () => (draft.name = n.input.value);
      return [
        el('p', 'hint', 'We’ll email a 6-digit code to the address on your account. No email on it? Use your recovery code instead.'),
        form(n.parts, 'Email Me a Code', 'pf-send', async () => {
          const name = tidy(n.input.value);
          if (!name) return 'Type your username first.';
          const r = await call('forgot', { body: { name } });
          if (r.status !== 200) return said(r.data.error, r.status);
          draft.name = name;
          mode = 'reset';
          note = 'If that account has an email, a code is on its way. It works for 15 minutes; check your spam folder too.';
          render();
          body.querySelector<HTMLElement>('[data-fk="pf-code"]')?.focus();
        }, [linkBtn('I Have a Recovery Code', 'pf-to-reset', swap('reset', 'pf-code')), linkBtn('Back to Sign In', 'pf-to-signin', swap('signin', 'pf-name'))]),
      ];
    }
    if (mode === 'reset') {
      const n = field('Username', 'text', 'name', 'username', draft.name);
      const c = field('Code', 'text', 'code', 'one-time-code', '', 'The 6-digit code from your email, or your recovery code.');
      c.input.maxLength = 20;
      const p = field('New Password', 'password', 'pw', 'new-password', '', 'At least 8 characters.');
      n.input.oninput = () => (draft.name = n.input.value);
      return [form([...n.parts, ...c.parts, ...p.parts], 'Set New Password', 'pf-reset', async () => {
        const name = tidy(n.input.value);
        if (!name || !c.input.value.trim()) return 'Type your username and the code.';
        if (p.input.value.length < 8) return said('bad_password', 400);
        const r = await call('reset', { body: { name, code: c.input.value, password: p.input.value, device: deviceLabel() } });
        if (r.status === 200 && r.data.token) return void (await signedIn(r.data.name, r.data.token, r.data.recovery));
        return said(r.data.error, r.status);
      }, [linkBtn('Email Me a New Code', 'pf-to-forgot', swap('forgot', 'pf-name')), linkBtn('Back to Sign In', 'pf-to-signin', swap('signin', 'pf-name'))])];
    }
    const n = field('Username', 'text', 'name', 'username', draft.name);
    const p = field('Password', 'password', 'pw', 'current-password');
    n.input.oninput = () => (draft.name = n.input.value);
    const out: HTMLElement[] = [
      el('p', 'hint', 'Sign in to load your saved game, keep it saved as you play and join the leaderboards.'),
      ...socialRow(),
      form([...n.parts, ...p.parts], 'Sign In', 'pf-signin', async () => {
        const name = tidy(n.input.value);
        if (!name || !p.input.value) return 'Type your username and password.';
        const r = await call('login', { body: { name, password: p.input.value, device: deviceLabel() } });
        if (r.status === 200 && r.data.token) return void (await signedIn(r.data.name, r.data.token));
        if (r.status === 409 && r.data.error === 'devices') {
          const password = p.input.value;
          askDevice((replace) => call('login', { body: { name, password, device: deviceLabel(), replace } }), r.data.devices);
          return;
        }
        return said(r.data.error, r.status);
      }, [linkBtn('Forgot Your Password?', 'pf-to-forgot', swap('forgot', 'pf-name')), linkBtn('New Here? Create an Account', 'pf-to-create', swap('create', 'pf-name'))]),
    ];
    if (devicePick) out.splice(1, 0, devicePicker());
    return out;
  }

  // Signing in with two devices already on the account: pick one to sign out.
  function devicePicker() {
    const box = el('div', 'lb-devices pick');
    box.append(el('h4', 'p-sub', 'Two Devices Already Signed In'), el('p', 'hint', 'An account can be signed in on 2 devices. Sign one out to use this one. Its last saved game stays on your account.'));
    const msg = el('p', 'lb-msg');
    msg.setAttribute('role', 'status');
    devicePick!.devices.forEach((d, i) => {
      const row = el('div', 'lb-device');
      row.append(el('span', 'lb-dev-name', d.device), el('small', 'lb-dev-when', `Last used ${ago(d.lastSeen)}`));
      const b = el('button', 'mini', 'Sign Out');
      b.type = 'button';
      b.dataset.fk = `pf-pick-${i}`;
      b.setAttribute('aria-label', `Sign out the ${d.device}, last used ${ago(d.lastSeen)}, and sign in here`);
      b.onclick = async () => {
        const pick = devicePick!;
        b.disabled = true;
        msg.textContent = 'One moment…';
        try {
          const r = await pick.send(d.id);
          if (r.status === 200 && r.data.token) return void (await signedIn(r.data.name, r.data.token));
          msg.textContent = said(r.data.error, r.status);
        } catch {
          msg.textContent = said('', 0);
        }
        b.disabled = false;
        o.speak(msg.textContent ?? '');
      };
      row.append(b);
      box.append(row);
    });
    const cancel = linkBtn('Cancel', 'pf-pick-cancel', () => {
      devicePick = null;
      render();
      body.querySelector<HTMLElement>('[data-fk="pf-signin"]')?.focus();
    });
    box.append(msg, cancel);
    return box;
  }

  // The account's devices, with Sign Out for the other one.
  function devicesList() {
    const box = el('div', 'lb-devices');
    box.append(el('h4', 'p-sub', `Your Devices (${devices!.length} of 2)`));
    for (const d of devices!) {
      const row = el('div', 'lb-device');
      row.append(el('span', 'lb-dev-name', d.device), el('small', 'lb-dev-when', d.this ? 'This device' : `Last used ${ago(d.lastSeen)}`));
      if (!d.this) {
        const b = el('button', 'mini', 'Sign Out');
        b.type = 'button';
        b.dataset.fk = `pf-drop-${d.id}`;
        b.setAttribute('aria-label', `Sign out the ${d.device}`);
        b.onclick = async () => {
          b.disabled = true;
          const r = await call('drop_device', { body: { token: game.s.board.token, id: d.id } }).catch(() => null);
          if (r?.status === 200) {
            devices = r.data.devices;
            o.speak(`${d.device} signed out.`);
            render();
            body.querySelector<HTMLElement>('[data-fk="pf-out"]')?.focus();
          } else {
            b.disabled = false;
            o.speak(said(r?.data?.error ?? '', r?.status ?? 0));
          }
        };
        row.append(b);
      }
      box.append(row);
    }
    return box;
  }

  function accountSection() {
    const sec = el('section', 'p-sec');
    sec.append(el('h3', 'p-title', 'Account'));
    if (recovery) sec.append(recoveryCard());
    const b = game.s.board;
    if (!b.token) {
      sec.append(...signedOutForms());
      if (game.s.devUsed) sec.append(el('p', 'hint', 'This save was changed with developer tools, so its scores aren’t posted.'));
      return sec;
    }
    const who = el('div', 'lb-who-row');
    who.append(el('p', 'lb-who', `Signed in as ${b.name}`));
    const out = el('button', 'mini', 'Sign Out');
    out.type = 'button';
    out.dataset.fk = 'pf-out';
    out.onclick = async () => {
      const token = b.token;
      out.disabled = true;
      await o.cloud().signingOut();
      signedOut();
      o.speak('Signed out.');
      render();
      body.querySelector<HTMLElement>('[data-fk="pf-name"]')?.focus();
      call('logout', { body: { token } }).catch(() => {});
    };
    who.append(out);
    sec.append(who);
    const saved = el('p', 'hint lb-saved', o.cloud().status());
    sec.append(saved);
    if (devices) sec.append(devicesList());
    if (game.s.devUsed) sec.append(el('p', 'hint', 'This save was changed with developer tools, so its scores aren’t posted.'));
    const links = linksList();
    if (links) sec.append(links);
    if (note) {
      const m = el('p', 'lb-msg', note);
      m.setAttribute('role', 'status');
      sec.append(m);
      note = '';
    }
    const viaLink = !!account?.linked?.length;
    if (account && !account.hasPassword && viaLink && !passwordOpen) {
      sec.append(linkBtn('Add a Password', 'pf-to-pw', () => {
        passwordOpen = true;
        render();
        body.querySelector<HTMLElement>('[data-fk="pf-pw"]')?.focus();
      }));
    } else if (account && !account.hasPassword) {
      const p = field('Password', 'password', 'pw', 'new-password', '', 'At least 8 characters.');
      const m = field('Email', 'email', 'email', 'email', draft.email, 'Where we send a code if you forget your password. Never shown to other players.');
      m.input.oninput = () => (draft.email = m.input.value);
      sec.append(el('h4', 'p-sub', 'Set a Password'), el('p', 'hint', viaLink ? 'With a password you can also sign in with your username.' : 'Your name isn’t protected yet. Set a password so it stays yours and you can sign in on another phone.'),
        form([...p.parts, ...m.parts], 'Save Password', 'pf-setpw', async () => {
          if (p.input.value.length < 8) return said('bad_password', 400);
          if (!m.input.value.trim()) return said('no_email', 400);
          const r = await call('set_password', { body: { token: b.token, password: p.input.value, email: m.input.value.trim() } });
          if (r.status === 200 && r.data.recovery) return void (await signedIn(b.name, b.token, r.data.recovery));
          return said(r.data.error, r.status);
        }));
    } else if (account && !account.hasEmail && !emailOpen) {
      sec.append(linkBtn('Add an Email for Password Resets', 'pf-to-email', () => {
        emailOpen = true;
        render();
        body.querySelector<HTMLElement>('[data-fk="pf-email"]')?.focus();
      }));
    } else if (account && !account.hasEmail) {
      const m = field('Email', 'email', 'email', 'email', draft.email);
      const p = field('Your Password', 'password', 'pw', 'current-password');
      m.input.oninput = () => (draft.email = m.input.value);
      sec.append(el('h4', 'p-sub', 'Add an Email'), el('p', 'hint', 'With an email on your account, a forgotten password can be reset by email.'),
        form([...m.parts, ...p.parts], 'Save Email', 'pf-email', async () => {
          if (!m.input.value.trim()) return said('no_email', 400);
          const r = await call('set_email', { body: { token: b.token, email: m.input.value.trim(), password: p.input.value } });
          if (r.status === 200) {
            account!.hasEmail = true;
            o.speak('Email saved.');
            render();
            return;
          }
          return said(r.data.error, r.status);
        }));
    }
    sec.append(deleteAccount());
    return sec;
  }

  // Deleting the account: a second tap within a few seconds confirms. The name, password, email,
  // every leaderboard score and the saved game go from the server for good; the game on this
  // phone is kept.
  let deleteArmed = 0;
  function deleteAccount() {
    const wrap = el('div', 'p-delete');
    const armed = Date.now() - deleteArmed < 5000;
    const btn = el('button', 'lb-link danger', armed ? 'Tap Again to Delete Your Account' : 'Delete Account');
    btn.type = 'button';
    btn.dataset.fk = 'pf-delete';
    const status = el('p', 'lb-error');
    status.setAttribute('role', 'alert');
    btn.onclick = async () => {
      const b = game.s.board;
      if (Date.now() - deleteArmed >= 5000) {
        deleteArmed = Date.now();
        o.speak(`Tap again to delete ${b.name} for good: its password, email, linked sign-ins, leaderboard scores and the game saved to it. Your game on this phone stays. This can't be undone.`);
        render();
        body.querySelector<HTMLElement>('[data-fk="pf-delete"]')?.focus();
        setTimeout(() => { if (deleteArmed && Date.now() - deleteArmed >= 5000) { deleteArmed = 0; render(); } }, 5100);
        return;
      }
      deleteArmed = 0;
      const r = await call('delete', { body: { token: b.token } }).catch(() => ({ status: 0, data: {} as Record<string, string> }));
      if (r.status === 200 || r.status === 401) {
        signedOut();
        o.speak('Account deleted.');
        render();
        body.querySelector<HTMLElement>('[data-fk="pf-name"]')?.focus();
        return;
      }
      status.textContent = said(r.data?.error ?? '', r.status);
    };
    wrap.append(btn, el('small', 'hint', 'Removes your name, password, email, linked sign-ins, your scores on the leaderboards and the game saved to your account. Your game on this phone stays.'), status);
    return wrap;
  }

  // Playtime as hours and minutes.
  const played = (sec: number) => {
    const m = Math.floor(sec / 60);
    return m < 60 ? `${m}m` : m % 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${Math.floor(m / 60)}h`;
  };

  function statsSection() {
    const s = game.s;
    const sec = el('section', 'p-sec');
    sec.append(el('h3', 'p-title', 'Your Stats'));
    const best = game.ownedWeapons().sort((a, b) => wTier(b) - wTier(a))[0];
    const power = game.fleetDamage().total;
    const rows: [string, string, string][] = [
      ['Playtime', played(s.playSeconds), sayDuration(s.playSeconds)],
      ['Power Level', fmt(power), `${say(power)}, your fleet's damage a second`],
      ['Furthest Sector', fmt(s.maxSector), say(s.maxSector)],
      ['Coins Earned', fmt(s.totalEarned), say(s.totalEarned)],
      ['Strongest Weapon', best === undefined ? 'None' : weaponName(best), best === undefined ? 'none' : weaponName(best)],
      ['Crops Harvested', fmt(stats().crops), say(stats().crops)],
    ];
    const dl = el('dl', 'p-stats even-grid even-fill');
    for (const [k, v, spoken] of rows) {
      const row = el('div', 'p-stat');
      const dd = el('dd', '', v);
      dd.setAttribute('aria-label', spoken);
      row.append(el('dt', '', k), dd);
      dl.append(row);
    }
    sec.append(dl);
    if (game.s.board.token && account) {
      sec.append(el('h4', 'p-sub', 'Leaderboard Placings'));
      const ul = el('ul', 'p-places');
      for (const b of BOARDS) {
        const r = account.ranks[b.id];
        const li = el('li', 'p-place');
        li.append(el('span', '', b.title), el('b', '', r?.rank ? `#${r.rank} of ${r.players}` : 'Not ranked yet'));
        ul.append(li);
      }
      sec.append(ul);
    }
    return sec;
  }

  function tabs() {
    const t = el('div', 'tabs small lb-tabs');
    t.setAttribute('role', 'tablist');
    for (const b of BOARDS) {
      const k = el('button', 'tab', b.tab);
      k.type = 'button';
      k.setAttribute('role', 'tab');
      k.setAttribute('aria-label', b.title);
      k.setAttribute('aria-selected', String(board === b.id));
      k.onclick = () => {
        board = b.id;
        card = null;
        const holder = body.querySelector<HTMLElement>('.lb-holder');
        t.querySelectorAll('.tab').forEach((x) => x.setAttribute('aria-selected', String(x === k)));
        if (holder) list(holder);
      };
      t.append(k);
    }
    return t;
  }

  // A row is a button: it opens that player's colony card above the list.
  function rowEl(r: Row, b: (typeof BOARDS)[number], me: boolean, holder?: HTMLElement) {
    const li = el('li', 'lb-row' + (me ? ' me' : ''));
    const name = el('span', 'lb-name', r.name);
    if (r.colony) name.append(el('small', '', r.colony));
    const val = weekly && WEEKLY.includes(b.id) ? `+${fmt(r.value)}` : b.unit(r.value);
    const said = `${r.rank ? `Rank ${r.rank}` : 'Not ranked yet'}, ${r.name}${me ? ' (you)' : ''}${r.colony ? `, ${r.colony}` : ''}, ${b.spoken(r.value)}${weekly && WEEKLY.includes(b.id) ? ' this week' : ''}`;
    if (!holder) {
      li.append(el('span', 'lb-rank', r.rank ? `#${r.rank}` : '–'), name, el('span', 'lb-val', val));
      li.setAttribute('aria-label', said);
      return li;
    }
    const open = el('button', 'lb-open');
    open.type = 'button';
    open.append(el('span', 'lb-rank', r.rank ? `#${r.rank}` : '–'), name, el('span', 'lb-val', val));
    open.setAttribute('aria-label', `${said}. Show colony card`);
    open.onclick = () => showCard(r.name, holder);
    li.classList.add('has-open');
    li.append(open);
    return li;
  }

  async function showCard(name: string, holder: HTMLElement) {
    card = 'loading';
    list(holder);
    try {
      const r = await call('card', { query: { name } });
      card = r.status === 200 ? (r.data as Card) : 'failed';
    } catch {
      card = 'failed';
    }
    await list(holder);
    holder.querySelector<HTMLElement>('.lb-card h4')?.focus();
  }

  function cardEl(holder: HTMLElement): HTMLElement | null {
    if (!card) return null;
    const box = el('div', 'lb-card');
    if (card === 'loading') box.append(el('p', 'hint', 'Loading the colony card…'));
    else if (card === 'failed') box.append(el('p', 'lb-error', 'Couldn’t load that colony card.'));
    else {
      const c = card;
      const h = el('h4', '', c.colony);
      h.tabIndex = -1;
      box.append(h, el('p', 'hint', `${c.name} · playing since ${new Date(c.since * 1000).toLocaleDateString(undefined, { year: 'numeric', month: 'long' })}`));
      const dl = el('dl', 'p-stats');
      const stages = ['No Command Center yet', 'Command Post', 'Fortified Command', 'Shield Citadel'];
      const rows: [string, string][] = [
        ['Furthest Sector', fmt(c.sector)],
        ['Command Center', c.built ? stages[c.stage] ?? stages[1] : stages[0]],
        ['Fortitude', `Level ${c.fort}`],
        ['Greenhouse', `Level ${c.green}`],
        ['Civilization', `Level ${c.civ}`],
        ['Raids Won', fmt(c.won)],
      ];
      for (const [k, v] of rows) {
        const row = el('div', 'p-stat');
        row.append(el('dt', '', k), el('dd', '', v));
        dl.append(row);
      }
      box.append(dl);
      if (c.safe) box.append(el('p', 'hint', 'Its fleet was beaten lately, so raiders are leaving it alone for now.'));
    }
    const close = el('button', 'mini', 'Close Card');
    close.type = 'button';
    close.onclick = () => {
      card = null;
      list(holder);
    };
    box.append(close);
    return box;
  }

  async function list(holder: HTMLElement) {
    const b = BOARDS.find((x) => x.id === board)!;
    const week = weekly && WEEKLY.includes(board);
    // All Time or This Week, on the boards that keep both
    const pick = el('div', 'tabs small lb-span');
    if (WEEKLY.includes(board)) {
      pick.setAttribute('role', 'tablist');
      for (const [label, on] of [['All Time', false], ['This Week', true]] as const) {
        const k = el('button', 'tab', label);
        k.type = 'button';
        k.setAttribute('role', 'tab');
        k.setAttribute('aria-selected', String(weekly === on));
        k.onclick = () => {
          weekly = on;
          list(holder);
        };
        pick.append(k);
      }
    }
    const lead = [...(WEEKLY.includes(board) ? [pick] : []), ...(cardEl(holder) ? [cardEl(holder)!] : [])];
    holder.replaceChildren(...lead, el('p', 'hint lb-wait', 'Loading…'));
    try {
      const r = await call('top', { query: { board, ...(week ? { week: '1' } : {}), ...(game.s.board.token ? { token: game.s.board.token } : {}) } });
      if (r.status !== 200 || !Array.isArray(r.data.rows)) throw new Error(String(r.status));
      if (board !== b.id) return;
      const rows = r.data.rows as Row[];
      const me = r.data.me as Row | null;
      const out: Node[] = [...lead];
      // your own row on top when you're outside the top list
      if (me && !rows.some((x) => x.name === me.name)) {
        const mine = el('div', 'lb-you');
        mine.append(el('h4', '', 'You'), rowEl(me, b, true));
        out.push(mine);
      }
      if (!rows.length) out.push(el('p', 'hint', week ? 'Nothing on this board yet this week. Be the first!' : 'No scores here yet. Be the first!'));
      else {
        out.push(el('h4', 'lb-head', `Top ${rows.length === 1 ? 'Player' : `${rows.length} Players`}`));
        const ol = el('ol', 'lb-list');
        ol.setAttribute('aria-label', `${b.title}, top ${rows.length} of ${r.data.players} players`);
        for (const row of rows) ol.append(rowEl(row, b, !!me && row.name === me.name, holder));
        out.push(ol);
      }
      holder.replaceChildren(...out);
    } catch {
      const p = el('p', 'lb-error', 'Couldn’t load the leaderboard. Check your connection and try again.');
      const again = el('button', 'mini', 'Try Again');
      again.type = 'button';
      again.onclick = () => list(holder);
      holder.replaceChildren(...lead, p, again);
    }
  }

  function render() {
    const holder = el('div', 'lb-holder');
    // offline: say so up top; the stats still show, the account and boards wait for a connection
    const off = isOnline() ? [] : [el('p', 'lb-offline', 'You’re offline. Your stats are below; signing in and the leaderboards need a connection.')];
    const boards = el('section', 'p-sec');
    boards.append(el('h3', 'p-title', 'Leaderboards'), tabs(), holder);
    body.replaceChildren(...off, accountSection(), statsSection(), boards);
    list(holder);
  }

  dlg.querySelector('.sheet-close')!.addEventListener('click', () => closePopup(dlg));
  // the offline line comes and goes with the connection while the screen is open
  for (const ev of ['online', 'offline']) addEventListener(ev, () => {
    if (dlg.open && !body.querySelector('input:focus')) render();
  });
  setInterval(() => submit(), 60 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') submit(true);
  });

  // the ways to sign in, asked for once the server can be reached
  async function loadOffered() {
    if (offered.length) return;
    const r = await call('providers').catch(() => null);
    if (r?.status !== 200 || !Array.isArray(r.data.providers)) return;
    offered = r.data.providers.filter((p: string) => p in PROVIDER_NAME);
    if (offered.length && dlg.open && !body.querySelector('input:focus')) render();
  }

  return {
    // starts listening for players coming back from Google or Apple
    watch: () => watchSocial((r) => void returned(r)),
    async open() {
      render();
      dlg.showModal();
      void loadOffered();
      if (game.s.board.token) {
        await submit(true);
        await loadAccount();
        if (dlg.open) render();
      }
    },
    // the server doesn't know this device's key (signed out from the other device, or a
    // password reset)
    lost() {
      signedOut('This device was signed out of your account. Sign in again to keep your game saved to it.');
      if (dlg.open) render();
    },
  };
}
