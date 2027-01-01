// ?debug on the address shows errors on screen; loaded first so it catches everything
import { noteError } from './debugnote';
// stand-ins for drawing calls older phones lack; loaded before anything draws
import './polyfills';
import './deskzoom';
// fonts ship with the game so it works offline
import '@fontsource/fredoka/latin-500.css';
import '@fontsource/fredoka/latin-600.css';
import '@fontsource/fredoka/latin-700.css';
import '@fontsource/orbitron/latin-800.css';
import './fonts.css';
import { ASTEROID_TYPES, DUEL, TACTICS, DREAD, BALANCE, JOURNEY, PILOTS, VILLAGERS, GOLDEN, LANDMARKS, BOOSTS, BoostKind, MULTIPLIERS, COLONY, COMETS, DAILY, PARTS, RARITY, REGIONS, REGION_UNLOCK, TIERS, regionHasComets, UPGRADES, UpgradeId, WEAK_SPOT, weaponName } from './balance';
import { runSoon, sweepCopies } from './canvasCache';
import { addCleaner, onLoadLevel, sweepFrame, sweepPause, sweepStats } from './sweeper';
import { perfFrame, perfPause, perfSource } from './perflog';
import { startLaunchShow } from './launchShow';
import { weaponWarmups } from './weaponArt';
import { makePilotPortrait, portraitWarmups } from './pilotPortrait';
import { regionPreview } from './regionArt';
import { fmt, say, money, sayMoney, setExactMoney, shortSpan, saySpan } from './format';
import { Game, GameEvent, SaveData, Settings, freshSave, normalizeSave } from './game';
import { initMenus } from './menus';
import { PlayLog } from './playlog';
import { initDevPanel } from './devpanel';
import { endAds, showRewarded, startBanner } from './ads';
import { initNet, needsNet, netNote } from './net';
import { initLeaderboard } from './leaderboard';
import { initCloud, type Cloud } from './cloud';
import { initColony } from './colony';
import { Homestead } from './homestead';
import { PIC, dailyText, dayDot, dayIcon, initStations, withCoin } from './stations';
import type { ToastPart } from './toastPart';
import { warp } from './warp';
import { watchForUpdates } from './update';
import { initNotify } from './notify';
import { Capacitor } from '@capacitor/core';
import { initShop } from './shop';
import { partName, partRarity, setPartLetters } from './partArt';
import { Renderer } from './render';
import * as sfx from './audio';
import * as music from './music';
import { Jukebox } from './jukebox';
import { songsUnlocked } from './tracks';
import { initTips } from './tips';
import { initCommand, type Command } from './command';
import { initDuel } from './duel';
import { initTutorial } from './tutorial';
import { closePopup, initPopups } from './popups';
import { initLitWallet } from './litWallet';
import { liveCrystals } from './eonIcon';
import { initBackButton } from './backButton';
import { tidyWrapping } from './keepTogether';
import { evenGrids } from './evenGrid';

// Text size setting: the root text size as a share of the normal one.
const TEXT_SCALE = { normal: 1, large: 1.15, xlarge: 1.3 } as const;
// Spoken update pace setting: how far apart the game's own announcements are spaced, as a
// share of the normal gap (1.4 seconds plus a little per letter).
const SPEECH_GAP = { relaxed: 1.6, normal: 1, quick: 0.6 } as const;
// Sound captions setting: a short on-screen note for alert sounds. Screen readers already hear
// these moments through spoken updates, so the note itself stays silent to them.
const CAPTION_MS = 2600;
let captionTimer = 0;
function caption(text: string) {
  if (!game.s.settings.captions || !inOrbit()) return;
  const c = $('caption');
  c.textContent = text;
  c.hidden = false;
  window.clearTimeout(captionTimer);
  captionTimer = window.setTimeout(() => (c.hidden = true), CAPTION_MS);
}
const SAVE_KEY = 'orbit-homestead-save';
// the game saved to the player's account, set up once the screens are
let cloud: Cloud | undefined;
// true when this device had a save before the game opened
const hadSave = (() => { try { return !!localStorage.getItem(SAVE_KEY); } catch { return false; } })();
declare const __APP_VERSION__: string;
declare const __BUILD_NUMBER__: number;
// true in the builds that go to the stores (vite --mode store)
declare const __STORE__: boolean;
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------- saving
// A save that can't be read is copied here before the new game's autosave replaces it, so it
// can still be recovered by hand.
const UNREADABLE_KEY = 'orbit-homestead-save-unreadable';
function load(): SaveData {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(SAVE_KEY);
    if (raw) return normalizeSave(JSON.parse(raw) as Partial<SaveData>);
  } catch (e) {
    // A missing save starts a new game; an unreadable one too, after it is set aside
    console.error('Save could not be read', e);
    try {
      if (raw) localStorage.setItem(UNREADABLE_KEY, raw);
    } catch { /* storage full or unavailable */ }
  }
  return freshSave();
}

function save() {
  if (takeNewerRun()) return;
  // never moves back, so a clock set ahead and back again can't pay the same hours twice
  game.s.lastSeen = Math.max(game.s.lastSeen, Date.now());
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(game.s));
    cloud?.saved();
  } catch {
    // Storage can be unavailable in private browsing; the game still runs.
  }
}

// Another copy of the game open on this device (a second tab or window) started over or loaded
// a save. This copy takes up that run instead of writing its own older one over it.
function takeNewerRun(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    const stored = raw ? (JSON.parse(raw) as Partial<SaveData>) : null;
    if (!stored?.run || stored.run <= game.s.run) return false;
    game.loadSave(normalizeSave(stored), false);
    return true;
  } catch {
    return false;
  }
}

// ---------- spoken updates
// One polite live region, with spacing so screen readers aren't flooded.
class Announcer {
  private queue: string[] = [];
  private busyUntil = 0;
  constructor(private el: HTMLElement) {
    setInterval(() => this.pump(), 200);
  }
  say(text: string, minor = false) {
    const level = game.s.settings.speech;
    if (level === 'off' || (minor && level !== 'all')) return;
    if (minor && this.queue.length > 1) return;
    this.queue.push(text);
    if (this.queue.length > 4) this.queue.shift();
  }
  // Speaks straight away, ahead of anything waiting, for answers the player asked for.
  now(text: string) {
    this.queue = [];
    this.busyUntil = 0;
    this.queue.push(text);
    this.pump();
  }
  private pump() {
    if (!this.queue.length || performance.now() < this.busyUntil) return;
    const text = this.queue.shift()!;
    this.el.textContent = '';
    setTimeout(() => (this.el.textContent = text), 60);
    this.busyUntil = performance.now() + (1400 + text.length * 25) * SPEECH_GAP[game.s.settings.speechPace];
  }
}

function buzz(ms: number | number[]) {
  if (game.s.settings.haptics && 'vibrate' in navigator) navigator.vibrate(ms);
}

// The fleet keeps mining while you're in the colony; its sounds and buzzes stay out there.
function inOrbit() {
  return !document.getElementById('app')?.classList.contains('in-colony');
}

// ---------- setup
const game = new Game(load());
// time away is read before anything at start-up can save (a save stamps lastSeen as now)
const awayAtStart = (Date.now() - game.s.lastSeen) / 1000;
// The scene leaves room for the HUD at the top and the upgrade cards at the bottom.
// How far the upgrade panel is slid down right now (the cards button tucks the cards away).
// Layout that must not move with it measures from where the panel rests with the cards out.
function cardsShift(): number {
  const t = getComputedStyle(document.querySelector<HTMLElement>('.upgrades')!).transform;
  return t && t !== 'none' ? new DOMMatrixReadOnly(t).m42 : 0;
}
// the gap kept between the fleet's exhaust and the cards button
const CARDS_BTN_CLEAR = 6;
// How far the player's fleet rests over a fight's row of effects, its shield's foot included, and
// the tighter gap on a screen shorter than `short`.
const DUEL_FLOOR = { gap: 56, tight: 47, short: 660 };
const renderer = new Renderer($('space'), game, () => {
  const app = $('app').getBoundingClientRect();
  // in a duel the field runs between the duel's own two bars
  const dueling = !$('duel').hidden;
  const hud = document.querySelector(dueling ? '.duel-top' : '.hud')!.getBoundingClientRect();
  const cards = document.querySelector(dueling ? '.duel-bottom' : '.upgrades')!.getBoundingClientRect();
  const top = hud.bottom - app.top + (dueling ? 10 : 30);
  if (dueling) {
    const floor = cards.top - app.top - (app.height < DUEL_FLOOR.short ? DUEL_FLOOR.tight : DUEL_FLOOR.gap);
    return { top, bottom: floor, floor };
  }
  // the fleet, exhaust included, stops above the cards button over the x1 / x10 / Max row, or over
  // the bottom of the screen once every upgrade is maxed and the button is gone
  const button = $('cards-toggle');
  const handle = (button.hidden ? cards.top : button.getBoundingClientRect().top) - CARDS_BTN_CLEAR;
  // The panel slides when the cards are tucked or brought back. The floor is where it will come
  // to rest, not where it is mid-slide, so the fleet moves along with the cards.
  const rest = Math.min(cards.top, handle) - cardsShift();
  const tucked = document.querySelector('.upgrades')!.classList.contains('tucked');
  const down = tucked ? parseFloat($('app').style.getPropertyValue('--tuck')) || 0 : 0;
  // the asteroid's field stays where it is with the cards tucked away; only the fleet gets the room
  // slide: where the floor is this instant, part-way through the slide
  return { top, bottom: rest - app.top, floor: rest + down - app.top, slide: Math.min(cards.top, handle) - app.top };
});
// the sky of the region the save is in
renderer.setRegion(game.s.region);
const announcer = new Announcer($('announcer'));
// the orbit soundtrack and its little player under the gear and Eco button
const jukebox = new Jukebox({
  unlocked: () => songsUnlocked((i) => game.regionOpen(i)),
  state: () => game.s.settings,
  save: () => save(),
  say: (text) => announcer.say(text),
});
// Dropped Eon Crystals fly into the crystal counter, which pops and chimes as they land. The
// counter's position is measured at most twice a second, and a burst of landings pops and
// chimes at most every 90 ms, so a big drop doesn't force the page to re-measure every frame.
let crystalAt = { x: 0, y: 0 };
let crystalAtWhen = -1e9;
renderer.crystalTarget = () => {
  const now = performance.now();
  if (now - crystalAtWhen > 500) {
    const app = $('app').getBoundingClientRect();
    const icon = $('crystals').parentElement!.querySelector('svg')!.getBoundingClientRect();
    crystalAt = { x: icon.left - app.left + icon.width / 2, y: icon.top - app.top + icon.height / 2 };
    crystalAtWhen = now;
  }
  return crystalAt;
};
let crystalPopAt = 0;
renderer.onCrystalLanded = () => {
  const now = performance.now();
  if (now - crystalPopAt < 90) return;
  crystalPopAt = now;
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
    $('crystals').parentElement!.animate([{ transform: 'none' }, { transform: 'scale(1.12)', offset: 0.4 }, { transform: 'none' }], { duration: 300, easing: 'ease-out' });
  }
  sfx.sfxCrystal();
};
const log = new PlayLog(game);
// every logged game event also counts towards the Command Center's daily orders
const logEvent = log.event.bind(log);
log.event = (k, data) => {
  logEvent(k, data);
  command?.note(k, data);
};
let bossStartedAt = 0;

// levels bought per tap on an upgrade card (0 buys as many as you can afford), kept in settings
let buyAmount: number = [1, 10, 0].includes(game.s.settings.buyAmount) ? game.s.settings.buyAmount : 1;

const effectText: Record<UpgradeId, (lvl: number) => { short: string; spoken: string }> = {
  power: (lvl) => {
    const d = game.shipVolley({ power: lvl });
    return { short: `${fmt(d)} damage a shot`, spoken: `${say(d)} damage a shot` };
  },
  rate: (lvl) => {
    const r = game.shipRate({ rate: lvl });
    const t = r.toFixed(2).replace(/\.?0+$/, '');
    const unit = t === '1' ? 'shot' : 'shots';
    return { short: `${t} ${unit} a second`, spoken: `${t} ${unit} a second` };
  },
  cargo: (lvl) => {
    const m = Math.pow(game.def('cargo').effect, lvl);
    const pct = Math.round((m - 1) * 100);
    return { short: `+${fmt(pct)}% coins`, spoken: `plus ${say(pct)} percent coins` };
  },
};

// ---------- upgrade cards
const CARD_ICON: Record<UpgradeId, string> = { power: 'i-bolt', rate: 'i-hangar', cargo: 'i-coin' };
const CARD_NAME: Record<UpgradeId, string> = { power: 'Laser', rate: 'Fire Rate', cargo: 'Cargo' };
const cardValue: Record<UpgradeId, (lvl: number) => string> = {
  power: (lvl) => fmt(game.shipVolley({ power: lvl })),
  rate: (lvl) => game.shipRate({ rate: lvl }).toFixed(2).replace(/\.?0+$/, '') + '/s',
  // x1.07 while small, then x1.27B: the same short form as every other big number
  cargo: (lvl) => {
    const m = Math.pow(game.def('cargo').effect, lvl);
    return 'x' + (m < 1000 ? (Math.round(m * 100) / 100).toString() : fmt(m));
  },
};

