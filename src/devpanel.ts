// Developer panel (prototype only): everything needed to try any part of the game quickly.
// Opened from Settings. Remove before store release.
import { BALANCE, SHOP_STARTER, CROPS, DRONE_SKINS, MAX_WEAPON_TIER, WEAPON_TYPES, PILOTS, SHIP_SKINS, TIERS, UPGRADES, weaponName, typesOf, tierRarity, wCode } from './balance';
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
  const num = (label: string, value: number, set: (n: number) => void, min = 0) => {
    const id = `dev-${uid++}`;
    const input = el('input', { type: 'number', id, value: String(value), min: String(min), inputMode: 'decimal' });
    const go = btn('Set', () => {
      const n = Number(input.value);
      if (!Number.isFinite(n) || n < min) {
        d.speak(`Enter a number of ${min} or more.`);
        return;
      }
      set(n);
    });
    return el('div', { cls: 'dev-field' }, el('label', { htmlFor: id }, label), input, go);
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

  let armed = false;

  function render() {
    const s = g().s;
    body.replaceChildren();
    body.append(el('p', { cls: 'hint' }, 'Just for testing. Every change here is marked in the play log so it never counts as real progress.'));

    // live readout
    body.append(section('Right Now',
      el('p', { cls: 'dev-stats' },
        `Sector ${s.sector} (best ${s.bestSector}), asteroid ${s.kills} of 10. Damage ${fmt(g().dps())}/s, income ${fmt(g().incomePerSecond())}/s. `
        + `Coins ${fmt(s.credits)}, Eon Crystals ${fmt(s.crystals)}. Drones ${s.drones}. Speed x${d.speed.get()}. Sound engine ${audioRate() ? `${audioRate()} Hz` : 'not started'}.`),
      row(toggle('Stats overlay on screen', d.overlay.get, d.overlay.set)),
    ));

    // money
    body.append(section('Money',
      num('Coins', Math.floor(s.credits), (n) => { s.credits = Math.min(Number.MAX_VALUE, n); done('set-credits', `Coins set to ${fmt(n)}.`, { n }); }),
      num('Eon Crystals', s.crystals, (n) => { s.crystals = Math.floor(n); done('set-crystals', `Eon Crystals set to ${fmt(n)}.`, { n }); }),
      row(
        btn('+1K', () => { g().addCredits(1e3); done('credits', 'Added 1 thousand coins.'); }),
        btn('+1M', () => { g().addCredits(1e6); done('credits', 'Added 1 million coins.'); }),
        btn('+1B', () => { g().addCredits(1e9); done('credits', 'Added 1 billion coins.'); }),
        btn('Coins x10', () => { s.credits = Math.min(Number.MAX_VALUE, s.credits * 10); done('credits', 'Coins times 10.'); }),
      ),
      row(
        btn('+1 hour of income', () => { const n = g().incomePerSecond() * 3600; g().addCredits(n); done('credits', `Added ${say(n)} coins.`); }),
        btn('+100 crystals', () => { s.crystals += 100; done('crystals', 'Added 100 Eon Crystals.'); }),
        btn('+1,000 crystals', () => { s.crystals += 1000; done('crystals', 'Added 1,000 Eon Crystals.'); }),
      ),
    ));

    // progress
    body.append(section('Progress',
      num('Sector', s.sector, (n) => { s.sector = Math.min(BALANCE.finalSector, Math.max(1, Math.floor(n))); s.bestSector = Math.max(s.bestSector, s.sector); s.maxSector = Math.max(s.maxSector, s.bestSector); s.kills = 0; g().spawnNow(false); done('sector', `Jumped to sector ${s.sector}.`); }, 1),
      row(
        btn('Next sector', () => { s.sector = Math.min(BALANCE.finalSector, s.sector + 1); s.bestSector = Math.max(s.bestSector, s.sector); s.maxSector = Math.max(s.maxSector, s.bestSector); s.kills = 0; g().spawnNow(false); done('sector', `Sector ${s.sector}.`); }),
        btn('+10 sectors', () => { s.sector = Math.min(BALANCE.finalSector, s.sector + 10); s.bestSector = Math.max(s.bestSector, s.sector); s.maxSector = Math.max(s.maxSector, s.bestSector); s.kills = 0; g().spawnNow(false); done('sector', `Sector ${s.sector}.`); }),
        btn('Back 1 sector', () => { s.sector = Math.max(1, s.sector - 1); s.kills = 0; g().spawnNow(false); done('sector', `Sector ${s.sector}.`); }),
      ),
      ...UPGRADES.map((u) => num(`${u.name} level`, s.levels[u.id], (n) => { s.levels[u.id] = Math.floor(n); done('level', `${u.name} set to level ${Math.floor(n)}.`, { id: u.id, n }); })),
      row(btn('All upgrades +10', () => { for (const u of UPGRADES) s.levels[u.id] += 10; done('levels', 'All upgrades up 10 levels.'); })),
    ));

    // asteroids
    body.append(section('Asteroids',
      row(...TIERS.map((t, i) => btn(`Spawn ${t.name}`, () => { g().dev.nextTier = i; g().spawnNow(false); done('spawn', `${t.name} asteroid spawned.`, { tier: i }); }))),
      row(
        btn('Spawn giant now', () => { g().spawnNow(true); done('giant', 'Giant asteroid spawned.'); }),
        btn('Spawn golden giant', () => { g().dev.nextGolden = true; g().spawnNow(true); done('giant', 'Golden giant spawned.'); }),
        btn('Break this asteroid', () => { g().breakNow(); done('break', 'Asteroid broken.'); }),
      ),
      row(
        toggle('Asteroids never break', () => g().dev.invincible, (on) => (g().dev.invincible = on)),
        toggle('Freeze giant timer', () => g().dev.freezeGiant, (on) => (g().dev.freezeGiant = on)),
      ),
    ));

    // weak spot
    body.append(section('Weak Spot',
      row(
        toggle('Every hit counts as a weak-spot hit', () => g().dev.alwaysWeak, (on) => (g().dev.alwaysWeak = on)),
        toggle('Show the hit area', () => d.renderer.debug.hitArea, (on) => (d.renderer.debug.hitArea = on)),
      ),
    ));

    // weapons and drones
    const pickId = `dev-${uid++}`;
    const pick = el('select', { id: pickId });
    for (let t = 0; t <= MAX_WEAPON_TIER; t++) {
      for (const type of typesOf(tierRarity(t))) pick.append(el('option', { value: String(wCode(type, t)) }, `${t + 1}. ${weaponName(wCode(type, t))}`));
    }
    body.append(section('Weapons and Drones',
      el('div', { cls: 'dev-field' }, el('label', { htmlFor: pickId }, 'Weapon'), pick,
        btn('Give 1', () => { g().addWeapon(Number(pick.value), 'crate'); done('weapon', `Gave ${weaponName(Number(pick.value))}.`); }),
        btn('Give to Every Ship', () => { const t = Number(pick.value); for (let h = 0; h <= s.drones; h++) g().addWeapon(t, 'crate', h); done('weapon', `Gave every ship ${weaponName(t)}.`); })),
      row(
        btn('10 free crates', () => { const c = s.credits; for (let i = 0; i < 10; i++) { s.credits = Infinity; g().buyCrate(); } s.credits = c; done('crates', 'Opened 10 free crates.'); }),
        btn('Empty storage', () => { s.stored = [{}, {}, {}]; done('storage', 'Storage emptied.'); }),
      ),
      row(
        ...[0, 1, 2].map((n) => btn(`${n} drone${n === 1 ? '' : 's'}`, () => {
          s.drones = n;
          for (let i = 1; i <= 2; i++) if (i > n) s.slots[i] = null; else if (s.slots[i] === null) s.slots[i] = 0;
          g().tidy();
          done('drones', `${n} drone${n === 1 ? '' : 's'}.`);
        })),
      ),
    ));

    // colony
    body.append(section('Colony',
      row(
        btn('Open the colony now', () => { s.bestSector = Math.max(s.bestSector, 10); s.maxSector = Math.max(s.maxSector, 10); done('colony', 'Colony unlocked.'); }),
        btn("Make Ondra's ration ready", () => { s.rationClaimedAt = 0; done('ration', 'Ration ready to claim.'); }),
      ),
    ));

    // the Command Center and raids, without waiting for other players
    const shut = () => dlg.close();
    body.append(section('Command Center and Raids',
      row(
        btn('Play the Reveal', () => {
          s.bestSector = Math.max(s.bestSector, 100);
          s.maxSector = Math.max(s.maxSector, 100);
          s.cc.stage = 0;
          done('cc-reveal', 'Signals will come in shortly.');
          shut();
        }),
        btn('Build Stage 1', () => { done('cc-stage', 'Building the Command Post.'); shut(); d.command()?.replayBuild(1); }),
        btn('Build Stage 2', () => { s.cc.stage = Math.max(1, s.cc.stage); done('cc-stage', 'Building Fortified Command.'); shut(); d.command()?.replayBuild(2); }),
        btn('Build Stage 3', () => { s.cc.stage = Math.max(1, s.cc.stage); done('cc-stage', 'Building the Shield Citadel.'); shut(); d.command()?.replayBuild(3); }),
      ),
      row(
        btn('Practice Fight (Weaker Fleet)', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raid-practice', 'Practice fight.'); shut(); d.command()?.practiceRaid(-150); }),
        btn('Practice Fight (Even Fleet)', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raid-practice', 'Practice fight.'); shut(); d.command()?.practiceRaid(0); }),
        btn('Practice Fight (Stronger Fleet)', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raid-practice', 'Practice fight.'); shut(); d.command()?.practiceRaid(150); }),
        btn('Get Raided Now', () => { s.cc.stage = Math.max(1, s.cc.stage); done('raided', 'A raid has landed on your colony.'); shut(); d.command()?.fakeRaided(); }),
        btn('Clear Raid Damage', () => { s.cc.hits = []; s.cc.log = []; done('raid-clear', 'Raid damage cleared.'); }),
      ),
    ));

    // the newer features, each set up to be tried straight away
    const owned = () => s.owned.pilot;
    body.append(section('Newer Features',
      row(
        btn('Replay the Tutorial', () => {
          s.seen = s.seen.filter((id) => !id.startsWith('tut-') && id !== 'intro');
          d.resetTutorial();
          dlg.close();
          done('tutorial', 'Tutorial starts over.');
        }),
        btn('Reset First-Time Tips', () => {
          s.seen = s.seen.filter((id) => id.startsWith('tut-') || id === 'intro');
          done('tips', 'First-time tips will show again.');
        }),
      ),
      row(
        btn('Fire Rate One Below Max', () => {
          s.levels.rate = Math.max(s.levels.rate, g().levelCap('rate') - 1);
          s.credits = Math.max(s.credits, 1e300);
          done('rate', 'Fire Rate is one level from max. Buy it to see the maxed card leave.');
        }),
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
      ),
      row(
        btn('Max Friendship', () => {
          for (const id of owned()) s.home.friends[id] = 5;
          done('friends', 'Every resident at 5 friendship stars, with all their stories.');
        }),
        btn('Reset Friendship', () => {
          s.home.friends = {};
          s.home.stories = {};
          done('friends', 'Friendship and stories reset.');
        }),
      ),
      row(
        btn('Daily Supplies Ready Again', () => {
          s.daily.day = g().dayOf(Date.now()) - 1;
          done('daily', 'Daily supplies can be claimed again.');
        }),
        btn('Starter Pack On Offer Again', () => {
          s.firstOpenAt = Date.now();
          delete s.purchases.starter_pack;
          done('starter', `Starter Pack is on offer for a fresh ${SHOP_STARTER.days} days.`);
        }),
        btn('Starter Pack Ends in 1 Minute', () => {
          s.firstOpenAt = Date.now() - SHOP_STARTER.days * 864e5 + 60e3;
          delete s.purchases.starter_pack;
          done('starter', 'Starter Pack ends in a minute.');
        }),
      ),
      row(
        btn('Jump to Day 7', () => {
          s.daily.day = g().dayOf(Date.now()) - 1;
          s.daily.claimed = 6;
          done('daily', 'Next daily claim is day 7.');
        }),
      ),
      row(
        btn('Pretend the Phone Slept 3 Seconds', () => {
          dlg.close();
          window.dispatchEvent(new Event('apppause'));
          setTimeout(() => window.dispatchEvent(new Event('appresume')), 3000);
          d.log('dev', { what: 'sleep' });
        }),
      ),
    ));

    // skins
    body.append(section('Skins and Pilots',
      row(
        btn('Unlock everything', () => {
          s.owned.ship = SHIP_SKINS.map((k) => k.id);
          s.owned.drone = DRONE_SKINS.map((k) => k.id);
          s.owned.pilot = PILOTS.map((p) => p.id);
          done('skins', 'Every skin and pilot unlocked.');
        }),
        btn('Lock everything again', () => {
          s.owned = { ship: ['rustbucket'], drone: ['scrap'], pilot: ['zib'] };
          s.shipSkin = 'rustbucket';
          s.droneSkin = 'scrap';
          s.pilot = 'zib';
          g().tidy();
          done('skins', 'Skins and pilots back to the free ones.');
        }),
      ),
    ));

    // time
    const speeds = [0.5, 1, 2, 4, 10];
    body.append(section('Time',
      el('div', { cls: 'tabs small', role: 'radiogroup', ariaLabel: 'Game speed' },
        ...speeds.map((n) => {
          const b = el('button', { type: 'button', cls: 'tab', role: 'radio' }, `x${n}`);
          b.setAttribute('aria-checked', String(d.speed.get() === n));
          b.onclick = () => { d.speed.set(n); done('speed', `Game speed times ${n}.`, { n }); };
          return b;
        })),
      row(
        btn('Pretend I was away 1 hour', () => { dlg.close(); d.log('dev', { what: 'away', h: 1 }); d.applyAway(3600); }),
        btn('Away 24 hours', () => { dlg.close(); d.log('dev', { what: 'away', h: 24 }); d.applyAway(24 * 3600); }),
        btn('Away 12 hours', () => { dlg.close(); d.log('dev', { what: 'away', h: 12 }); d.applyAway(12 * 3600); }),
      ),
      row(
        btn('Ripen every plant', () => {
          for (const p of g().s.home.plots) if (p.crop) Object.assign(p, { at: 0, water: 2 });
          done('ripen', 'Every planted pot is ripe.');
        }),
        btn('Send a crystal comet', () => {
          dlg.close();
          d.comet();
          d.log('dev', { what: 'comet' });
        }),
        btn('Give 1,000 of each part', () => {
          for (const id of ['common', 'rare', 'epic', 'legendary']) g().s.parts[id] = (g().s.parts[id] ?? 0) + 1000;
          done('parts', 'Added 1,000 of every part.');
        }),
        btn('Scout ready now', () => {
          g().s.scout.claimedAt = 0;
          done('scout', 'Kip has a part ready.');
        }),
        btn('Give 10 of each crop', () => {
          for (const c of CROPS) g().s.home.crops[c.id] = (g().s.home.crops[c.id] ?? 0) + 10;
          done('crops', 'Added 10 of each crop.');
        }),
        btn('Reset resident requests', () => {
          g().s.home.requests = {};
          done('requests', 'Residents have new requests.');
        }),
      ),
    ));

    // play log
    body.append(section('Play Log',
      el('p', { cls: 'dev-stats' }, d.logStatus()),
      row(btn('Send the log now', () => { d.flushLog(); d.speak('Log sent.'); render(); })),
    ));

    // save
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
    body.append(section('Save',
      el('label', { htmlFor: boxId }, 'Save data (copy it out, or paste one in and load it)'),
      box,
      row(
        btn('Show my save', () => { box.value = JSON.stringify(g().s); box.select(); d.speak('Save shown in the box.'); }),
        btn('Copy my save', () => {
          box.value = JSON.stringify(g().s);
          navigator.clipboard?.writeText(box.value).then(() => d.speak('Save copied.'), () => { box.select(); d.speak('Copying is blocked here. The save is selected in the box instead.'); });
        }),
        btn('Load from box', () => {
          try {
            g().loadSave(normalizeSave(JSON.parse(box.value)));
            done('load', 'Save loaded.');
          } catch {
            d.speak('That text is not a save.');
          }
        }),
      ),
      row(wipe),
    ));
  }

  return {
    open() {
      armed = false;
      render();
      dlg.showModal();
    },
  };
}
