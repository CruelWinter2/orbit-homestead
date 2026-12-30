// Developer panel (prototype only): everything needed to try any part of the game quickly.
// Opened from Settings. Remove before store release.
import { BALANCE, BOOSTS, SHOP_STARTER, CROPS, DRONE_SKINS, MARKS, MAX_WEAPON_TIER, RARITY, SHIELD, WEAPON_TYPES, PILOTS, SHIP_SKINS, TIERS, UPGRADES, weaponName, typesOf, tierRarity, wCode, markOf } from './balance';
import type { BoostKind, Rarity, ShieldTrack } from './balance';
import { SWEEP, loadLevel, pinLoadLevel, pinnedLevel, sweepNow, sweepStats } from './sweeper';
import { PERF, perfOn, perfStatus, setPerf } from './perflog';
import { fmt, say } from './format';
import { audioRate } from './audio';
import type { Game } from './game';
import { normalizeSave } from './game';
import type { Renderer } from './render';

export interface DevDeps {
  game: Game;
  renderer: Renderer;
  save: () => void;
  applyAway: (seconds: number) => void;
  speak: (text: string) => void;
  toast: (text: string) => void;
  log: (what: string, data?: Record<string, unknown>) => void;
  logStatus: () => string;
  flushLog: () => void;
  speed: { get: () => number; set: (n: number) => void };
  overlay: { get: () => boolean; set: (on: boolean) => void };
  comet: () => void;
  // starts the first-time tutorial over for the current save
  resetTutorial: () => void;
  // the Command Center: play its construction, fly a practice raid, land a raid on this colony
  command: () => { replayBuild: (stage: number) => void; practiceRaid: (edge: number) => void; fakeRaided: () => void } | null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...kids: (Node | string)[]) {
  const e = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) e.className = cls;
  Object.assign(e, rest);
  for (const k of kids) e.append(k);
  return e;
}

let uid = 0;

// the part rarities, commonest first
const RARITY_ORDER = Object.keys(RARITY) as Rarity[];

type TabId = 'overview' | 'money' | 'parts' | 'progress' | 'combat' | 'hangar' | 'colony' | 'time' | 'save';