const upgradeButtons = new Map<UpgradeId, HTMLButtonElement>();
for (const def of UPGRADES) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'card';
  b.innerHTML = `<span class="c-icon" aria-hidden="true"><svg><use href="#${CARD_ICON[def.id]}"/></svg></span>`
    + `<span class="c-lvl" aria-hidden="true"></span><span class="c-name" aria-hidden="true"></span>`
    + `<span class="c-val" aria-hidden="true"></span><span class="c-next" aria-hidden="true"></span>`
    + `<span class="c-cost" aria-hidden="true"></span>`;
  b.addEventListener('click', () => {
    if (sendingOff.has(def.id)) return;
    sfx.unlockAudio();
    if (game.buy(def.id, buyAmount === 0 ? Infinity : buyAmount)) {
      tutorial.on('buy');
      sfx.sfxUpgrade();
      buzz(15);
      b.classList.remove('bought');
      void b.offsetWidth;
      b.classList.add('bought');
    } else {
      sfx.sfxDenied();
      const q = game.quote(def.id, buyAmount === 0 ? Infinity : buyAmount);
      if (q.count === 0) announcer.say(`${def.name} is maxed.`);
      else announcer.say(`Not enough coins. You need ${sayMoney(q.total - game.s.credits)} more.`);
    }
    const wasShown = !b.hidden;
    if (wasShown && game.quote(def.id, Infinity).count === 0) sendingOff.add(def.id);
    refreshUpgrades(true);
    // a maxed card leaves the row; focus moves to the next card still there
    if (sendingOff.has(def.id)) {
      announcer.say(`${def.name} is maxed. Its card is put away to give the others more room.`);
      sfx.sfxMaxed();
      buzz([20, 40, 20, 40, 60]);
      sendOff(def.id, b);
    }
  });
  $('upgrade-list').appendChild(b);
  upgradeButtons.set(def.id, b);
}

// Shrinks an element's text until it fits max pixels wide (down to min rem). The width is the
// text's own, so it works for blocks that fill the card as well as for snug labels.
function fitText(el: HTMLElement, max: number, base: number, min: number) {
  el.style.fontSize = '';
  const range = document.createRange();
  range.selectNodeContents(el);
  const wide = () => Math.max(el.scrollWidth > el.clientWidth + 1 ? el.scrollWidth : 0, range.getBoundingClientRect().width);
  for (let size = base; wide() > max && size > min; ) {
    size = Math.max(min, size - 0.05);
    el.style.fontSize = `${size}rem`;
  }
}
// Every line of a card stays inside it, however long the numbers and however big the text size.
function fitCard(b: HTMLElement) {
  const w = b.clientWidth;
  if (!w) return;
  const inner = w - 16;
  fitText(b.querySelector<HTMLElement>('.c-lvl')!, w / 2 - 28, 0.74, 0.5);
  fitText(b.querySelector<HTMLElement>('.c-name')!, inner, 0.95, 0.6);
  fitText(b.querySelector<HTMLElement>('.c-val')!, inner, 1.7, 0.8);
  fitText(b.querySelector<HTMLElement>('.c-next')!, inner, 0.72, 0.5);
  // a price still too wide at the smallest size breaks onto two lines at a comma
  const cost = b.querySelector<HTMLElement>('.c-cost')!;
  cost.classList.remove('wrap');
  fitText(cost, w - 10, 1, 0.6);
  const num = cost.querySelector('span');
  if (num && (cost.scrollWidth > cost.clientWidth + 1 || cost.getBoundingClientRect().width > w - 10 + 1)) {
    // two lines at most, without the coin, as small as it takes
    cost.classList.add('wrap');
    for (let size = 0.8; size >= 0.5; size -= 0.05) {
      cost.style.fontSize = `${size}rem`;
      if (num.getClientRects().length <= 2) break;
    }
  }
}
new ResizeObserver(() => upgradeButtons.forEach(fitCard)).observe($('upgrade-list'));
// the side menu starts below the top bar, music player included
const hud = document.querySelector<HTMLElement>('.hud')!;
// The menu tab and the Challenge Giant tab on the other edge are the same size, with their
// middles level with the x1 / x10 / Max row's, and ride down and up with it when the cards are
// tucked. The menu is one column with a resting place of its own, MENU_REST above the upgrade
// panel, and keeps it wherever the tab is. When the room between the top bar and that place runs
// short, its buttons and gaps shrink and it comes down to midway between the music player and the
// tab, then its buttons turn into slim rows (SIDE_ROW_H down to SIDE_MIN_H tall).
const SIDE_MAX_H = 68;
const SIDE_MIN_H = 28;
// the tallest a slim row (icon beside its name) gets
const SIDE_ROW_H = 44;
// how wide a strip the asteroids and ship keep clear of while the menu is out: with full buttons,
// and with slim rows
const SIDE_ROOM = { full: 90, slim: 130 };
// the shortest button whose icon and label sit apart without touching
const SIDE_ICON_H = 57;
// a locked button this tall also has room for the sector that opens it; shorter ones show the lock
const SIDE_REQ_H = 66;
const SIDE_GAP = 10;
const TAB_H = 56;
// how far above the upgrade panel's top the open menu's lowest button rests (less the gap)
const MENU_REST = 42;
// the clear space aimed for both between the music player and the open menu and between the menu
// and its tab; whatever there is, the two are kept equal
const MENU_CLEAR = 17;
function placeSide() {
  const app = $('app').getBoundingClientRect();
  // measured from where that row rests with the cards out
  const row = document.querySelector<HTMLElement>('.buy-amount')!.getBoundingClientRect();
  const bottom = Math.round(app.bottom - ((row.top + row.bottom) / 2 - cardsShift()) - TAB_H / 2);
  $('app').style.setProperty('--right-bottom', `${bottom}px`);
  const hudBottom = Math.ceil(hud.getBoundingClientRect().bottom);
  $('app').style.setProperty('--hud-bottom', `${hudBottom}px`);
  if (!row.height) return;
  const n = document.querySelectorAll('.side-btn').length;
  // The menu's buttons rest MENU_REST px above the upgrade panel, wherever the tab is.
  const headTop = document.querySelector<HTMLElement>('.upgrades-head')!.getBoundingClientRect().top - cardsShift();
  const floor = headTop - MENU_REST;
  let lift = Math.max(0, Math.round(app.bottom - bottom - TAB_H - floor));
  // from clear of the music player down to that resting place
  const room = floor - (hudBottom + MENU_CLEAR);
  // Always one column. Short of room, the menu first comes down toward its tab to keep its icons
  // over the names; when even that isn't enough, each button is a slim row with its icon beside
  // its name. A button is never squeezed so its icon runs into its label.
  const deep = (gap: number) => room + lift + gap - MENU_CLEAR;
  const fit = (space: number, gap: number) => Math.floor((space - n * gap) / n);
  let gap = SIDE_GAP;
  let h = Math.min(SIDE_MAX_H, fit(room, gap));
  if (h < SIDE_MAX_H) {
    gap = 6;
    h = Math.min(SIDE_MAX_H, fit(room, gap));
  }
  if (h < SIDE_ICON_H) h = Math.min(SIDE_ICON_H, fit(deep(gap), gap));
  const slim = h < SIDE_ICON_H;
  if (slim) {
    gap = 4;
    h = Math.max(SIDE_MIN_H, Math.min(SIDE_ROW_H, fit(deep(gap), gap)));
  }
  // The menu sits midway between the music player and its tab. On tall screens it stops at its
  // resting place instead, so it's never far from the upgrade panel.
  const space = floor + lift + gap - hudBottom - n * (h + gap);
  lift = Math.max(0, Math.min(lift, Math.round(space / 2) - gap));
  renderer.sideWidth = slim ? SIDE_ROOM.slim : SIDE_ROOM.full;
  // a phone on its side has no room for all five even over the top bar: the menu scrolls there
  const most = Math.floor(app.bottom - bottom - TAB_H - gap - app.top) - 8;
  $('app').classList.toggle('side-slim', slim);
  $('app').classList.toggle('side-short', h < SIDE_REQ_H);
  $('app').classList.toggle('side-scroll', n * (h + gap) > most);
  $('app').style.setProperty('--side-most', `${most}px`);
  $('app').style.setProperty('--side-bottom', `${bottom}px`);
  $('app').style.setProperty('--side-lift', `${lift}px`);
  $('app').style.setProperty('--side-gap', `${gap}px`);
  $('app').style.setProperty('--side-btn-h', `${h}px`);
}
// The Sector block sits between the gear column and the wallet, clear of both by STAGE_CLEAR px
// (each pill's coin or crystal icon hangs PILL_ICON_OUT px past its left edge). It stays centred
// between two equal side columns when its label fits there; when not, the columns take their own
// widths and it fills the gap between them. The Eco switch sits beside the gear only when that
// still leaves the label room, and under it when not. A label still too wide goes onto two lines,
// and only then shrinks. The boost lines sit below the Sector block, so they don't count.
const PILL_ICON_OUT = 10;
const STAGE_MIN = 120;
const STAGE_MAX = 230;
const STAGE_CLEAR = 6;
function placeHud() {
  const wallet = Math.max(...[...hud.querySelectorAll<HTMLElement>('.wallet > :not(.boosts)')].map((e) => e.offsetWidth + (e.classList.contains('pill') ? PILL_ICON_OUT : 0)));
  const left = $('open-settings').closest<HTMLElement>('.hud-left')!;
  const stage = hud.querySelector<HTMLElement>('.stage')!, label = stage.querySelector<HTMLElement>('.stage-pill')!;
  const gear = $('open-settings').offsetWidth, eco = $('eco-btn').offsetWidth;
  const css = getComputedStyle(hud);
  const inner = hud.clientWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - 2 * parseFloat(css.columnGap);
  label.style.fontSize = '';
  label.classList.remove('two-line');
  // sized for the sector's longest label (its giant's), so nothing moves when the giant comes
  const probe = stage.querySelector<HTMLElement>('.stage-probe') ?? stage.appendChild(Object.assign(document.createElement('p'), { className: 'stage-pill stage-probe' }));
  probe.setAttribute('aria-hidden', 'true');
  probe.textContent = `Sector ${game.s.sector} Giant!`;
  const widest = () => Math.max(label.scrollWidth, probe.scrollWidth);
  const need = Math.max(STAGE_MIN, widest()) + 2 * STAGE_CLEAR;
  const beside = 2 * Math.max(gear + 6 + eco, wallet) + need <= inner;
  left.classList.toggle('beside', beside);
  const leftW = beside ? gear + 6 + eco : Math.max(gear, eco);
  const even = 2 * Math.max(leftW, wallet) + need <= inner;
  hud.classList.toggle('lopsided', !even);
  hud.style.setProperty('--hud-l', `${leftW}px`);
  hud.style.setProperty('--hud-r', `${wallet}px`);
  const side = Math.max(leftW, wallet);
  hud.style.setProperty('--hud-side', `${side}px`);
  const room = Math.max(0, Math.min(STAGE_MAX, (even ? inner - 2 * side : inner - leftW - wallet) - 2 * STAGE_CLEAR));
  stage.style.width = `${room}px`;
  probe.style.width = `${room}px`;
  if (widest() > room) {
    label.classList.add('two-line');
    probe.classList.add('two-line');
    const base = parseFloat(getComputedStyle(label).fontSize);
    if (widest() > room) label.style.fontSize = `${Math.floor(base * room / widest() * 10) / 10}px`;
  } else probe.classList.remove('two-line');
  placeMusic(left);
}

// The music player's song card rolls out to the right, so it must clear everything else in the
// top bar by NP_CLEAR px: beside the gear it drops below the Sector pill, and its title is never
// wider than the room left before whatever on the right shares its height (the pills, coins a
// second, the boost lines). Its lines never wrap and a long one pans, so it can be narrower than
// the title; when not even NP_MIN px of title fits there, the player drops below those too.
const NP_CLEAR = 8;
const NP_MIN = 120;
function placeMusic(left: HTMLElement) {
  const slot = left.querySelector<HTMLElement>('.np-slot')!;
  const np = $('np'), info = np.querySelector<HTMLElement>('.np-info')!, text = info.firstElementChild as HTMLElement;
  slot.style.marginTop = '0px';
  const below = (y: number) => {
    const top = slot.getBoundingClientRect().top;
    slot.style.marginTop = `${Math.max(0, Math.ceil(y + NP_CLEAR - top) + parseFloat(slot.style.marginTop))}px`;
  };
  if (left.classList.contains('beside')) below(hud.querySelector<HTMLElement>('.stage-pill')!.getBoundingClientRect().bottom);
  // the narrowest the card's words may get (the whole title when it's short), and what the card
  // takes besides them (disc, buttons, padding)
  const keep = text.style.maxWidth;
  text.style.maxWidth = 'none';
  const narrowest = Math.min(NP_MIN, text.getBoundingClientRect().width);
  text.style.maxWidth = keep;
  const rest = np.hidden ? 100 : np.getBoundingClientRect().width - info.getBoundingClientRect().width;
  const hudRight = hud.getBoundingClientRect().right - parseFloat(getComputedStyle(hud).paddingRight);
  const blockers = [...hud.querySelectorAll<HTMLElement>('.wallet > *, .stage')].filter((e) => !e.hidden && e.offsetWidth);
  let room = 0;
  for (let tries = 0; tries <= blockers.length; tries++) {
    const row = slot.getBoundingClientRect();
    // how tall the open card gets: its two lines, taller with bigger text
    const rowBottom = row.top + Math.max(row.height, text.getBoundingClientRect().height + 4);
    let edge = hudRight, hit: DOMRect | null = null;
    for (const e of blockers) {
      const b = e.getBoundingClientRect();
      const l = b.left - (e.classList.contains('pill') ? PILL_ICON_OUT : 0);
      if (b.bottom > row.top - NP_CLEAR && b.top < rowBottom + NP_CLEAR && l < edge) {
        edge = l;
        hit = b;
      }
    }
    room = Math.floor(edge - NP_CLEAR - row.left - rest);
    if (room >= narrowest || !hit) break;
    below(hit.bottom);
  }
  slot.style.setProperty('--np-room', `${Math.max(Math.ceil(narrowest), room)}px`);
}
const hudWatch = new ResizeObserver(placeHud);
hud.querySelectorAll<HTMLElement>('.wallet > *').forEach((e) => hudWatch.observe(e));
hudWatch.observe($('open-settings').closest<HTMLElement>('.hud-left')!);
hudWatch.observe($('eco-btn'));
hudWatch.observe(hud);
hudWatch.observe(hud.querySelector<HTMLElement>('.stage-pill')!);
hudWatch.observe($('np'));
hudWatch.observe($('np').querySelector<HTMLElement>('.np-text')!);
const sideWatch = new ResizeObserver(placeSide);
sideWatch.observe(hud);
sideWatch.observe($('app'));
sideWatch.observe(document.querySelector<HTMLElement>('.upgrades')!);
sideWatch.observe(document.querySelector<HTMLElement>('.right-actions')!);

// A card whose upgrade has just been maxed: a short celebration on the spot, then it drops off
// the bottom of the screen towards the middle and the other cards spring across into its room.
// The card stays in the row (and out of reach of taps) until it has gone.
const sendingOff = new Set<UpgradeId>();
const CONFETTI = ['#ffd23c', '#ff7ac6', '#7ee0ff', '#a6f5dc', '#c49bff', '#ff9f43'];
// how long (ms) the gold "Max Level!" card stays in the row after its bounce before it leaves
const MAX_HOLD_MS = 3500;
function sendOff(id: UpgradeId, b: HTMLButtonElement) {
  const finish = () => {
    const others = [...upgradeButtons.values()].filter((o) => o !== b && !o.hidden);
    const before = new Map(others.map((o) => [o, o.getBoundingClientRect()]));
    sendingOff.delete(id);
    b.classList.remove('maxing');
    b.style.visibility = '';
    b.querySelector('.max-party')?.remove();
    refreshUpgrades(true);
    if (document.activeElement === b) others[0]?.focus();
    if (renderer.reduceMotion) return;
    // each card stretches from where it stood to where it now sits, then wobbles to rest
    for (const o of others) {
      const was = before.get(o)!;
      const now = o.getBoundingClientRect();
      if (!now.width) continue;
      const dx = was.left - now.left;
      const sx = was.width / now.width;
      o.style.transformOrigin = dx < 0 ? 'right center' : 'left center';
      o.animate([
        { transform: `translateX(${dx}px) scaleX(${sx})` },
        { transform: 'translateX(0) scale(1.08, 0.9)', offset: 0.45 },
        { transform: 'scale(0.96, 1.06)', offset: 0.7 },
        { transform: 'scale(1.02, 0.98)', offset: 0.86 },
        { transform: 'none' },
      ], { duration: 560, easing: 'ease-out' }).onfinish = () => (o.style.transformOrigin = '');
    }
  };
  b.classList.add('maxing');
  if (renderer.reduceMotion) {
    // no bounce or flight: the gold card simply stays a while, then is put away
    setTimeout(finish, MAX_HOLD_MS);
    return;
  }
  // celebration: a bounce, a "Max Level!" badge stamped over the price and a burst of confetti
  const party = document.createElement('span');
  party.className = 'max-party';
  party.setAttribute('aria-hidden', 'true');
  const badge = document.createElement('span');
  badge.className = 'max-badge';
  badge.textContent = 'Max Level!';
  party.append(badge);
  b.append(party);
  badge.animate([
    { transform: 'translate(-50%, 10px) scale(0.2)', opacity: 0 },
    { transform: 'translate(-50%, -6px) scale(1.2)', opacity: 1, offset: 0.5 },
    { transform: 'translate(-50%, 0) scale(1)', opacity: 1 },
  ], { duration: 420, easing: 'ease-out', fill: 'forwards' });
  for (let i = 0; i < 16; i++) {
    const bit = document.createElement('i');
    bit.style.background = CONFETTI[i % CONFETTI.length];
    party.append(bit);
    const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
    const d = 50 + Math.random() * 45;
    bit.animate([
      { transform: 'translate(0, 0) rotate(0deg)', opacity: 1 },
      { transform: `translate(${Math.cos(a) * d}px, ${Math.sin(a) * d}px) rotate(${Math.random() * 540 - 270}deg)`, opacity: 1, offset: 0.6 },
      { transform: `translate(${Math.cos(a) * d * 1.2}px, ${Math.sin(a) * d + 40}px) rotate(${Math.random() * 720 - 360}deg)`, opacity: 0 },
    ], { duration: 900 + Math.random() * 300, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)', fill: 'forwards' });
  }
  const cheer = b.animate([
    { transform: 'none' },
    { transform: 'translateY(-10px) scale(1.08) rotate(-3deg)', offset: 0.25 },
    { transform: 'translateY(0) scale(0.97) rotate(2deg)', offset: 0.5 },
    { transform: 'translateY(-4px) scale(1.03) rotate(-1deg)', offset: 0.72 },
    { transform: 'none' },
  ], { duration: 800, easing: 'ease-in-out' });
  cheer.onfinish = () => setTimeout(() => {
    // a little crouch, then down and away towards the middle of the bottom edge
    const r = b.getBoundingClientRect();
    const dx = window.innerWidth / 2 - (r.left + r.width / 2);
    const dy = window.innerHeight - r.top + 20;
    const exit = b.animate([
      { transform: 'none' },
      { transform: 'translateY(-8px) scale(1.04, 0.94)', offset: 0.25 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${dx >= 0 ? 8 : -8}deg) scale(0.8)` },
    ], { duration: 520, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)', fill: 'forwards' });
    exit.onfinish = () => {
      b.style.visibility = 'hidden';
      exit.cancel();
      finish();
    };
  }, MAX_HOLD_MS);
}

const lastLabel = new Map<UpgradeId, string>();
function refreshUpgrades(force = false) {
  for (const def of UPGRADES) {
    const b = upgradeButtons.get(def.id)!;
    const lvl = game.s.levels[def.id];
    const q = game.quote(def.id, buyAmount === 0 ? Infinity : buyAmount);
    const maxed = q.count === 0;
    const afford = !maxed && q.total <= game.s.credits;
    const now = effectText[def.id](lvl);
    const next = maxed ? null : effectText[def.id](lvl + q.count);
    const costLine = maxed ? 'Maxed' : money(q.total);
    const label = maxed
      ? `${def.name}, level ${lvl}, ${now.spoken}. Maxed.`
      : `${def.name}, level ${lvl}, ${now.spoken}. Buy ${q.count} level${q.count === 1 ? '' : 's'} for ${sayMoney(q.total)} coins, goes to ${next!.spoken}.${afford ? '' : ' Not enough coins.'}`;
    if (!force && lastLabel.get(def.id) === label + afford) continue;
    lastLabel.set(def.id, label + afford);
    b.querySelector('.c-name')!.textContent = CARD_NAME[def.id];
    b.querySelector('.c-lvl')!.textContent = `Lv.${lvl}`;
    b.querySelector('.c-val')!.textContent = cardValue[def.id](lvl);
    b.querySelector('.c-next')!.textContent = maxed ? '' : `next ${cardValue[def.id](lvl + q.count)}`;
    b.querySelector('.c-cost')!.innerHTML = maxed ? costLine : `<svg><use href="#i-coin"/></svg><span>${costLine.replace(/,/g, ',<wbr>')}</span>`;
    fitCard(b);
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-disabled', String(!afford));
    b.hidden = maxed && !sendingOff.has(def.id);
  }
  // with every upgrade maxed, the x1 / x10 / Max picker and the cards button have nothing to do
  const allMaxed = [...upgradeButtons.values()].every((o) => o.hidden);
  document.querySelector<HTMLElement>('.buy-amount')!.hidden = allMaxed;
  cardsToggle.hidden = allMaxed;
  if (allMaxed && cardsTucked) setCardsTucked(false);
}

// ---------- the cards button above x1 / x10 / Max: slides the upgrade cards down out of the
// way and back up. The choice is kept on this device (CARDS_KEY).
const CARDS_KEY = 'orbit.cardsTucked';
const cardsToggle = $<HTMLButtonElement>('cards-toggle');
const upgradesPanel = document.querySelector<HTMLElement>('.upgrades')!;
let cardsTucked = false;
function setCardsTucked(on: boolean) {
  cardsTucked = on;
  const list = $('upgrade-list');
  // the cards' height and the gap above them, so the x1 / x10 / Max row ends where the cards did
  if (on) $('app').style.setProperty('--tuck', `${list.offsetHeight + parseFloat(getComputedStyle(list.previousElementSibling as Element).marginBottom)}px`);
  upgradesPanel.classList.toggle('tucked', on);
  // the menu tab and Challenge Giant go down and up with the row
  $('app').classList.toggle('cards-tucked', on);
  renderer.refreshArea();
  list.inert = on;
  cardsToggle.setAttribute('aria-expanded', String(!on));
  try {
    localStorage.setItem(CARDS_KEY, on ? '1' : '');
  } catch {
    // private browsing: the choice just isn't kept
  }
}
cardsToggle.addEventListener('click', () => {
  sfx.sfxUpgrade();
  setCardsTucked(!cardsTucked);
});
// the cards can change height (bigger text, a maxed card leaving), so a tucked panel follows
new ResizeObserver(() => cardsTucked && setCardsTucked(true)).observe($('upgrade-list'));
try {
  // tucked last time: tucked again once the cards are laid out
  if (localStorage.getItem(CARDS_KEY)) requestAnimationFrame(() => setCardsTucked(true));
} catch {
  // no storage: the cards start out showing
}

const amountOf = (btn: HTMLButtonElement) => (btn.dataset.amount === 'max' ? 0 : Number(btn.dataset.amount));
document.querySelectorAll<HTMLButtonElement>('.buy-amount button').forEach((btn) => {
  btn.setAttribute('aria-checked', String(amountOf(btn) === buyAmount));
  btn.addEventListener('click', () => {
    document.querySelectorAll('.buy-amount button').forEach((o) => o.setAttribute('aria-checked', 'false'));
    btn.setAttribute('aria-checked', 'true');
    buyAmount = amountOf(btn);
    game.s.settings.buyAmount = buyAmount;
    save();
    refreshUpgrades(true);
  });
});

// "1e30" style, the way stars multiply damage and credits
function fmtStarMult(stars: number) {
  const n = Math.min(stars, JOURNEY.maxStars);
  return JOURNEY.perStar === 10 ? `ten to the power of ${n}` : say(Math.pow(JOURNEY.perStar, n));
}

// ---------- HUD
const credEl = $('credits');
const incomeEl = $('income');
const sectorEl = $('sector');
const healthEl = $('health');
const sectorShort = $('sector-short');
const crystalsEl = $('crystals');
const creditsSr = $('credits-sr');
const track = $('stage-track');
for (let i = 0; i < BALANCE.asteroidsPerSector; i++) track.appendChild(Object.assign(document.createElement('span'), { className: 'seg' }));
track.appendChild(Object.assign(document.createElement('span'), { className: 'boss' }));
const segs = [...track.children] as HTMLElement[];
const bossTimer = $('boss-timer');
const boostsEl = $('boosts');
const challengeBtn = $<HTMLButtonElement>('challenge');

// The HUD refreshes four times a second; these only touch the page when a value changes.
function setText(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}
function setAttr(el: HTMLElement, name: string, value: string) {
  if (el.getAttribute(name) !== value) el.setAttribute(name, value);
}
credEl.setAttribute('aria-hidden', 'true');

// The giant on screen: a landmark by name, a golden one, or a plain giant.
function giantName() {
  const a = game.asteroid;
  if (a?.landmark !== undefined) return `${LANDMARKS.list[a.landmark].name}, a landmark giant`;
  return a?.golden ? 'golden giant' : 'giant asteroid';
}

// The status button: everything on the top bar, plus a giant's time left, read in one go.
function statusText() {
  const a = game.asteroid;
  const where = game.inBoss()
    ? `Sector ${game.s.sector}, ${giantName()}, ${Math.max(0, Math.ceil(game.bossLeft))} seconds left`
    : `Sector ${game.s.sector}, asteroid ${Math.min(game.s.kills + 1, BALANCE.asteroidsPerSector)} of ${BALANCE.asteroidsPerSector}`;
  const hp = a ? `, ${Math.max(0, Math.round((a.hp / a.maxHp) * 100))}% health left` : '';
  return `${where}${hp}. ${sayMoney(game.s.credits)} coins, ${sayMoney(game.s.crystals)} Eon Crystals, earning ${sayMoney(game.incomePerSecond())} coins a second.`;
}
$('status-btn').addEventListener('click', () => announcer.now(statusText()));

// A long income line shrinks until the coin and crystal column fits beside the sector title.
let incomeFitFor = -1;
function fitIncome() {
  const line = incomeEl.parentElement!;
  const hud = line.closest<HTMLElement>('.hud')!;
  const len = incomeEl.textContent?.length ?? 0;
  let size = len > 20 ? 0.68 : len > 14 ? 0.8 : 0.95;
  line.style.fontSize = size === 0.95 ? '' : `${size}rem`;
  const room = () => hud.getBoundingClientRect().right - parseFloat(getComputedStyle(hud).paddingRight);
  while (line.parentElement!.getBoundingClientRect().right > room() + 0.5 && size > 0.5) {
    size -= 0.04;
    line.style.fontSize = `${size}rem`;
  }
}
window.addEventListener('resize', () => {
  incomeFitFor = -1;
});

function refreshHud() {
  setText(credEl, money(game.s.credits));
  setText(creditsSr, ` ${sayMoney(game.s.credits)} coins`);
  setText(crystalsEl, money(game.s.crystals));
  // long exact amounts shrink so they stay clear of the coin and crystal icons
  for (const el of [credEl, crystalsEl]) {
    const len = (el.textContent ?? '').length;
    const size = len > 13 ? '0.8rem' : len > 10 ? '0.95rem' : '';
    if (el.style.fontSize !== size) el.style.fontSize = size;
  }
  setText(incomeEl, `+${money(game.incomePerSecond())}`);
  const incomeLen = (incomeEl.textContent ?? '').length;
  if (incomeLen !== incomeFitFor) {
    incomeFitFor = incomeLen;
    fitIncome();
  }
  const type = ASTEROID_TYPES[game.asteroid?.type ?? 0].name;
  const sectorText = game.inBoss()
    ? `Sector ${game.s.sector}, ${game.asteroid?.landmark !== undefined || game.asteroid?.golden ? giantName() : `giant ${type.toLowerCase()} asteroid`}`
    : `Sector ${game.s.sector}, ${type.toLowerCase()} asteroid ${Math.min(game.s.kills + 1, BALANCE.asteroidsPerSector)} of ${BALANCE.asteroidsPerSector}`;
  setText(sectorEl, sectorText);
  setText(sectorShort, game.inBoss() ? `Sector ${game.s.sector} Giant!` : `Sector ${game.s.sector}-${Math.min(game.s.kills + 1, BALANCE.asteroidsPerSector)}`);
  segs[BALANCE.asteroidsPerSector].hidden = game.isFinished();
  segs.forEach((el, i) => {
    const isBoss = i === BALANCE.asteroidsPerSector;
    el.classList.toggle('done', !isBoss && i < game.s.kills);
    el.classList.toggle('now', isBoss ? game.inBoss() : !game.inBoss() && i === game.s.kills);
  });

  const a = game.asteroid;
  const pct = a ? Math.max(0, Math.round((a.hp / a.maxHp) * 100)) : 0;
  setAttr(healthEl, 'aria-valuenow', String(pct));

  bossTimer.hidden = !game.inBoss();
  if (game.inBoss()) setText(bossTimer, `${Math.ceil(game.bossLeft)}s`);
  challengeBtn.hidden = !game.canChallenge();
  setText($('fire'), game.shipFiresLaser() ? 'Boost the Eon Laser for one second' : game.fleetHasLaser() ? "Fire an extra shot and boost the drones' Eon Lasers" : 'Fire an extra shot');
  // The Colony button stays locked until the unlock sector, and says when it opens.
  const colBtn = $('open-colony');
  const open = game.colonyOpen();
  colBtn.classList.toggle('locked', !open);
  const gifts = [game.rationReadyIn() === 0 && 'crystal ration ready', game.scoutReadyIn() === 0 && 'a part from the scout', game.dailyReady() && 'daily supplies']
    .filter(Boolean).join(', ');
  setAttr(colBtn, 'aria-label', open ? (gifts ? `Colony, ${gifts}` : 'Colony') : `Colony, opens at sector ${COLONY.unlockSector}`);
  // the dot marks something that became ready since the last visit, and clears on the next one
  const readySince = Math.max(
    game.rationReadyIn() === 0 ? game.s.rationClaimedAt + COLONY.rationHours * 3600e3 : 0,
    game.scoutReadyIn() === 0 ? game.s.scout.claimedAt + PARTS.scoutHours * 3600e3 : 0,
    game.dailyReady() ? new Date().setHours(0, 0, 0, 0) : 0,
  );
  const fresh = open && !!gifts && readySince > game.s.colonySeenAt;
  colBtn.classList.toggle('ready', fresh);
  const regBtn = $('open-regions');
  const regOpen = game.s.maxSector >= REGION_UNLOCK[1];
  regBtn.classList.toggle('locked', !regOpen);
  setText(regBtn.querySelector<HTMLElement>('.side-req')!, `Sector ${REGION_UNLOCK[1]}`);
  setAttr(regBtn, 'aria-label', regOpen ? 'Regions' : `Regions, opens at sector ${REGION_UNLOCK[1]}`);
  // Running boosts, with the time left: for each kind the one that counts now (a Shop multiplier
  // or a meal) and how long that one has left.
  const now = Date.now();
  const on = (Object.keys(BOOSTS) as BoostKind[]).filter((k) => game.boost(k, now) > 1);
  boostsEl.hidden = !on.length;
  setText(boostsEl, on.map((k) => {
    const shop = game.s.mults[k] > now && MULTIPLIERS[k].mult >= 1 + BOOSTS[k].bonus;
    const ends = shop ? game.s.mults[k] : game.s.home.boosts[k];
    const m = Math.ceil((ends - now) / 60000), h = Math.floor(m / 60), min = m % 60;
    return `${shop ? MULTIPLIERS[k].name : BOOSTS[k].label} ${h ? (min ? `${h}h ${min}m` : `${h}h`) : `${min}m`}`;
  }).join('\n'));
}

// ---------- events
// What the play log keeps from each game event.
game.on((e: GameEvent) => {
  switch (e.kind) {
    case 'shot':
      log.count(e.tap ? 'taps' : 'shots');
      if (e.weak) log.count('weakShots');
      // Shots that landed close to the spot without counting: if this grows, the hit area is too tight.
      else if (e.shooter === 0 && renderer.weakDistance <= WEAK_SPOT.hitRadius * 2) log.count('nearMissShots');
      if (e.shooter === 0 && !e.tap) log.count('shipShots');
      break;
    case 'beam':
      log.count(e.tap ? 'heldBeamTicks' : 'beamTicks');
      if (e.weak) log.count('weakBeamTicks');
      break;
    case 'spawn':
      if (e.tier) log.event('tier', { tier: e.tier, sector: game.s.sector });
      break;
    case 'break':
      log.count(e.boss ? 'giants' : 'asteroids');
      if (e.tier) log.event('tier-broken', { tier: e.tier, reward: Math.round(e.reward) });
      if (e.boss) log.event('giant-won', { sector: game.s.sector - 1, seconds: Math.round((performance.now() - bossStartedAt) / 100) / 10 });
      break;
    case 'bossStart':
      tutorial.on('bossStart');
      bossStartedAt = performance.now();
      log.event('giant-start', { sector: game.s.sector, dps: Math.round(game.dps()), hp: Math.round(game.asteroid?.maxHp ?? 0) });
      break;
    case 'bossFail':
      tutorial.on('bossFail');
      log.event('giant-failed', { sector: game.s.sector, dps: Math.round(game.dps()), levels: { ...game.s.levels } });
      break;
    case 'sector':
      log.event('sector', { sector: e.sector });
      break;
    case 'upgrade':
      log.event('upgrade', { id: e.id, level: e.level, count: e.count, creditsLeft: Math.round(game.s.credits) });
      break;
    case 'weapon':
      log.event('weapon', { weapon: weaponName(e.tier), source: e.source });
      break;
    case 'part':
      log.event('part', { id: e.id, n: e.n, source: e.source });
      break;
    case 'multiplier':
      log.event('multiplier', { boost: e.boost, crystals: e.crystals });
      break;
    case 'wupgrade':
      log.event('weapon-upgrade', { weapon: weaponName(e.tier), price: Math.round(e.price), parts: e.parts });
      break;
  }
});

game.on((e: GameEvent) => {
  switch (e.kind) {
    case 'newSave':
      // the sky, settings and screens all follow the save now in play
      if (colony.isActive()) colony.leave();
      tutorial.reset();
      renderer.setRegion(game.s.region);
      applySettings();
      jukebox.resync();
      refreshHud();
      refreshUpgrades(true);
      menus.refresh();
      break;
    case 'shot':
      renderer.shot(e.shooter, e.tap, e.damage, e.bolts, e.weak, e.split);
      sfx.sfxShot(e.tap, e.shooter > 0, e.weak);
      break;
    case 'beam':
      renderer.beam(e.shooter, e.damage, e.weak, e.tap);
      break;
    case 'break':
      renderer.broke(e.reward, e.boss, e.type);
      sfx.sfxBreak(e.type, e.boss, e.tier);
      if (e.close) {
        sfx.sfxCloseWin();
        caption('Close-call fanfare: giant broken!');
        announcer.say('Close one! You broke the giant just in time.');
      }
      if (inOrbit()) buzz(e.boss ? [40, 40, 80] : e.tier ? [20, 30, 20] : 12);
      if (e.crystals) {
        announcer.say(`${TIERS[e.tier].name} asteroid broken! Plus ${sayMoney(e.reward)} coins and ${e.crystals} Eon Crystals.`);
        renderer.crystalDrop(e.crystals);
      } else if (e.tier) announcer.say(`${TIERS[e.tier].name} asteroid broken, plus ${sayMoney(e.reward)} coins.`);
      else if (!e.boss) announcer.say(`Broken, plus ${say(e.reward)}.`, true);
      break;
    case 'spawn':
      renderer.spawned();
      if (e.landmark) {
        sfx.sfxTier(3);
        caption(`Landmark giant: ${e.landmark}`);
        announcer.say(`It's ${e.landmark}, a landmark giant. Break it for ${game.landmarkFirst() ? 'Eon Crystals and ' : ''}Legendary Parts.`);
      } else if (e.golden) {
        sfx.sfxTier(3);
        caption('Golden giant chime');
        announcer.say(`A golden giant! It pays ${GOLDEN.pay} times the coins, plus Legendary Parts.`);
      }
      if (e.tier) {
        sfx.sfxTier(e.tier);
        caption(`${TIERS[e.tier].name} asteroid chime`);
        announcer.say(`${/^[aeiou]/i.test(TIERS[e.tier].name) ? 'An' : 'A'} ${TIERS[e.tier].name.toLowerCase()} asteroid is drifting in!`);
      }
      break;
    case 'weapon':
      menus.refresh();
      break;
    case 'part':
      if (e.source === 'drop') {
        if (inOrbit()) sfx.sfxCrate();
        const what = e.n > 1 ? String(e.n) : /^[AEIOU]/.test(partName(e.id)) ? 'an' : 'a';
        orbitToast([{ text: `Found ${what} `, color: TOAST_PLAIN }, { text: partName(e.id, e.n), color: RARITY[partRarity(e.id)].color }, { text: '!', color: TOAST_PLAIN }], false);
        announcer.say(`The asteroid dropped ${what} ${partName(e.id, e.n)}.`);
      }
      menus.refresh();
      break;
    case 'golden':
      orbitToast([{ text: 'Golden giant! ', color: '#ffd23c' }, { text: `+${e.parts} Legendary Parts, +${e.crystals} Eon Crystals`, color: TOAST_PLAIN }]);
      announcer.say(`Golden giant broken! Plus ${e.parts} Legendary Parts and ${e.crystals} Eon Crystals.`);
      menus.refresh();
      break;
    case 'landmark':
      log.event('landmark', { name: e.name });
      if (inOrbit()) sfx.sfxCollect();
      const gems = e.crystals ? `+${e.crystals} Eon Crystals, ` : '';
      orbitToast([{ text: `${e.name} broken! `, color: '#ffd23c' }, { text: `${gems}+${e.parts} Legendary Parts`, color: TOAST_PLAIN }]);
      announcer.say(`${e.name} is broken! Plus ${e.crystals ? `${e.crystals} Eon Crystals and ` : ''}${e.parts} Legendary Parts.`);
      menus.refresh();
      save();
      break;
    case 'finishSkins':
      orbitToast(`New in the Hangar: ${e.names.join(' and ')}`);
      announcer.say(`A reward for reaching the edge: ${e.names.join(' and ')}, now in the Hangar.`);
      menus.refresh();
      break;
    case 'journey':
      log.event('journey', { stars: e.stars, total: e.total });
      orbitToast(`New Journey! +${e.stars} Journey Stars`);
      announcer.say(`A new journey begins at sector 1. You earned ${e.stars} Journey Stars, ${e.total} in all: damage and coins times ${fmtStarMult(e.total)}.`);
      save();
      break;
    case 'bossStart':
      sfx.sfxBossStart();
      caption('Giant asteroid alarm');
      if (inOrbit()) buzz([30, 60, 30]);
      announcer.say(`Giant asteroid! Break it within ${e.seconds} seconds.`);
      break;
    case 'perkCue':
      renderer.cue(e.text);
      announcer.say(e.said);
      break;
    case 'bossWarn':
      sfx.sfxBossWarn();
      caption(`Hurry-up jingle: ${e.seconds} seconds left`);
      announcer.say(`${e.seconds} seconds left.`);
      break;
    case 'bossFail':
      renderer.escaped();
      if (e.close) sfx.sfxCloseFail();
      else sfx.sfxBossFail();
      caption('The giant got away');
      announcer.say(
        (e.close ? 'So close! ' : '') + (game.s.settings.autoBoss
          ? `The giant asteroid got away. Mining sector ${game.s.sector} again, then trying once more. Use Challenge to try sooner.`
          : `The giant asteroid got away. Upgrade, then use Challenge when you're ready.`),
      );
      break;
    case 'sector': {
      const t = ASTEROID_TYPES[e.typeIndex].name.toLowerCase();
      announcer.say(e.newType ? `Sector ${e.sector} reached. ${t} asteroids ahead.` : `Sector ${e.sector} reached.`);
      if (e.sector === COLONY.unlockSector && game.s.maxSector === e.sector) {
        tips.show('colony-open');
        if (inOrbit()) sfx.sfxCollect();
      }
      if (JOURNEY.on && e.sector === JOURNEY.minSector && game.s.maxSector === e.sector && game.s.stars === 0) {
        orbitToast('New Journey unlocked on the Profile screen');
        announcer.say(`New Journey unlocked. On the Profile screen you can start again from sector 1 for Journey Stars, each multiplying damage and coins by ${JOURNEY.perStar}.`);
      }
      // reaching a region's unlock sector opens it
      const reg = REGION_UNLOCK.indexOf(e.sector);
      if (reg > 0 && reg < REGIONS.length && game.s.maxSector === e.sector) {
        orbitToast(`New region open: ${REGIONS[reg].name}`);
        announcer.say(`A new region of space is open: ${REGIONS[reg].name}. Travel there from Regions in the menu.`);
        tips.show('region-open');
        if (inOrbit()) sfx.sfxCollect();
      }
      save();
      break;
    }
    case 'finished':
      log.event('finished', {});
      orbitToast('You reached the edge of the galaxy!');
      announcer.say(`The last giant is broken. Sector ${BALANCE.finalSector} is the edge of the galaxy, and your fleet will keep mining it.${JOURNEY.on ? ` A New Journey on the Profile screen now earns ${JOURNEY.finishStars} bonus Journey Stars.` : ''}`);
      if (inOrbit()) sfx.sfxCollect();
      save();
      break;
    case 'upgrade': {
      const def = game.def(e.id);
      announcer.say(`${def.name} level ${e.level}. ${effectText[e.id](e.level).spoken}.`);
      break;
    }
  }
});

// ---------- input
const canvas = $('space');
// Holding drives every Eon Laser in the fleet and its sound; letting go stops both.
function setHold(on: boolean) {
  if (on && !game.laserHeld) sfx.laserPressed();
  if (!on && game.laserHeld) renderer.laserReleased();
  game.setLaserHold(on);
}
// The Fire button's hold: it boosts for FIRE_HOLD_MS after the last press.
const FIRE_HOLD_MS = 1000;
let fireHold = 0;
// Ends the hold once no finger and no Fire press is keeping it on.
function easeHold() {
  if (!touching.size && !fireHold) setHold(false);
}
// Lets go of everything, for when the scene goes away and a finger's lift may never be reported.
function dropTouches() {
  touching.clear();
  clearTimeout(fireHold);
  fireHold = 0;
  setHold(false);
  duel.letGo();
  renderer.dragDrop();
}

// Tapping the scene fires an extra shot; dragging steers the ship (optional, it aims by itself).
const local = (ev: PointerEvent) => {
  const r = canvas.getBoundingClientRect();
  return [ev.clientX - r.left, ev.clientY - r.top] as const;
};
// Fingers on the scene right now: the Eon Laser stays boosted until the last one lifts.
const touching = new Set<number>();
canvas.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  sfx.unlockAudio();
  // in a duel a touch picks an enemy or fires; the ship still steers by dragging
  if (duel.on()) {
    duel.tap(...local(ev));
    canvas.setPointerCapture(ev.pointerId);
    renderer.dragStart(...local(ev), ev.pointerId);
    return;
  }
  // a tap on a passing crystal comet catches it instead of firing or steering
  if (renderer.cometAt(...local(ev))) {
    catchComet();
    return;
  }
  touching.add(ev.pointerId);
  // Ships with the Eon Laser are held down to boost the beam; everything else fires on tap.
  if (!game.shipFiresLaser()) game.tap(performance.now());
  if (game.fleetHasLaser()) setHold(true);
  tutorial.on('tap');
  log.count('sceneTouches');
  canvas.setPointerCapture(ev.pointerId);
  renderer.dragStart(...local(ev), ev.pointerId);
});
canvas.addEventListener('pointermove', (ev) => renderer.dragMove(...local(ev), ev.pointerId));
const lift = (ev: PointerEvent) => {
  duel.release();
  touching.delete(ev.pointerId);
  easeHold();
  return renderer.dragEnd(ev.pointerId);
};
canvas.addEventListener('pointerup', (ev) => {
  if (lift(ev)) log.count('steers');
});
canvas.addEventListener('pointercancel', lift);
document.addEventListener('keydown', (ev) => {
  if (document.querySelector('dialog[open]')) return;
  const step = 28;
  const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
  const m = moves[ev.key];
  if (m) {
    ev.preventDefault();
    renderer.nudge(m[0], m[1]);
  }
});
$('line-up').addEventListener('click', () => {
  if (!game.asteroid) {
    announcer.say('No asteroid yet.');
    return;
  }
  renderer.lineUp();
  log.count('lineUpButton');
  announcer.say('Lined up on the weak spot. Hits do extra damage until it moves.');
});
$('fire').addEventListener('click', () => {
  sfx.unlockAudio();
  // For the Eon Laser this button holds the boost for a second.
  if (game.fleetHasLaser()) {
    setHold(true);
    clearTimeout(fireHold);
    fireHold = window.setTimeout(() => {
      fireHold = 0;
      easeHold();
    }, FIRE_HOLD_MS);
  }
  if (!game.shipFiresLaser()) game.tap(performance.now());
  tutorial.on('tap');
});
challengeBtn.addEventListener('click', () => {
  sfx.unlockAudio();
  game.challengeBoss();
  // the button hides once the giant is back, so focus moves to the fire button
  if (game.canChallenge() === false) $('fire').focus();
});
// every tap, so audio paused in the background comes back on the first touch
document.addEventListener(
  'pointerdown',
  () => {
    sfx.unlockAudio();
    jukebox.prime();
  },
  { capture: true },
);
// a screen reader's double tap and the keyboard arrive as clicks and keys, not touches
for (const type of ['click', 'keydown']) document.addEventListener(type, () => jukebox.prime(), { capture: true });