export function initDevPanel(d: DevDeps) {
  const dlg = document.getElementById('dev') as HTMLDialogElement;
  const body = dlg.querySelector('.sheet-body') as HTMLElement;
  const g = () => d.game;

  const done = (what: string, msg: string, data?: Record<string, unknown>) => {
    d.game.s.devUsed = true;
    d.log('dev', { what, ...data });
    d.save();
    d.speak(msg);
    d.toast(msg);
    render();
  };

  const section = (title: string, ...kids: Node[]) => el('section', { cls: 'dev-sec' }, el('h3', {}, title), ...kids);
  const row = (...kids: Node[]) => el('div', { cls: 'dev-row' }, ...kids);
  const btn = (label: string, on: () => void, cls = 'mini') => {
    const b = el('button', { type: 'button', cls }, label);
    b.onclick = on;
    return b;
  };
  const toggle = (label: string, get: () => boolean, set: (on: boolean) => void) => {
    const input = el('input', { type: 'checkbox', checked: get() });
    input.onchange = () => {
      set(input.checked);
      d.log('dev', { what: label, on: input.checked });
      d.speak(`${label} ${input.checked ? 'on' : 'off'}.`);
    };
    return el('label', { cls: 'switch' }, input, label);
  };

  // short labels for step buttons: 1K, 1M, 1B, 1T
  const short = (n: number) => {
    for (const [v, u] of [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']] as const) if (n >= v && n % v === 0) return `${n / v}${u}`;
    return n.toLocaleString('en');
  };
  // A number to adjust: its own box with Set, minus and plus steps, optionally times and divided
  // by 10, and a button back to the lowest value. `what` names it in what is said afterwards.
  interface QtyOpts { steps: number[]; quiet?: boolean; min?: number; max?: number; times?: boolean; whole?: boolean; swatch?: { color: string; deep: string } }
  const qty = (what: string, get: () => number, put: (n: number) => void, o: QtyOpts) => {
    const min = o.min ?? 0, max = o.max ?? Number.MAX_VALUE, whole = o.whole ?? true;
    const apply = (n: number) => {
      const v = Math.min(max, Math.max(min, whole ? Math.floor(n) : n));
      put(v);
      done('qty', `${what}: ${fmt(v)}.`, { what, n: v });
    };
    const inputId = `dev-${uid++}`;
    const input = el('input', { type: 'number', id: inputId, value: String(Math.floor(get())), min: String(min), inputMode: 'decimal' });
    const set = btn('Set', () => {
      const n = Number(input.value);
      if (!Number.isFinite(n) || n < min) { d.speak(`Enter a number of ${min} or more.`); return; }
      apply(n);
    });
    // quiet: the section's heading already names it, so the label is only read aloud
    const label = el('label', { htmlFor: inputId, cls: o.quiet ? 'sr-only' : '' });
    if (o.swatch) {
      const sw = el('span', { cls: 'dev-swatch', ariaHidden: 'true' });
      sw.style.background = o.swatch.color;
      sw.style.borderColor = o.swatch.deep;
      label.append(sw);
    }
    label.append(what);
    const stepBtn = (by: number) => {
      const b = btn(`${by < 0 ? '\u2212' : '+'}${short(Math.abs(by))}`, () => apply(get() + by));
      b.setAttribute('aria-label', `${by < 0 ? 'Minus' : 'Plus'} ${Math.abs(by).toLocaleString('en')} ${what}`);
      return b;
    };
    const downs = [...o.steps].reverse().map((n) => stepBtn(-n));
    const ups = o.steps.map((n) => stepBtn(n));
    const extra: HTMLElement[] = [];
    if (o.times) {
      const x = btn('\u00d710', () => apply(get() * 10));
      x.setAttribute('aria-label', `${what} times 10`);
      const dv = btn('\u00f710', () => apply(get() / 10));
      dv.setAttribute('aria-label', `${what} divided by 10`);
      extra.push(x, dv);
    }
    const low = btn(min ? `Back to ${min}` : 'None', () => apply(min));
    low.setAttribute('aria-label', min ? `${what} back to ${min}` : `No ${what}`);
    // minus steps on one line, the matching plus steps under them, then the rest
    const grid = el('div', { cls: 'dev-steps' }, ...downs, ...ups);
    grid.style.setProperty('--n', String(o.steps.length));
    return el('div', { cls: 'dev-qty' },
      label,
      el('div', { cls: 'dev-set' }, input, set),
      grid,
      el('div', { cls: 'dev-row dev-more' }, ...extra, low),
    );
  };

  // a row of choices where one is picked (game speed, load level and so on)
  // (laid out `cols` to a line, all the same width; a fourth item may name it in full for screen readers)
  const radios = (label: string, items: [string, boolean, () => void, string?][], cols = items.length) => {
    const g = el('div', { cls: 'dev-radios', role: 'radiogroup', ariaLabel: label },
      ...items.map(([text, on, pick, said]) => {
        const b = el('button', { type: 'button', cls: 'tab', role: 'radio' }, text);
        b.setAttribute('aria-checked', String(on));
        if (said) b.setAttribute('aria-label', said);
        b.onclick = pick;
        return b;
      }));
    g.style.setProperty('--n', String(cols));
    return g;
  };
  // a group that stays folded until opened, for long lists
  const fold = (title: string, ...kids: Node[]) => el('details', { cls: 'dev-fold' }, el('summary', {}, title), el('div', { cls: 'dev-fold-body' }, ...kids));

  let armed = false;
  // the tab showing; kept while the game runs so the panel reopens where it was left
  let tab: TabId = 'overview';

  // ---- Overview: what the game is doing right now, and how hard the phone is working
  function overview(s: Game['s']) {
    const lvl = pinnedLevel();
    // the load levels by name, best first
    const names = ['Full', 'High', 'Mid', 'Low'];
    const levels: [string, number | null][] = [['Auto', null], ...names.map((n, i): [string, number] => [n, i])];
    // the last check, in a word: within the target, and few frames late
    const checked = sweepStats.budget > 0;
    const smooth = sweepStats.p90 <= sweepStats.budget && sweepStats.late <= SWEEP.late * 100;
    const speeds = [0.5, 1, 2, 4, 10];
    return [
      section('Right Now',
        el('p', { cls: 'dev-stats' },
          `Sector ${s.sector} (best ${s.bestSector}), asteroid ${s.kills} of 10. Damage ${fmt(g().dps())}/s, income ${fmt(g().incomePerSecond())}/s. `
          + `Coins ${fmt(s.credits)}, Eon Crystals ${fmt(s.crystals)}. Drones ${s.drones}. Sound engine ${audioRate() ? `${audioRate()} Hz` : 'not started'}.`),
        row(toggle('Stats overlay on screen', d.overlay.get, d.overlay.set)),
      ),
      section('Game Speed', radios('Game speed', speeds.map((n) => [`x${n}`, n === d.speed.get(), () => { d.speed.set(n); done('speed', `Game speed times ${n}.`, { n }); }]))),
      section('Lag Sweeper',
        el('p', { cls: 'dev-stats' }, `Detail right now: ${names[loadLevel()]}${lvl === null ? ' (picked by the game)' : ' (held by you)'}.`),
        el('p', { cls: 'dev-stats' }, checked
          ? `Last speed check: ${smooth ? 'running smoothly' : 'running slow'}. Speed checks so far: ${sweepStats.sweeps}. Leftovers cleared so far: ${fmt(sweepStats.freed)}.`
          : `No speed check yet; the first comes after ${SWEEP.every} seconds of play. Leftovers cleared so far: ${fmt(sweepStats.freed)}.`),
        el('p', { cls: 'hint dev-note' }, `Every ${SWEEP.every} seconds of play the game checks its own speed and clears out leftover effects. If it is running slow it drops the detail one step, and brings it back once things are smooth. Auto leaves that to the game. The other choices hold one detail level so you can see how it looks and runs.`),
        radios('Detail level', levels.map(([label, v]) => [label, v === lvl, () => { pinLoadLevel(v); done('load-level', v === null ? 'The game picks the detail level again.' : `Detail held at ${label}.`, { v }); }])),
        row(btn('Clear Leftovers Now', () => { const n = sweepNow(); done('sweep', `Cleared ${n} leftover effects and pictures.`, { n }); })),
      ),
      section('Performance Reports',
        el('p', { cls: 'dev-stats' }, perfStatus()),
        toggle('Send Performance Reports', perfOn, (v) => { setPerf(v); render(); }),
        el('p', { cls: 'hint dev-note' }, `While this is on, the game sends a short summary of how smoothly it ran every ${PERF.send} seconds: frame times, a fixed speed test, memory, and what was on screen. In the Android app it also sends the phone's own readings: how hot it is, whether it is holding its processor back, and how fast its cores are running. No name or account goes with it, only a code for this device. Leave it on while you play, and the slow moments can be read back afterwards.`),
      ),
    ];
  }

  // ---- Money
  function money(s: Game['s']) {
    return [
      section('Coins',
        qty('Coins', () => s.credits, (n) => (s.credits = n), { steps: [1e3, 1e6, 1e9, 1e12], times: true, quiet: true }),
        row(btn('+1 Hour of Income', () => { const n = g().incomePerSecond() * 3600; g().addCredits(n); done('credits', `Added ${say(n)} coins.`); })),
      ),
      section('Eon Crystals',
        qty('Eon Crystals', () => s.crystals, (n) => (s.crystals = n), { steps: [10, 100, 1000], times: true, quiet: true }),
      ),
    ];
  }

  // ---- Parts: a count for each rarity, plus the ways parts turn up
  function parts(s: Game['s']) {
    const have = (id: Rarity) => s.parts[id] ?? 0;
    const perRarity = RARITY_ORDER.map((id) => qty(`${RARITY[id].name} Parts`, () => have(id), (n) => (s.parts[id] = n), { steps: [1, 10, 100, 1000], swatch: RARITY[id] }));
    const all = (fn: (id: Rarity) => number, what: string) => {
      for (const id of RARITY_ORDER) s.parts[id] = Math.max(0, Math.floor(fn(id)));
      done('parts', what);
    };
    return [
      section('Part Counts', ...perRarity,
        row(
          btn('Every Rarity +100', () => all((id) => have(id) + 100, 'Added 100 of every part.')),
          btn('Every Rarity +1,000', () => all((id) => have(id) + 1000, 'Added 1,000 of every part.')),
          btn('Clear Every Part', () => all(() => 0, 'Every part count set to 0.')),
        ),
      ),
      section('Finding Parts',
        el('p', { cls: 'hint dev-note' }, 'A drop adds the part and shows its message over the scene, as a broken asteroid would.'),
        row(...RARITY_ORDER.map((id) => btn(`Drop a ${RARITY[id].name} Part`, () => {
          dlg.close();
          g().addPart(id, 1, 'drop');
          d.save();
          d.log('dev', { what: 'drop', id });
        }))),
        row(
          btn('Kip Has a Part Ready', () => { s.scout.claimedAt = 0; done('scout', 'Kip has a part ready.'); }),
          btn('10 Free Supply Crates', () => { const c = s.credits; for (let i = 0; i < 10; i++) { s.credits = Infinity; g().buyCrate(); } s.credits = c; done('crates', 'Opened 10 free supply crates.'); }),
        ),
      ),
    ];
  }

  // ---- Progress
  function progress(s: Game['s']) {
    const jump = (to: number, what: string) => {
      s.sector = Math.min(BALANCE.finalSector, Math.max(1, Math.floor(to)));
      s.bestSector = Math.max(s.bestSector, s.sector);
      s.maxSector = Math.max(s.maxSector, s.bestSector);
      s.kills = 0;
      g().spawnNow(false);
      done('sector', what.replace('#', String(s.sector)));
    };
    return [
      section('Sector',
        qty('Sector', () => s.sector, (n) => jump(n, 'Sector #.'), { steps: [1, 10, 50], min: 1, max: BALANCE.finalSector, quiet: true }),
      ),
      section('Upgrades',
        ...UPGRADES.map((u) => qty(`${u.name} level`, () => s.levels[u.id], (n) => (s.levels[u.id] = n), { steps: [1, 10, 100], max: g().levelCap(u.id) })),
        row(
          btn('All Upgrades +10', () => { for (const u of UPGRADES) s.levels[u.id] = Math.min(g().levelCap(u.id), s.levels[u.id] + 10); done('levels', 'All upgrades up 10 levels.'); }),
          btn('Fire Rate One Below Max', () => {
            s.levels.rate = Math.max(s.levels.rate, g().levelCap('rate') - 1);
            s.credits = Math.max(s.credits, 1e300);
            done('rate', 'Fire Rate is one level from max. Buy it to see the maxed card leave.');
          }),
        ),
      ),
    ];
  }

  // ---- Combat: asteroids, giants and the weak spot
  function combat() {
    return [
      section('Asteroids',
        row(...TIERS.map((t, i) => btn(`Spawn ${t.name}`, () => { g().dev.nextTier = i; g().spawnNow(false); done('spawn', `${t.name} asteroid spawned.`, { tier: i }); }))),
        row(
          btn('Break This Asteroid', () => { g().breakNow(); done('break', 'Asteroid broken.'); }),
          btn('Send a Crystal Comet', () => { dlg.close(); d.comet(); d.log('dev', { what: 'comet' }); }),
        ),
        row(toggle('Asteroids never break', () => g().dev.invincible, (on) => (g().dev.invincible = on))),
      ),
      section('Giants',
        row(
          btn('Spawn Giant Now', () => { g().spawnNow(true); done('giant', 'Giant asteroid spawned.'); }),
          btn('Spawn Golden Giant', () => { g().dev.nextGolden = true; g().spawnNow(true); done('giant', 'Golden giant spawned.'); }),
        ),
        row(toggle('Freeze giant timer', () => g().dev.freezeGiant, (on) => (g().dev.freezeGiant = on))),
      ),
      section('Weak Spot',
        row(
          toggle('Every hit counts as a weak-spot hit', () => g().dev.alwaysWeak, (on) => (g().dev.alwaysWeak = on)),
          toggle('Show the hit area', () => d.renderer.debug.hitArea, (on) => (d.renderer.debug.hitArea = on)),
        ),
      ),
    ];
  }

  // ---- Hangar: weapons and their marks, drones, skins, boosts
  function hangar(s: Game['s']) {
    const pickId = `dev-${uid++}`;
    const pick = el('select', { id: pickId, cls: 'dev-pick' });
    for (let t = 0; t <= MAX_WEAPON_TIER; t++) {
      for (const type of typesOf(tierRarity(t))) pick.append(el('option', { value: String(wCode(type, t)) }, `${t + 1}. ${weaponName(wCode(type, t))}`));
    }
    // every equipped weapon moved to mark `to` (1 to MARKS), or up one with to = 0
    const mark = (to: number, what: string) => {
      for (let h = 0; h <= s.drones; h++) {
        const c = s.slots[h];
        if (c === null || c === undefined) continue;
        const now = markOf(c);
        const want = to === 0 ? Math.min(MARKS, now + 1) : to;
        s.slots[h] = c + (want - now);
      }
      done('marks', what);
    };
    const equipped = [...Array(s.drones + 1).keys()].map((h) => s.slots[h]).filter((c): c is number => c !== null && c !== undefined);
    const boostAll = (where: 'shop' | 'meal' | 'end', what: string) => {
      const until = Date.now() + 30 * 60e3;
      for (const k of Object.keys(BOOSTS) as BoostKind[]) {
        if (where === 'shop') s.mults[k] = until;
        else if (where === 'meal') s.home.boosts[k] = until;
        else { s.mults[k] = 0; s.home.boosts[k] = 0; }
      }
      done('boosts', what);
    };
    return [
      section('Weapons',
        el('label', { htmlFor: pickId, cls: 'dev-label' }, 'Weapon'),
        pick,
        row(
          btn('Give 1', () => { g().addWeapon(Number(pick.value), 'crate'); done('weapon', `Gave ${weaponName(Number(pick.value))}.`); }),
          btn('Give to Every Ship', () => { const t = Number(pick.value); for (let h = 0; h <= s.drones; h++) g().addWeapon(t, 'crate', h); done('weapon', `Gave every ship ${weaponName(t)}.`); }),
        ),
        row(
          btn('Build Every Weapon', () => {
            for (let pass = 0; pass < 4; pass++) {
              for (let f = 0; f < WEAPON_TYPES.length; f++) {
                for (let h = 0; h <= s.drones; h++) {
                  const c = g().craftTier(f, h);
                  if (c !== null) g().addWeapon(c, 'craft', h);
                }
              }
            }
            done('weapons', 'Every weapon built, at Mk I.');
          }),
          btn('Empty Storage', () => { s.stored = [{}, {}, {}]; done('storage', 'Storage emptied.'); }),
        ),
      ),
      section('Weapon Marks',
        el('p', { cls: 'dev-stats' }, equipped.length ? `Equipped: ${equipped.map((c) => weaponName(c)).join(', ')}.` : 'Nothing equipped.'),
        row(
          btn('Equipped to Mk I', () => mark(1, 'Every equipped weapon at Mk I.')),
          btn('Equipped Up 1 Mark', () => mark(0, 'Every equipped weapon up one mark.')),
          btn('Equipped to Mk X', () => mark(MARKS, 'Every equipped weapon at Mk X.')),
        ),
      ),
      section('Drones',
        radios('Drones', [0, 1, 2].map((n) => [`${n} Drone${n === 1 ? '' : 's'}`, s.drones === n, () => {
          s.drones = n;
          for (let i = 1; i <= 2; i++) if (i > n) s.slots[i] = null; else if (s.slots[i] === null) s.slots[i] = 0;
          g().tidy();
          done('drones', `${n} drone${n === 1 ? '' : 's'}.`);
        }])),
      ),
      section('Skins and Pilots',
        row(
          btn('Unlock Everything', () => {
            s.owned.ship = SHIP_SKINS.map((k) => k.id);
            s.owned.drone = DRONE_SKINS.map((k) => k.id);
            s.owned.pilot = PILOTS.map((p) => p.id);
            done('skins', 'Every skin and pilot unlocked.');
          }),
          btn('Lock Everything Again', () => {
            s.owned = { ship: ['rustbucket'], drone: ['scrap'], pilot: ['zib'] };
            s.shipSkin = 'rustbucket';
            s.droneSkin = 'scrap';
            s.pilot = 'zib';
            g().tidy();
            done('skins', 'Skins and pilots back to the free ones.');
          }),
        ),
      ),
      section('Boosts',
        el('p', { cls: 'hint dev-note' }, 'Each start runs every kind (fire rate, damage and coins) for 30 minutes.'),
        row(
          btn('Start Shop Multipliers', () => boostAll('shop', 'Every Shop multiplier running for 30 minutes.')),
          btn('Start Meal Boosts', () => boostAll('meal', 'Every meal boost running for 30 minutes.')),
          btn('End All Boosts', () => boostAll('end', 'Every boost ended.')),
        ),
      ),
    ];
  }

  // ---- Colony: residents, the greenhouse, the Command Center and raids
  function colony(s: Game['s']) {
    const shut = () => dlg.close();
    const stages = ['None', 'Command Post', 'Fortified Command', 'Shield Citadel'];
    const tracks = Object.keys(s.cc.tracks) as ShieldTrack[];
    return [
      section('Colony',
        row(
          btn('Open the Colony Now', () => { s.bestSector = Math.max(s.bestSector, 10); s.maxSector = Math.max(s.maxSector, 10); done('colony', 'Colony unlocked.'); }),
          btn("Make Ondra's Ration Ready", () => { s.rationClaimedAt = 0; done('ration', 'Ration ready to claim.'); }),
        ),
      ),
      section('Residents',
        row(
          btn('Max Friendship', () => { for (const id of s.owned.pilot) s.home.friends[id] = 5; done('friends', 'Every resident at 5 friendship stars, with all their stories.'); }),
          btn('Reset Friendship', () => { s.home.friends = {}; s.home.stories = {}; done('friends', 'Friendship and stories reset.'); }),
          btn('New Resident Requests', () => { s.home.requests = {}; done('requests', 'Residents have new requests.'); }),
        ),
        fold('Friendship Stars, One by One', ...PILOTS.filter((p) => s.owned.pilot.includes(p.id)).map((p) => qty(`${p.name} friendship stars`, () => s.home.friends[p.id] ?? 0, (n) => (s.home.friends[p.id] = n), { steps: [1], max: 5 }))),
      ),
      section('Greenhouse',
        row(
          btn('Ripen Every Plant', () => { for (const p of s.home.plots) if (p.crop) Object.assign(p, { at: 0, water: 2 }); done('ripen', 'Every planted pot is ripe.'); }),
          btn('10 of Each Crop', () => { for (const c of CROPS) s.home.crops[c.id] = (s.home.crops[c.id] ?? 0) + 10; done('crops', 'Added 10 of each crop.'); }),
          btn('No Crops', () => { s.home.crops = {}; done('crops', 'Every crop count set to 0.'); }),
        ),
        fold('Crop Counts, One by One', ...CROPS.map((c) => qty(c.name, () => s.home.crops[c.id] ?? 0, (n) => (s.home.crops[c.id] = n), { steps: [1, 10, 100] }))),
      ),
      section('Command Center',
        el('p', { cls: 'hint dev-note' }, 'Set a stage straight away, or watch it being built.'),
        radios('Command Center stage', stages.map((name, i): [string, boolean, () => void] => [name, s.cc.stage === i, () => {
          if (i) { s.bestSector = Math.max(s.bestSector, 100); s.maxSector = Math.max(s.maxSector, 100); }
          s.cc.stage = i;
          done('cc-stage', i ? `Command Center is now the ${name}.` : 'No Command Center.');
        }]), 2),
        row(
          btn('Play the Reveal', () => { s.bestSector = Math.max(s.bestSector, 100); s.maxSector = Math.max(s.maxSector, 100); s.cc.stage = 0; done('cc-reveal', 'Signals will come in shortly.'); shut(); }),
          ...[1, 2, 3].map((n) => btn(`Watch Stage ${n} Build`, () => { if (n > 1) s.cc.stage = Math.max(1, s.cc.stage); done('cc-stage', `Building the ${stages[n]}.`); shut(); d.command()?.replayBuild(n); })),
        ),
      ),
      section('Shield and Orders',
        ...tracks.map((k) => qty(`${k === 'green' ? 'Greenhouse' : k === 'civ' ? 'Civilization' : 'Fortitude'} shield level`, () => s.cc.tracks[k], (n) => (s.cc.tracks[k] = n), { steps: [1, 5, 10], max: SHIELD.maxLevel })),
        row(
          btn('Max Every Shield Track', () => { for (const k of tracks) s.cc.tracks[k] = SHIELD.maxLevel; done('tracks', 'Every shield track at its max level.'); }),
          btn('Reset Shield Tracks', () => { for (const k of tracks) s.cc.tracks[k] = 0; done('tracks', 'Shield tracks back to 0.'); }),
        ),
        row(
          btn("Finish Today's Orders", () => {
            s.cc.stage = Math.max(1, s.cc.stage);
            g().orders().forEach((o, i) => (s.cc.orders.done[i] = o.def.need));
            done('orders', "Today's three orders are finished, ready to claim.");
          }),
          btn('New Orders', () => { s.cc.orders.day = 0; g().orders(); done('orders', 'A fresh set of orders.'); }),
        ),
      ),
      section('Raids',
        row(
          btn('Practice Fight (Weaker Fleet)', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raid-practice', 'Practice fight.'); shut(); d.command()?.practiceRaid(-150); }),
          btn('Practice Fight (Even Fleet)', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raid-practice', 'Practice fight.'); shut(); d.command()?.practiceRaid(0); }),
          btn('Practice Fight (Stronger Fleet)', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raid-practice', 'Practice fight.'); shut(); d.command()?.practiceRaid(150); }),
        ),
        row(
          btn('Get Raided Now', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raided', 'A raid has landed on your colony.'); shut(); d.command()?.fakeRaided(); }),
          btn('Clear Raid Damage', () => { s.cc.hits = []; s.cc.log = []; done('raid-clear', 'Raid damage cleared.'); }),
        ),
      ),
    ];
  }

  // ---- Time: being away, daily rewards, offers, first-time help
  function time(s: Game['s']) {
    return [
      section('Away',
        row(
          btn('Away 1 Hour', () => { dlg.close(); d.log('dev', { what: 'away', h: 1 }); d.applyAway(3600); }),
          btn('Away 12 Hours', () => { dlg.close(); d.log('dev', { what: 'away', h: 12 }); d.applyAway(12 * 3600); }),
          btn('Away 24 Hours', () => { dlg.close(); d.log('dev', { what: 'away', h: 24 }); d.applyAway(24 * 3600); }),
          btn('Pretend the Phone Slept 3 Seconds', () => {
            dlg.close();
            window.dispatchEvent(new Event('apppause'));
            setTimeout(() => window.dispatchEvent(new Event('appresume')), 3000);
            d.log('dev', { what: 'sleep' });
          }),
        ),
      ),
      section('Daily Supplies',
        row(
          btn('Ready Again', () => { s.daily.day = g().dayOf(Date.now()) - 1; done('daily', 'Daily supplies can be claimed again.'); }),
          btn('Jump to Day 7', () => { s.daily.day = g().dayOf(Date.now()) - 1; s.daily.claimed = 6; done('daily', 'Next daily claim is day 7.'); }),
        ),
      ),
      section('Starter Pack',
        row(
          btn('On Offer Again', () => { s.firstOpenAt = Date.now(); delete s.purchases.starter_pack; done('starter', `Starter Pack is on offer for a fresh ${SHOP_STARTER.days} days.`); }),
          btn('Ends in 1 Minute', () => { s.firstOpenAt = Date.now() - SHOP_STARTER.days * 864e5 + 60e3; delete s.purchases.starter_pack; done('starter', 'Starter Pack ends in a minute.'); }),
        ),
      ),
      section('Tutorial and Tips',
        row(
          btn('Replay the Tutorial', () => {
            s.seen = s.seen.filter((id) => !id.startsWith('tut-') && id !== 'intro');
            d.resetTutorial();
            dlg.close();
            done('tutorial', 'Tutorial starts over.');
          }),
          btn('Reset First-Time Tips', () => { s.seen = s.seen.filter((id) => id.startsWith('tut-') || id === 'intro'); done('tips', 'First-time tips will show again.'); }),
        ),
      ),
    ];
  }

  // ---- Save: the play log, save data and starting over
  function saves() {
    const boxId = `dev-${uid++}`;
    const box = el('textarea', { id: boxId, rows: 4, spellcheck: false });
    const wipe = btn(armed ? 'Tap Again to Wipe Everything' : 'Start Over', () => {
      if (!armed) {
        armed = true;
        d.speak('Tap Start Over again to wipe this game.');
        render();
        return;
      }
      armed = false;
      g().resetAll();
      d.log('dev', { what: 'wipe' });
      d.save();
      dlg.close();
      d.speak('New game started.');
      d.toast('New game started!');
    }, 'mini danger');
    return [
      section('Play Log',
        el('p', { cls: 'dev-stats' }, d.logStatus()),
        row(btn('Send the Log Now', () => { d.flushLog(); d.speak('Log sent.'); render(); })),
      ),
      section('Save Data',
        el('label', { htmlFor: boxId }, 'Save data (copy it out, or paste one in and load it)'),
        box,
        row(
          btn('Show My Save', () => { box.value = JSON.stringify(g().s); box.select(); d.speak('Save shown in the box.'); }),
          btn('Copy My Save', () => {
            box.value = JSON.stringify(g().s);
            navigator.clipboard?.writeText(box.value).then(() => d.speak('Save copied.'), () => { box.select(); d.speak('Copying is blocked here. The save is selected in the box instead.'); });
          }),
          btn('Load From Box', () => {
            try {
              g().loadSave(normalizeSave(JSON.parse(box.value)));
              done('load', 'Save loaded.');
            } catch {
              d.speak('That text is not a save.');
            }
          }),
        ),
      ),
      section('Start Over', row(wipe)),
    ];
  }

  const TABS: { id: TabId; label: string; build: (s: Game['s']) => Node[] }[] = [
    { id: 'overview', label: 'Overview', build: overview },
    { id: 'money', label: 'Money', build: money },
    { id: 'parts', label: 'Parts', build: parts },
    { id: 'progress', label: 'Progress', build: progress },
    { id: 'combat', label: 'Combat', build: combat },
    { id: 'hangar', label: 'Hangar', build: hangar },
    { id: 'colony', label: 'Colony', build: colony },
    { id: 'time', label: 'Time', build: time },
    { id: 'save', label: 'Save', build: saves },
  ];

  function render() {
    const s = g().s;
    // after a change the panel is rebuilt; the button that was in use gets focus back
    const was = document.activeElement instanceof HTMLElement && body.contains(document.activeElement) ? document.activeElement.textContent : null;
    body.replaceChildren();
    body.append(el('p', { cls: 'hint' }, 'Just for testing. Every change here is marked in the play log so it never counts as real progress.'));
    const bar = el('div', { cls: 'dev-tabs', role: 'tablist', ariaLabel: 'Developer sections' });
    const panel = el('div', { cls: 'dev-panel', role: 'tabpanel', id: 'dev-panel' });
    for (const t of TABS) {
      const b = el('button', { type: 'button', cls: 'tab', role: 'tab', id: `dev-tab-${t.id}` }, t.label);
      b.setAttribute('aria-selected', String(t.id === tab));
      b.setAttribute('aria-controls', 'dev-panel');
      b.tabIndex = t.id === tab ? 0 : -1;
      b.onclick = () => {
        tab = t.id;
        render();
        body.querySelector<HTMLElement>(`#dev-tab-${t.id}`)?.focus();
      };
      bar.append(b);
    }
    // arrow keys move along the tabs
    bar.onkeydown = (e) => {
      const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!step) return;
      e.preventDefault();
      const i = (TABS.findIndex((t) => t.id === tab) + step + TABS.length) % TABS.length;
      tab = TABS[i].id;
      render();
      body.querySelector<HTMLElement>(`#dev-tab-${tab}`)?.focus();
    };
    panel.setAttribute('aria-labelledby', `dev-tab-${tab}`);
    panel.append(...TABS.find((t) => t.id === tab)!.build(s));
    body.append(bar, panel);
    if (was) [...panel.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === was)?.focus({ preventScroll: true });
  }

  return {
    open() {
      armed = false;
      render();
      dlg.showModal();
    },
  };
}