// Reduced motion: the game's Motion setting, or the phone's own when it is set to follow it.
function reduceMotionNow(): boolean {
  const m = game.s.settings.motion;
  return m === 'reduce' || (m === 'device' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

// The opening show (launchShow.ts, over #launch in index.html) plays while the game warms up
// behind it (see the warm-up near the end of this file), until the show's own clock sends the
// ship off. While it covers the screen the game behind draws only every LAUNCH.coveredFrameMs.
// Pop-ups due at the start wait for it: afterLaunch runs them once it has gone.
const LAUNCH = { coveredFrameMs: 100 };
const launchRoot = document.getElementById('launch');
let launching = !!launchRoot;
let launchCovering = launching;
let launchEnding = false;
const launchWaiters: (() => void)[] = [];
const launchShow = launchRoot ? startLaunchShow(launchRoot, game.s.shipSkin, game.s.pilot, reduceMotionNow()) : null;
function afterLaunch(fn: () => void) {
  if (launching) launchWaiters.push(fn);
  else fn();
}
function endLaunch() {
  if (!launching || launchEnding || !launchShow) return;
  launchEnding = true;
  void launchShow.leave().then(() => {
    launchRoot!.remove();
    launching = false;
    launchWaiters.splice(0).forEach((fn) => fn());
  });
  // the game draws at full speed again as the ship blasts off
  void launchShow.ready.then((at) => setTimeout(() => (launchCovering = false), Math.max(0, at - performance.now())));
}

// Start screen: shown on open while sound is on but not yet allowed by the browser.
const startScreen = $<HTMLButtonElement>('start-screen');
if (game.s.settings.sound && !sfx.audioRunning()) {
  // the opening show has just named the game, so this screen greets the player instead
  const greet = hadSave ? 'Welcome Back' : 'Welcome, Pilot';
  startScreen.querySelector('.start-title')!.textContent = greet;
  startScreen.hidden = false;
  startScreen.setAttribute('aria-label', `${greet}. Start the game`);
  setTimeout(() => startScreen.focus(), 50);
}
function dismissStart() {
  sfx.unlockAudio();
  if (startScreen.hidden || startScreen.classList.contains('leaving')) return;
  startScreen.classList.add('leaving');
  setTimeout(() => (startScreen.hidden = true), 300);
}
startScreen.addEventListener('click', dismissStart);
// Any first tap or key (for example "Collect" on the Offline Earnings box) also clears it.
document.addEventListener('pointerdown', dismissStart, { once: true, capture: true });
document.addEventListener('keydown', dismissStart, { once: true, capture: true });
document.addEventListener('keydown', () => sfx.unlockAudio(), { capture: true });
// the bottom ad banner, until No Ads is bought
startBanner(() => !game.noAds());

// ---------- menus that arrive in later updates
document.querySelectorAll<HTMLButtonElement>('.side-btn[data-soon]').forEach((b) => {
  const name = b.dataset.soon!;
  b.setAttribute('aria-disabled', 'true');
  b.setAttribute('aria-label', `${name}, coming soon`);
  b.addEventListener('click', () => {
    sfx.unlockAudio();
    sfx.sfxDenied();
    announcer.say(`${name} is coming in a later update.`);
    toast(`${name} is coming soon!`);
  });
});

// A short message over the scene. Parts given as { text, color } are drawn in that colour
// (for example a weapon's name in its rarity colour).
export type { ToastPart } from './toastPart';
// the plain words of a toast that names something in its rarity colour (a pale sky blue)
const TOAST_PLAIN = '#a8ecff';
// how long a toast stays, matching its animation in style.css
const TOAST_MS = 1800;
// the gap between two toasts up at once, and between a toast and the open menu or the screen's edge
const TOAST_GAP = 6;
const TOAST_EDGE = 12;
const toastsUp: HTMLElement[] = [];

// Sits a toast where it can be read: under any toast still up, and beside the side menu when that's
// open over the play screen.
function placeToast(t: HTMLElement) {
  const app = $('app');
  const home = t.parentElement;
  const last = toastsUp.filter((o) => o.parentElement === home).pop();
  if (home === app && inOrbit() && !sideNav.classList.contains('shut')) {
    const a = app.getBoundingClientRect();
    const m = sideList.getBoundingClientRect();
    const right = app.classList.contains('menu-right');
    const from = right ? TOAST_EDGE : m.right - a.left + TOAST_EDGE;
    const to = right ? m.left - a.left - TOAST_EDGE : a.width - TOAST_EDGE;
    const half = t.offsetWidth / 2;
    if (a.width / 2 - half < from || a.width / 2 + half > to) {
      t.classList.add('beside');
      t.style.left = `${(from + to) / 2}px`;
      t.style.maxWidth = `${to - from}px`;
    }
  }
  if (last) t.style.top = `${last.offsetTop + last.offsetHeight + TOAST_GAP}px`;
}

// An open dialog covers everything outside it, so a toast goes inside the one on top: the dialog
// that a point mid-screen lands on (its backdrop counts as part of it).
const toastHome = () => document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest<HTMLElement>('dialog[open]') ?? $('app');

// Toasts in a dialog that closes finish over whatever is under it.
document.addEventListener('close', (e) => {
  for (const o of toastsUp.filter((o) => o.parentElement === e.target)) {
    o.style.animationDelay = `${Number(o.dataset.at) - performance.now()}ms`;
    o.style.top = '';
    toastHome().append(o);
  }
}, true);

// Whether the player is looking at orbit itself: no colony, raid, menu or opening show over it.
const orbitClear = () => inOrbit() && !launching && startScreen.hidden && !$('app').classList.contains('in-duel') && !document.querySelector('dialog[open]');

// News from the asteroid field (parts found, giants broken, regions opened, orders done) shows over
// orbit only, never over a menu, the colony or a raid. News worth keeping waits until the player is
// back, the newest ORBIT_KEEP of it; the rest is let go.
const ORBIT_KEEP = 3;
const ORBIT_CHECK_MS = 400;
const orbitWaiting: (() => void)[] = [];
function whenInOrbit(show: () => void, keep = true) {
  if (orbitClear()) show();
  else if (keep) orbitWaiting.splice(0, Math.max(0, orbitWaiting.push(show) - ORBIT_KEEP));
}
setInterval(() => {
  if (orbitWaiting.length && orbitClear()) orbitWaiting.splice(0).forEach((show) => show());
}, ORBIT_CHECK_MS);
const orbitToast = (text: ToastPart | ToastPart[], keep = true) => whenInOrbit(() => toast(text, true), keep);

// `orbit` marks news from the asteroid field, hidden if the player leaves orbit while it is up.
function toast(text: ToastPart | ToastPart[], orbit = false) {
  const t = document.createElement('div');
  t.className = orbit ? 'toast orbit' : 'toast';
  t.setAttribute('aria-hidden', 'true');
  for (const part of Array.isArray(text) ? text : [text]) {
    if (typeof part === 'string') t.append(part);
    else if ('coin' in part) t.append(...withCoin(part.coin));
    else {
      const span = document.createElement('span');
      span.textContent = part.text;
      // Common's grey-white reads as plain white on the dark scene
      span.style.color = part.color === RARITY.common.color ? '#ffffff' : part.color;
      t.append(span);
    }
  }
  // the same words again take the place of the first
  const drop = (o: HTMLElement) => {
    o.remove();
    const i = toastsUp.indexOf(o);
    if (i >= 0) toastsUp.splice(i, 1);
  };
  toastsUp.filter((o) => o.textContent === t.textContent).forEach(drop);
  t.dataset.at = String(performance.now());
  toastHome().append(t);
  placeToast(t);
  toastsUp.push(t);
  setTimeout(() => drop(t), TOAST_MS);
}

// ---------- the side menu: a tab at the left edge slides the menu buttons out and back
const sideNav = document.querySelector<HTMLElement>('.side')!;
const sideList = $('side-list');
const sideToggle = $('side-toggle');
function setSide(open: boolean) {
  sideNav.classList.toggle('shut', !open);
  sideList.inert = !open;
  sideToggle.setAttribute('aria-expanded', String(open));
  renderer.setSideOpen(open);
}
sideToggle.addEventListener('click', () => {
  sfx.sfxUpgrade();
  setSide(sideNav.classList.contains('shut'));
  if (!sideNav.classList.contains('shut')) tutorial.on('menu');
});
// ---------- Hangar and Skins
const menus = initMenus({
  calm: reduceMotionNow,
  game,
  speak: (t) => announcer.say(t),
  toast,
  sound: { ok: sfx.sfxUpgrade, no: sfx.sfxDenied, crate: sfx.sfxCrate, merge: sfx.sfxMerge },
  save,
  log: (k, data) => log.event(k, data),
});
$('open-hangar').addEventListener('click', () => {
  sfx.unlockAudio();
  log.event('open-hangar');
  menus.openHangar();
  if (!tutorial.on('hangar')) tips.show('hangar');
});
// After No Ads: how long the thank-you shows before the restart note, and before the restart.
const NO_ADS_RESTART = { noteMs: 1800, restartMs: 3600 };
const shop = initShop({
  game,
  speak: (t) => announcer.say(t),
  toast,
  sound: { ok: sfx.sfxUpgrade, no: sfx.sfxDenied, claim: sfx.sfxCollect },
  save,
  log: (k, data) => log.event(k, data),
  changed: () => {
    refreshHud();
    menus.refresh();
  },
  // The banner is removed for good, then the game saves and starts again from its title screen,
  // so the screen is laid out fresh without the ad strip and nothing the ad left running stays.
  adsGone: () => {
    window.setTimeout(() => {
      announcer.say('Ads removed. Restarting the game to finish.');
      toast('Ads removed. Restarting...');
    }, NO_ADS_RESTART.noteMs);
    window.setTimeout(async () => {
      save();
      await endAds();
      location.reload();
    }, NO_ADS_RESTART.restartMs);
  },
});
const ranksDlg = $<HTMLDialogElement>('ranks');
const ranks = initLeaderboard({
  game, dlg: ranksDlg, save, speak: (t) => announcer.say(t), cloud: () => cloud!,
});
cloud = initCloud({
  game, save,
  apply: (s) => {
    // the account's game takes over; the time since it was last played counts as time away
    const away = Math.max(0, (Date.now() - s.lastSeen) / 1000);
    if (welcome.open) welcome.close();
    awaySeconds = 0;
    storageFull = false;
    game.loadSave(s, true);
    applyAway(away);
    save();
    if (game.s.coinNote) tips.show('coins');
  },
  speak: (t) => announcer.say(t),
  toast,
  lost: () => ranks.lost(),
});
// back from signing in with Google or Apple: the Profile screen opens once the game is up
afterLaunch(() => ranks.watch());
$('open-ranks').addEventListener('click', () => {
  sfx.unlockAudio();
  ranks.open();
});
$('open-shop').addEventListener('click', () => {
  sfx.unlockAudio();
  shop.open();
  tips.show('shop');
});
let command: Command | null = null;
const home = new Homestead(game);
const notify = initNotify(game, home);
notify.clear();
const stations = initStations({
  game,
  home,
  calm: reduceMotionNow,
  speak: (t) => announcer.say(t),
  toast,
  sound: { ok: sfx.sfxUpgrade, no: sfx.sfxDenied, claim: sfx.sfxCollect, crate: sfx.sfxCrate },
  save,
  log: (k, data) => {
    log.event(k, data);
    // the first crop planted or reward claimed is when reminders start to matter
    if (k === 'plant' || k === 'daily' || k === 'ration' || k === 'scout') void notify.askOnce();
  },
  changed: () => {
    refreshHud();
    colony.refresh();
    menus.refresh();
  },
  command: () => command,
  // the fleet warps out of the colony into the region just picked
  travelled: (i) => {
    const name = REGIONS[i].name;
    warp(null, `Warping to ${name}`, 'i-hangar', renderer.reduceMotion, () => {
      renderer.setRegion(i);
      colony.leave();
      refreshHud();
      refreshUpgrades(true);
      menus.refresh();
    });
    buzz([30, 40, 60]);
    announcer.say(`Warping to ${name}.`);
  },
});
const colony = initColony({
  game,
  openStation: (which, section) => {
    sfx.unlockAudio();
    stations.open(which, section);
    tips.show(which);
  },
  speak: (t) => announcer.say(t),
  toast,
  sound: { claim: sfx.sfxCollect, no: sfx.sfxDenied, open: sfx.sfxCollect, hello: sfx.sfxHello },
  buzz,
  save,
  log: (k, data) => log.event(k, data),
  onEnter: () => {
    game.s.colonySeenAt = Date.now();
    // after the colony has taken focus, so closing the tip goes back to the colony
    setTimeout(() => tips.show('colony'), 0);
    $('app').classList.add('in-colony');
    // the Colony's gear sits exactly where the belt's gear is
    const beltGear = $('open-settings').getBoundingClientRect();
    const colGear = $('colony-settings');
    colGear.style.marginLeft = '0px';
    colGear.style.marginLeft = `${Math.round(beltGear.left - colGear.getBoundingClientRect().left)}px`;
    dropTouches();
    renderer.setShown(false);
    sfx.setBeltMuted(true);
    music.setScene('colony');
    jukebox.setOrbit(false);
  },
  onLeave: () => {
    game.s.colonySeenAt = Date.now();
    $('app').classList.remove('in-colony');
    renderer.setShown(true);
    sfx.setBeltMuted(false);
    music.setScene('belt');
    jukebox.setOrbit(true);
    log.event('leave-colony');
    // the Back button is gone with the colony: focus lands on the Colony button, or the fire button if the menu is tucked away
    const colonyBtn = $('open-colony');
    (colonyBtn.offsetParent && getComputedStyle(colonyBtn).visibility !== 'hidden' ? colonyBtn : $('fire')).focus();
  },
});
// A raid's duel, flown in the orbit view while mining waits.
const duel = initDuel({
  game,
  renderer,
  speak: (t) => announcer.say(t),
  sound: { shot: (tap, drone) => sfx.sfxShot(tap, drone, false), boom: () => sfx.sfxBreak(0, false, 0), count: sfx.sfxCount, barrage: sfx.sfxBarrage, meteors: sfx.sfxMeteors },
  myName: () => command?.colonyName() ?? 'Your Fleet',
});
// The Command Center: its reveal, its screen and raids.
command = initCommand({
  game,
  scene: () => colony.scene,
  speak: (t) => announcer.say(t),
  toast,
  inOrbit: (show) => whenInOrbit(show),
  sound: { ok: sfx.sfxUpgrade, no: sfx.sfxDenied, claim: sfx.sfxCollect, crate: sfx.sfxCrate, hammer: sfx.sfxHammer },
  duel,
  save,
  changed: () => {
    refreshHud();
    colony.refresh();
    menus.refresh();
  },
  log: (k, data) => log.event(k, data),
  calm: reduceMotionNow,
  busy: () => welcome.open || dailyDlg.open || tips.isOpen() || tutorial.active() || launching || !!document.querySelector('dialog[open]'),
  inColony: () => colony.isActive(),
  enterColony: () => colony.enter(),
  leaveColony: () => colony.leave(),
  openMenu: () => stations.open('depot'),
  closeMenu: () => document.querySelectorAll<HTMLDialogElement>('dialog.sheet[open]').forEach((dl) => dl.close()),
  openProfile: () => ranks.open(),
});
setInterval(() => command?.pump(), 3000);
// Regions: the list of regions of space to travel to.
$('open-regions').addEventListener('click', () => {
  sfx.unlockAudio();
  if (game.s.maxSector < REGION_UNLOCK[1]) {
    sfx.sfxDenied();
    announcer.say(`Regions open when you reach sector ${REGION_UNLOCK[1]}.`);
    toast(`Reach sector ${REGION_UNLOCK[1]} to travel to other regions`);
    return;
  }
  stations.open('docks');
  tips.show('docks');
});
$('open-colony').addEventListener('click', () => {
  sfx.unlockAudio();
  if (!game.colonyOpen()) {
    sfx.sfxDenied();
    announcer.say(`The colony opens when you reach sector ${COLONY.unlockSector}.`);
    toast(`Reach sector ${COLONY.unlockSector} to open the colony`);
    return;
  }
  warp($('open-colony'), 'Heading Home', 'i-colony', renderer.reduceMotion, () => colony.enter());
});


// ---------- settings
const settingsDlg = $<HTMLDialogElement>('settings');
const st = () => game.s.settings;

// Applies every setting to the sound, the renderers and the page.
function applySettings() {
  const s = st();
  sfx.setSound(s.sound);
  sfx.setVolume(s.volume / 100);
  sfx.setSoundsVolume(s.soundsVolume / 100);
  // the side menu and its tab on the chosen edge; the Challenge tab takes the other one
  const right = s.menuSide === 'right';
  $('app').classList.toggle('menu-right', right);
  renderer.sideRight = right;
  // every size in the interface counts from the root size, so this scales all text at once
  document.documentElement.style.fontSize = `${TEXT_SCALE[s.textSize] * 100}%`;
  document.documentElement.classList.toggle('ts-big', s.textSize !== 'normal');
  document.documentElement.classList.toggle('hc', s.highContrast);
  renderer.setTextScale(TEXT_SCALE[s.textSize]);
  renderer.colourBlind = s.colourBlind;
  setPartLetters(s.colourBlind);
  sfx.setMono(s.monoAudio);
  requestAnimationFrame(() => upgradeButtons.forEach(fitCard));
  setExactMoney(s.exactAmounts);
  sfx.setGroups({ ship: s.soundShip, drone: s.soundDrone, asteroid: s.soundAsteroid, ui: s.soundUi });
  music.setMusic(s.music);
  jukebox.setMusic(s.music);
  jukebox.setVolume(s.musicVolume / 100);
  music.setMusicVolume(s.musicVolume / 100);
  music.setAmbience(s.ambience);
  const reduce = reduceMotionNow();
  renderer.reduceMotion = reduce;
  renderer.opts.shake = s.shake && !reduce;
  renderer.opts.numbers = s.damageNumbers;
  renderer.opts.clean = s.damageStyle === 'clean';
  renderer.opts.effects = s.effects;
  renderer.opts.swipe = s.swipeSensitivity / 100;
  colony.setReduceMotion(reduce);
  document.documentElement.classList.toggle('reduce-motion', reduce);
  renderer.setEco(s.eco);
  jukebox.reduceMotion = reduce;
  jukebox.eco = s.eco;
  colony.setEco(s.eco);
  document.documentElement.classList.toggle('eco', s.eco);
  document.querySelectorAll('.eon-glow, .eon-spark, .eon-spin, .eon-flare').forEach((el) => el.classList.toggle('still', s.eco));
  setAttr(ecoBtn, 'aria-pressed', String(s.eco));
  setAttr(ecoBtn, 'aria-label', s.eco ? 'Eco Mode, on' : 'Eco Mode, off');
}

// The Eco switch under the settings gear (also in Settings). A tap flips the button at once;
// the scene is rebuilt, saved and announced once the taps stop, so rapid tapping costs nothing.
const ECO_SETTLE_MS = 350;
const ecoBtn = $<HTMLButtonElement>('eco-btn');
let ecoTimer = 0;
ecoBtn.addEventListener('click', () => {
  sfx.unlockAudio();
  const s = st();
  s.eco = !s.eco;
  setAttr(ecoBtn, 'aria-pressed', String(s.eco));
  setAttr(ecoBtn, 'aria-label', s.eco ? 'Eco Mode, on' : 'Eco Mode, off');
  sfx.sfxUpgrade();
  window.clearTimeout(ecoTimer);
  ecoTimer = window.setTimeout(() => {
    applySettings();
    announcer.say(s.eco
      ? 'Eco Mode on. Saves battery: 30 frames a second, calmer effects, and your fleet fires fewer, stronger shots for the same damage.'
      : 'Eco Mode off. Full speed and full effects.');
    toast(s.eco ? 'Eco Mode on' : 'Eco Mode off');
    log.event('setting', { key: 'eco', on: s.eco });
    save();
  }, ECO_SETTLE_MS);
});

const checks: [string, keyof Settings][] = [
  ['set-sound', 'sound'], ['set-snd-ship', 'soundShip'], ['set-snd-drone', 'soundDrone'], ['set-snd-asteroid', 'soundAsteroid'],
  ['set-snd-ui', 'soundUi'], ['set-shake', 'shake'], ['set-contrast', 'highContrast'], ['set-colourblind', 'colourBlind'], ['set-mono', 'monoAudio'], ['set-captions', 'captions'], ['set-autoboss', 'autoBoss'], ['set-raidhints', 'raidHints'],
  ['set-autoequip', 'autoEquip'], ['set-confirm', 'confirmCrystals'], ['set-haptics', 'haptics'], ['set-exact', 'exactAmounts'],
  ['set-eco', 'eco'], ['set-music', 'music'], ['set-ambience', 'ambience'], ['set-notify', 'notifications'], ['set-offline', 'startOffline'],
];
const radios: [string, keyof Settings][] = [['dmgnum', 'damageNumbers'], ['dmgstyle', 'damageStyle'], ['effects', 'effects'], ['speech', 'speech'], ['menuside', 'menuSide'], ['textsize', 'textSize'], ['speechpace', 'speechPace']];
const volume = $<HTMLInputElement>('set-volume');
const musicVolume = $<HTMLInputElement>('set-music-volume');
const soundVolume = $<HTMLInputElement>('set-sound-volume');
soundVolume.addEventListener('input', () => {
  st().soundsVolume = Number(soundVolume.value);
  applySettings();
  setText($('set-sound-volume-value'), `${st().soundsVolume}%`);
  soundVolume.setAttribute('aria-valuetext', `${st().soundsVolume} percent`);
});
soundVolume.addEventListener('change', () => {
  // a short blip so the new level can be heard
  sfx.sfxUpgrade();
  save();
});
musicVolume.addEventListener('input', () => {
  st().musicVolume = Number(musicVolume.value);
  applySettings();
  setText($('set-music-volume-value'), `${st().musicVolume}%`);
  musicVolume.setAttribute('aria-valuetext', `${st().musicVolume} percent`);
});
musicVolume.addEventListener('change', () => save());
const motion = $<HTMLInputElement>('set-motion');
const swipe = $<HTMLInputElement>('set-swipe');
swipe.addEventListener('input', () => {
  st().swipeSensitivity = Number(swipe.value);
  applySettings();
  setText($('set-swipe-value'), `${st().swipeSensitivity}%`);
  swipe.setAttribute('aria-valuetext', `${st().swipeSensitivity} percent`);
});
swipe.addEventListener('change', () => {
  log.event('setting', { key: 'swipeSensitivity', value: st().swipeSensitivity });
  save();
});

function fillSettings() {
  const s = st();
  for (const [id, key] of checks) $<HTMLInputElement>(id).checked = s[key] as boolean;
  for (const [name, key] of radios) settingsDlg.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`).forEach((r) => (r.checked = r.value === s[key]));
  swipe.value = String(s.swipeSensitivity);
  setText($('set-swipe-value'), `${s.swipeSensitivity}%`);
  swipe.setAttribute('aria-valuetext', `${s.swipeSensitivity} percent`);
  volume.value = String(s.volume);
  setText($('set-volume-value'), `${s.volume}%`);
  volume.setAttribute('aria-valuetext', `${s.volume} percent`);
  soundVolume.value = String(s.soundsVolume);
  setText($('set-sound-volume-value'), `${s.soundsVolume}%`);
  soundVolume.setAttribute('aria-valuetext', `${s.soundsVolume} percent`);
  soundVolume.disabled = !s.sound;
  musicVolume.value = String(s.musicVolume);
  setText($('set-music-volume-value'), `${s.musicVolume}%`);
  musicVolume.setAttribute('aria-valuetext', `${s.musicVolume} percent`);
  musicVolume.disabled = !s.music;
  motion.checked = s.motion === 'reduce' || (s.motion === 'device' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  // the sound groups only matter while sound is on
  $('set-groups').classList.toggle('off', !s.sound);
  volume.disabled = !s.sound;
}

for (const [id, key] of checks) {
  $<HTMLInputElement>(id).addEventListener('change', (e) => {
    (st() as unknown as Record<string, unknown>)[key] = (e.target as HTMLInputElement).checked;
    if (key === 'autoEquip') game.tidy();
    if (key === 'notifications' && st().notifications) void notify.askOnce();
    if (key === 'startOffline') cloud?.offlineChanged();
    applySettings();
    fillSettings();
    log.event('setting', { key, on: (e.target as HTMLInputElement).checked });
    save();
  });
}
for (const [name, key] of radios) {
  settingsDlg.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`).forEach((r) =>
    r.addEventListener('change', () => {
      (st() as unknown as Record<string, unknown>)[key] = r.value;
      applySettings();
      log.event('setting', { key, value: r.value });
      save();
    }),
  );
}
volume.addEventListener('input', () => {
  st().volume = Number(volume.value);
  applySettings();
  setText($('set-volume-value'), `${st().volume}%`);
  volume.setAttribute('aria-valuetext', `${st().volume} percent`);
});
volume.addEventListener('change', () => {
  // a short blip so the new level can be heard
  sfx.sfxUpgrade();
  save();
});
motion.addEventListener('change', () => {
  st().motion = motion.checked ? 'reduce' : 'full';
  applySettings();
  save();
});

applySettings();
music.initMusic();
// reminders exist only in the phone apps
$('set-notify').closest('label')!.hidden = !notify.native;

// the gear on the belt and the one on the Colony screen open the same Settings
const openSettings = () => {
  fillSettings();
  // every section starts folded each time Settings opens
  document.querySelectorAll<HTMLDetailsElement>('#settings .set-fold').forEach((d) => (d.open = false));
  settingsDlg.showModal();
};
$('open-settings').addEventListener('click', openSettings);
$('colony-settings').addEventListener('click', openSettings);

// Developer panel (prototype only).
let speed = 1;
let overlayOn = false;
const dev = initDevPanel({
  game,
  comet: () => sendComet(),
  command: () => command,
  resetTutorial: () => tutorial.reset(),
  renderer,
  save,
  applyAway: (secs) => applyAway(secs),
  speak: (t) => announcer.say(t),
  toast,
  log: (k, data) => log.event(k, data),
  logStatus: () => log.status(),
  flushLog: () => log.flush(),
  speed: { get: () => speed, set: (n) => (speed = n) },
  overlay: {
    get: () => overlayOn,
    set: (on) => {
      overlayOn = on;
      $('dev-overlay').hidden = !on;
    },
  },
});
// only the browser version offers the app download
if (!Capacitor.isNativePlatform()) $('get-app').hidden = false;

// the game's version and build number at the foot of Settings
$('app-version').textContent = `Version ${__APP_VERSION__}, Build ${__BUILD_NUMBER__}`;

// store builds leave the Developer Panel out
if (__STORE__) $('open-dev').remove();
else $('open-dev').addEventListener('click', () => {
  settingsDlg.close();
  dev.open();
});
$('dev').querySelector('.sheet-close')!.addEventListener('click', () => closePopup($('dev') as HTMLDialogElement));

$('settings-close').addEventListener('click', () => {
  closePopup(settingsDlg);
  save();
});

// ---------- offline earnings
const welcome = $<HTMLDialogElement>('welcome');
// how long the player was really away, and whether storage filled before they came back
let awaySeconds = 0;
let storageFull = false;

function applyAway(seconds: number) {
  const r = game.offlineEarnings(seconds);
  if (r.credits <= 0) {
    // Short breaks are paid quietly, at the offline rate.
    if (seconds > 0 && seconds < BALANCE.offlineMinSeconds) game.addCredits(game.incomePerSecond(false) * game.perks().offline * seconds);
    showOffline();
    return;
  }
  // raiders who beat the fleet while away took their share from the rovers
  const took = game.payRaiders(r.credits);
  game.s.pendingRaided = (game.s.pendingRaided ?? 0) + took;
  game.s.pendingOffline = (game.s.pendingOffline ?? 0) + r.credits - took;
  game.s.pendingSeconds = (game.s.pendingSeconds ?? 0) + r.seconds;
  awaySeconds += seconds;
  storageFull ||= seconds > r.seconds;
  save();
  showOffline();
}

// shows the Offline Earnings box while anything is waiting to be collected
function showOffline() {
  const coins = game.s.pendingOffline ?? 0;
  if (coins <= 0) return;
  // after a reload only the paid time is known, so that stands in for the time away
  const away = Math.max(awaySeconds, game.s.pendingSeconds ?? 0);
  const cap = game.offlineHours() * 3600;
  const sayFull = storageFull ? ` before storage filled at ${saySpan(cap)}` : '';
  const took = game.s.pendingRaided ?? 0;
  // what a screen reader hears; the pieces drawn below are hidden from it
  const said = document.createElement('span');
  said.className = 'sr-only';
  said.textContent = `Away for ${saySpan(away)}. Earned ${sayMoney(coins)} coins${sayFull}.${took > 0 ? ` Raiders took ${sayMoney(took)} coins from your rovers.` : ''}`;
  const look = document.createElement('div');
  look.setAttribute('aria-hidden', 'true');
  look.className = 'wb-look';
  const icon = (id: string) => {
    const i = document.createElement('span');
    i.className = 'wb-icon';
    i.innerHTML = `<svg><use href="#${id}"/></svg>`;
    return i;
  };
  // the amount sits in the box's night-sky header
  const num = document.createElement('b');
  $('welcome-amount').replaceChildren('+', num, icon('i-coin'));
  const chips = document.createElement('div');
  chips.className = 'wb-chips';
  const chip = (cls: string, id: string, text: string) => {
    const c = document.createElement('span');
    c.className = 'wb-chip' + cls;
    c.append(icon(id), text);
    return c;
  };
  chips.append(chip('', 'i-clock', `Away ${shortSpan(away)}`));
  if (storageFull) chips.append(chip(' full', 'i-lock', `Full at ${shortSpan(cap)}`));
  look.append(chips);
  if (took > 0) {
    const raid = document.createElement('p');
    raid.className = 'wb-raid';
    const line = document.createElement('span');
    line.append('Raiders took ', ...withCoin(money(took)), ' from your rovers');
    raid.append(icon('i-bolt'), line);
    look.append(raid);
  }
  $('welcome-text').replaceChildren(said, look);
  welcome.classList.toggle('calm', reduceMotionNow());
  // the amount counts up from nothing as the box opens
  num.textContent = money(coins);
  if (!reduceMotionNow()) {
    const t0 = performance.now(), span = 900;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / span);
      num.textContent = money(coins * (1 - Math.pow(1 - k, 3)));
      if (k < 1 && num.isConnected) requestAnimationFrame(tick);
    };
    num.textContent = money(0);
    requestAnimationFrame(tick);
  }
  if (!welcome.open) welcome.showModal();
}

// pays what's waiting (times mult) and returns how much that was
function collectOffline(mult: number) {
  const paid = (game.s.pendingOffline ?? 0) * mult;
  game.addCredits(paid);
  log.event('offline-collect', { credits: Math.round(paid), doubled: mult > 1 });
  game.s.pendingOffline = 0;
  game.s.pendingSeconds = 0;
  game.s.pendingRaided = 0;
  awaySeconds = 0;
  storageFull = false;
  closePopup(welcome);
  sfx.sfxCollect();
  save();
  return paid;
}
$('welcome-collect').addEventListener('click', () => {
  sfx.unlockAudio();
  collectOffline(1);
});
// watching a rewarded ad doubles what the fleet earned while away
let adPlaying = false;
function hushForAd(on: boolean) {
  if (on) {
    jukebox.setVisible(false);
    sfx.suspendAudio();
  } else if (running) {
    // put away as well, the game brings its own sound back when it returns
    jukebox.setVisible(true);
    sfx.resumeAudio();
  }
}
$('welcome-double').addEventListener('click', async () => {
  sfx.unlockAudio();
  if (adPlaying) return;
  adPlaying = true;
  await needsNet('Watching an ad', async () => {
    for (;;) {
      const result = await showRewarded((t) => announcer.say(t), hushForAd);
      if (result === 'watched') {
        const doubled = collectOffline(2);
        announcer.say(`Doubled! Collected ${sayMoney(doubled)} coins.`);
        toast({ coin: `+${money(doubled)}` });
        return;
      }
      sfx.sfxDenied();
      // a failed ad can be tried again; one closed early just explains
      if (!(await netNote(result === 'failed' ? 'ad-failed' : 'ad-closed'))) return;
    }
  });
  adPlaying = false;
});

// ---------- daily supplies
// Offered once a day when the game opens (after the Offline Earnings box), and from the Depot.
const dailyDlg = $<HTMLDialogElement>('daily');
// how long the Daily Supplies box stays open after Claim, for its tick and jump to play
const DAILY_CLAIM_MS = 750;
let dailyShownDay = -1;
function offerDaily() {
  const today = game.dayOf(Date.now());
  if (!game.dailyReady() || dailyShownDay === today || dailyDlg.open) return;
  if (welcome.open || tips.isOpen() || tutorial.active() || document.querySelector('dialog.sheet[open]')) return;
  dailyShownDay = today;
  const idx = game.dailyIndex();
  // the track: a dot a day, filled as far as today
  const cal = $('daily-cal');
  cal.replaceChildren(...DAILY.map((r, k) => dayDot(game, r, k, k < idx ? 'done' : k === idx ? 'today' : '')));
  cal.style.setProperty('--done', String(idx / (DAILY.length - 1)));
  const t = dailyText(game, DAILY[idx]);
  const gift = (into: HTMLElement, of: typeof t) => {
    if (of.coin) into.replaceChildren(...withCoin(of.short));
    else into.textContent = of.short;
    return into;
  };
  // the spotlight: today's reward in front of the rays, which day it is, and what it gives
  const burst = document.createElement('span');
  burst.className = 'dh-burst';
  const rays = document.createElement('span');
  rays.className = 'wb-rays';
  burst.append(rays, dayIcon(game, DAILY[idx], 60));
  const head = document.createElement('span');
  head.className = 'dh-day';
  head.textContent = `Day ${idx + 1} of ${DAILY.length}`;
  const what = document.createElement('span');
  what.className = 'dh-what';
  $('daily-hero').replaceChildren(burst, head, gift(what, t));
  $('daily-next').replaceChildren('Tomorrow: ', gift(document.createElement('b'), dailyText(game, DAILY[(idx + 1) % DAILY.length])));
  dailyDlg.classList.toggle('calm', reduceMotionNow());
  dailyDlg.classList.remove('claimed');
  $('daily-claim').setAttribute('aria-label', `Claim day ${idx + 1}: ${t.spoken}`);
  dailyDlg.showModal();
  log.event('daily-offered', { day: idx + 1 });
}
$('daily-claim').addEventListener('click', () => {
  sfx.unlockAudio();
  const day = game.dailyIndex() + 1;
  const r = DAILY[game.dailyIndex()];
  const t = dailyText(game, r);
  if (game.claimDaily()) {
    sfx.sfxCollect();
    buzz([15, 30, 15]);
    const gained = () => toast(t.coin ? { coin: `+${t.short}` } : `+${t.short}`);
    announcer.say(`Day ${day} supplies: ${t.spoken}! Come back tomorrow for day ${(day % DAILY.length) + 1}.`);
    log.event('daily', { day, kind: r.kind, from: 'popup' });
    if (r.kind === 'crystals' && !colony.isActive()) renderer.crystalDrop(Math.min(10, r.n));
    save();
    refreshHud();
    menus.refresh();
    void notify.askOnce();
    // today's dot is ticked off and the reward jumps before the box closes
    if (!reduceMotionNow()) {
      const today = $('daily-cal').children[day - 1];
      today?.replaceWith(dayDot(game, r, day - 1, 'done just'));
      dailyDlg.classList.add('claimed');
      window.setTimeout(() => {
        closePopup(dailyDlg);
        gained();
      }, DAILY_CLAIM_MS);
      return;
    }
    gained();
  }
  closePopup(dailyDlg);
});
$('daily-later').addEventListener('click', () => closePopup(dailyDlg));

// ---------- one-time pop-ups
// They wait for the Offline Earnings box and daily supplies; daily supplies wait for them in turn.
initPopups();
liveCrystals();
initLitWallet();
initBackButton(save);
tidyWrapping();
evenGrids();
initNet({ speak: (t) => announcer.say(t), toast: (t) => orbitToast(t, false) });
const tips = initTips({
  dlg: $<HTMLDialogElement>('tip'),
  seen: () => game.s.seen,
  markSeen: (id) => {
    game.s.seen.push(id);
    if (id === 'coins') delete game.s.coinNote;
    log.event('tip', { id });
    save();
  },
  busy: () => welcome.open || dailyDlg.open || launching,
  closed: () => setTimeout(offerDaily, 400),
});
welcome.addEventListener('close', () => {
  tips.pump();
  setTimeout(offerDaily, 400);
});
dailyDlg.addEventListener('close', () => setTimeout(tips.pump, 300));
// the first-time tutorial; a save with "intro" in its seen list has had its welcome
const tutorial = initTutorial({
  seen: () => game.s.seen,
  markSeen: (id) => {
    if (game.s.seen.includes(id)) return;
    game.s.seen.push(id);
    log.event('tip', { id });
    save();
  },
  say: (t) => announcer.now(t),
  busy: () => !!document.querySelector('dialog[open]') || colony.isActive() || !startScreen.hidden || launching,
  hangarFree: () => document.querySelectorAll('dialog[open]').length === 1 && !!document.querySelector('#hangar[open]'),
  fire: () => $('fire').click(),
  buyOne: () => document.querySelector<HTMLButtonElement>('.buy-amount button[data-amount="1"]')?.click(),
  showCards: () => cardsTucked && setCardsTucked(false),
  tuckMenu: () => setSide(false),
  path: (on) => { renderer.steerPath = on; },
  canBuy: () => UPGRADES.some((u) => { const q = game.quote(u.id, 1); return q.count > 0 && q.total <= game.s.credits; }),
  aligned: () => game.weakAligned,
  points: () => renderer.tutorialPoints(),
  done: () => setTimeout(offerDaily, 800),
});
$('hangar').addEventListener('close', () => tutorial.on('hangarClose'));
// saves already past the first region boundary hear about regions once
if (game.s.maxSector >= REGION_UNLOCK[1]) tips.show('region-open');
// a save whose coins were just brought to today's scale
if (game.s.coinNote) tips.show('coins');

// ---------- crystal comets
// Comets fly from the region named in COMETS.fromRegion outwards. The wait counts only time spent
// watching those regions: at least COMETS.minMinutes, plus a random extra averaging
// COMETS.extraMeanMinutes. Each Comet Magnet in the fleet makes the wait run that much faster.
const cometWait = () => (COMETS.minMinutes - Math.log(1 - Math.random()) * COMETS.extraMeanMinutes) * 60;
let cometIn = cometWait();
const catchBtn = $<HTMLButtonElement>('catch-comet');
function sendComet() {
  if (!game.reserveComet(COMETS.crystals)) return;
  renderer.spawnComet(COMETS.seconds);
  if (!renderer.cometActive()) {
    game.releaseComet(COMETS.crystals);
    return;
  }
  catchBtn.hidden = false;
  sfx.sfxCometAppear();
  caption('Crystal comet whoosh');
  announcer.say('A crystal comet is streaking past! Tap it, or use Catch the crystal comet.');
  log.event('comet-seen');
}
function catchComet() {
  if (!renderer.cometActive()) return;
  const n = COMETS.crystals;
  catchBtn.hidden = true;
  game.s.crystals += n;
  renderer.catchComet(n);
  sfx.sfxCometBreak();
  buzz([15, 30, 15]);
  announcer.say(`Caught the crystal comet! Plus ${n} Eon Crystal${n === 1 ? '' : 's'}.`);
  log.event('comet-caught', { crystals: n });
  save();
}
renderer.onCometGone = () => {
  if (!catchBtn.hidden) {
    log.event('comet-missed');
    game.releaseComet(COMETS.crystals);
  }
  catchBtn.hidden = true;
};
catchBtn.addEventListener('click', () => {
  sfx.unlockAudio();
  catchComet();
});

// ---------- loop
let last = performance.now();
let hudTimer = 0;
let saveTimer = 0;
let running = true;
let frames = 0;
let fpsFrom = performance.now();
let fpsCount = 0;

// Eco mode draws at 30 frames a second: frames that come sooner are skipped, and the next
// one moves everything on by the full time since the last, so motion keeps its speed.
const ECO_FRAME_MS = 1000 / 30;
// The most frames drawn a second. A faster screen (120 a second on many phones) would have the
// game draw twice as often for no gain a player can see here, and run the phone hot.
const MAX_FPS = 60;
// a frame arriving sooner than this after the last one drawn is skipped (the slack lets a
// 90-a-second screen keep its own pace)
const MIN_FRAME_MS = 1000 / MAX_FPS - 6;
// how long the last frame spent moving the game on, before drawing (for the performance reports)
let updateMs = 0;

// whether any pop-up is open, kept up to date as dialogs open and close instead of searching
// the page every frame
let dialogOpen = false;
new MutationObserver(() => (dialogOpen = !!document.querySelector('dialog[open]'))).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['open'] });

// While a menu or pop-up is open, the scene behind it is mostly covered and dimmed, so it is
// drawn at 30 frames a second too; the menu itself is unaffected.
// Returns whether the frame was drawn (frames held back by the 30 a second limit aren't).
function step(now: number): boolean {
  if (launchCovering && now - last < LAUNCH.coveredFrameMs) return false;
  const capped = game.s.settings.eco || dialogOpen;
  if (capped && now - last < ECO_FRAME_MS - 4) return false;
  if (now - last < MIN_FRAME_MS) return false;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  // Developer speed-up runs the game in small steps so nothing is skipped.
  // Mining waits while the fleet is away at a raid's duel.
  const fighting = duel.on();
  const u0 = performance.now();
  if (fighting) {
    for (let left = dt * speed; left > 0; left -= 0.05) duel.step(Math.min(0.05, left));
    duel.draw();
  }
  else for (let left = dt * speed; left > 0; left -= 0.05) game.update(Math.min(0.05, left));
  updateMs = performance.now() - u0;
  // The Eon Laser hum follows the beam exactly: silent whenever no laser is firing.
  sfx.setLaserPace(fighting ? 1 : game.boost('rate'));
  sfx.setLaserSound(colony.isActive() ? 'off' : fighting ? (duel.laser() ? 'passive' : 'off') : game.laserSoundState(sfx.groups));
  // Only one scene is drawn: the colony while you're home, the asteroid field otherwise.
  if (colony.isActive()) colony.draw(dt);
  else {
    renderer.draw(dt);
    // the giant timer rides just under the giant's health bar
    if (game.inBoss()) bossTimer.style.translate = `${Math.round(renderer.barBelow.x)}px ${Math.round(renderer.barBelow.y)}px`;
    // Comet Magnet perks speed the wait up
    if (!fighting && regionHasComets(game.s.region)) cometIn -= dt * game.perks().comets;
    if (cometIn <= 0) {
      cometIn = cometWait();
      sendComet();
    }
  }
  if (!fighting && game.asteroid && game.arriveLeft <= 0) {
    log.count('miningSec', dt);
    if (game.weakAligned) log.count('alignedSec', dt);
    else if (renderer.weakDistance <= WEAK_SPOT.hitRadius * 2) log.count('nearMissSec', dt);
  }
  // time with the game on screen, in orbit or at the colony
  game.s.playSeconds += dt;
  tutorial.tick();
  hudTimer += dt;
  saveTimer += dt;
  if (hudTimer > 0.25) {
    hudTimer = 0;
    refreshHud();
    refreshUpgrades();
    if (colony.isActive()) colony.refresh();
    if (overlayOn) {
      fpsCount = Math.round(frames / Math.max(0.001, (now - fpsFrom) / 1000));
      frames = 0;
      fpsFrom = now;
      const a = game.asteroid;
      const sw = sweepStats;
      $('dev-overlay').textContent = `${fpsCount} fps · x${speed} · dmg ${fmt(game.dps())}/s · ${fmt(game.incomePerSecond())}/s · `
        + `${a ? `${TIERS[a.tier].name} ${fmt(Math.max(0, a.hp))}/${fmt(a.maxHp)}` : 'next asteroid'} · weak ${game.weakAligned ? 'ON' : 'off'}`
        + ` · sweep ${sw.sweeps} load ${sw.level} work ${sw.p90}/${sw.budget}ms late ${sw.late}% freed ${sw.freed}`;
    }
  }
  frames++;
  if (saveTimer > 5) {
    saveTimer = 0;
    save();
  }
  return true;
}

// The lag sweeper (sweeper.ts): what each part tidies on a sweep, and the load level it sets.
addCleaner(() => sweepCopies());
addCleaner(() => renderer.sweep());
addCleaner(() => colony.sweep());
onLoadLevel((level) => {
  renderer.setLoad(level);
  colony.setLoad(level);
});

// What each performance report says about the game itself (perflog.ts).
perfSource(() => ({
  scene: duel.on() ? 'raid' : colony.isActive() ? 'colony' : game.inBoss() ? 'giant' : 'orbit',
  menu: dialogOpen ? 1 : 0,
  eco: game.s.settings.eco ? 1 : 0,
  level: sweepStats.level,
  freed: sweepStats.freed,
  sector: game.s.sector,
  drones: game.s.drones,
  keeps: renderer.keeps(),
}));

// One frame of the game. A frame that fails is logged and skipped; the next one still runs,
// so a single bad draw can never freeze the game.
const frameErrors = new Set<string>();
// only one frame is ever waiting, so pausing and coming back can't start a second loop
let frameId = 0;
function nextFrame() {
  cancelAnimationFrame(frameId);
  frameId = requestAnimationFrame(frame);
}
function frame(now: number) {
  frameId = 0;
  lastFrame = performance.now();
  if (!running) return;
  try {
    const t0 = performance.now();
    if (step(now)) {
      const work = performance.now() - t0;
      sweepFrame(now, work, game.s.settings.eco || dialogOpen);
      perfFrame(now, work, updateMs);
    }
  } catch (e) {
    noteError('Frame', e);
    const msg = e instanceof Error ? e.message : String(e);
    if (!frameErrors.has(msg) && frameErrors.size < 10) {
      frameErrors.add(msg);
      console.error('Frame failed:', e);
      log.event('frame-error', { msg: msg.slice(0, 200) });
    }
  }
  nextFrame();
}

// The game stops whenever the player isn't looking at it: the page hidden or put away (home
// screen, another tab or app) or the window losing focus (Control Center, another window).
// Music, sounds and the game loop all stop; coming back counts the time away like a closed game.
let pageGone = false;
let unfocused = false;
// the Android app reports its own pauses (apppause / appresume)
let appPaused = false;
// frames stopped coming while the page still says it is on screen (some phones' web views
// when the screen turns off): treated as put away until frames or a touch come back
let stalled = false;
let lastFrame = performance.now();
const STALL_MS = 2500;
function leave() {
  jukebox.setVisible(false);
  if (!running) return;
  dropTouches();
  sfx.suspendAudio();
  save();
  notify.schedule();
  log.event('hidden');
  log.flush();
  running = false;
  sweepPause();
  perfPause();
}
function comeBack() {
  if (running) return;
  // the game always starts moving again, even if something here fails
  try {
    jukebox.setVisible(true);
    notify.clear();
    sfx.resumeAudio();
    log.event('visible', { awaySeconds: Math.round((Date.now() - game.s.lastSeen) / 1000) });
    const away = (Date.now() - game.s.lastSeen) / 1000;
    applyAway(away);
    // back after a proper break: a tidy screen with the menu tucked away and the fleet centred
    if (away >= BALANCE.offlineMinSeconds) {
      setSide(false);
      renderer.recentre();
    }
    setTimeout(offerDaily, 600);
  } finally {
    running = true;
    last = performance.now();
    nextFrame();
  }
}
function checkPresence() {
  if (document.hidden || pageGone || unfocused || appPaused || stalled) {
    leave();
    if (stalled) watchForFrames();
  } else comeBack();
}
document.addEventListener('visibilitychange', checkPresence);
window.addEventListener('pagehide', () => {
  pageGone = true;
  checkPresence();
});
window.addEventListener('pageshow', () => {
  pageGone = false;
  checkPresence();
});
window.addEventListener('blur', () => {
  unfocused = true;
  checkPresence();
});
// focus back, or any touch or key (some browsers never send focus to a page in a frame)
for (const ev of ['focus', 'pointerdown', 'keydown']) {
  window.addEventListener(ev, () => {
    if (!unfocused) return;
    unfocused = false;
    checkPresence();
  }, true);
}
window.addEventListener('pagehide', save);
window.addEventListener('apppause', () => {
  appPaused = true;
  checkPresence();
});
window.addEventListener('appresume', () => {
  appPaused = false;
  stalled = false;
  checkPresence();
});
setInterval(() => {
  if (!running || stalled || performance.now() - lastFrame < STALL_MS) return;
  stalled = true;
  checkPresence();
}, 1000);
// once stalled, the game loop is stopped, so a frame request is what notices the screen is back
let watching = false;
function watchForFrames() {
  if (watching) return;
  watching = true;
  requestAnimationFrame(() => {
    watching = false;
    if (!stalled) return;
    stalled = false;
    checkPresence();
  });
}

afterLaunch(() => {
  applyAway(awayAtStart);
  // then match this device's game with the account's
  cloud?.start();
  setTimeout(offerDaily, 800);
  tips.pump();
});
// slow first-time work done behind the opening picture (what doesn't fit carries on in quiet
// moments): the colony painted, weapons and faces measured
const warmups = [
  () => (game.colonyOpen() ? colony.prewarm() : []),
  ...weaponWarmups(),
  ...portraitWarmups([...PILOTS.map((p) => p.id), ...VILLAGERS.map((v) => v.id)]),
  ...['ondra', 'kip', ...VILLAGERS.map((v) => v.id), ...game.s.owned.pilot].map((id) => () => void makePilotPortrait(id, PIC.face, Math.min(window.devicePixelRatio || 1, 2), true)),
  ...REGIONS.map((_, i) => () => void regionPreview(i, PIC.region.w, PIC.region.h, Math.min(window.devicePixelRatio || 1, 2), true)),
];
// the warm-up runs until just before the ship leaves; what's left finishes in quiet moments
if (launchShow) {
  endLaunch();
  void launchShow.ready.then((at) => runSoon(warmups, at - 100));
} else void runSoon(warmups, performance.now() + 500);
refreshHud();
refreshUpgrades(true);
nextFrame();

// Exposed for testing in the browser console.
// fills the Offline Earnings box with the given amounts, for layout checks
const showAway = (coins: number, raided: number, seconds: number, full: boolean) => {
  game.s.pendingOffline = coins;
  game.s.pendingRaided = raided;
  game.s.pendingSeconds = seconds;
  storageFull = full;
  showOffline();
};
(window as unknown as { orbit: unknown }).orbit = { game, save, sfx, renderer, music, colony, jukebox, stations, tips, command, ranks, showAway, showDaily: offerDaily, duel, DUEL, TACTICS, DREAD, setSpeed: (n: number) => (speed = n) };
// the game moves itself to a newer build when one is published
const updateStart = $('app-update-start') as HTMLButtonElement;
let startUpdate = () => {};
updateStart.addEventListener('click', () => startUpdate());
watchForUpdates({
  save,
  show: (state, start) => {
    startUpdate = start;
    const ready = state === 'ready';
    // the download page has the Android app; an iPhone gets the new one from wherever it came from
    const page = state === 'download' && Capacitor.getPlatform() === 'android';
    $('app-update').hidden = state === 'none';
    updateStart.hidden = !ready;
    $('app-update-get').hidden = !page;
    $('app-update-text').textContent = ready
      ? 'A new version is ready. It starts next time you open the game, or right now if you like. Your game is saved.'
      : page
        ? 'A new version is out that needs a full download. Install it over this one to keep your game.'
        : 'A new version is out that needs a full install. Install it over this one to keep your game.';
  },
  warn: (text) => {
    toast(text);
    announcer.say(text.replace('\n', ' '));
  },
});
