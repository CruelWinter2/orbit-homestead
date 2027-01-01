// The colony's working stations: the Greenhouse (plots that grow crops in real time), the
// Supply Depot's trading post (crops for credits, crystals or a weapon) and the Cantina
// (residents' requests and meals that boost the fleet). All state lives in save.home.
import {
  BOOSTS, VILLAGERS, CROPS, GREENHOUSE, CropDef, HOMESTEAD, MEALS, MealDef, PARTS, PILOTS, RARITY, Rarity, WEAPON_TRADES,
  asteroidReward, stepPrice, SHIELD,
} from './balance';
import type { Game, Plot } from './game';
import { rng } from './sprites';
import { chapters, type Chapter } from './stories';

export type PlotPhase = 'empty' | 'thirsty' | 'growing' | 'ready';

export function crop(id: string): CropDef {
  return CROPS.find((c) => c.id === id) ?? CROPS[0];
}

// Who lives in the colony and asks for crops: the villagers, then the pilots the player owns
// except the one flying the ship right now. Each appears once.
export function residentIds(game: Game): string[] {
  return [...new Set([...VILLAGERS.map((v) => v.id), ...game.s.owned.pilot.filter((id) => id !== game.s.pilot && PILOTS.some((p) => p.id === id))])];
}

export class Homestead {
  constructor(private game: Game) {}

  private get h() {
    return this.game.s.home;
  }

  // One "asteroid pay": what an ordinary asteroid in your best sector pays, with your cargo bonus.
  pay(): number {
    return asteroidReward(this.game.s.bestSector, false) * this.game.creditMult();
  }

  // The same, with the price bonus (Game.priceMult): seeds are priced in these.
  pricePay(): number {
    return asteroidReward(this.game.s.bestSector, false) * this.game.priceMult();
  }

  // What an ordinary asteroid paid at the furthest sector ever reached, with the price bonus:
  // greenhouse upgrades are priced in these.
  bigPay(): number {
    return asteroidReward(this.game.s.maxSector, false) * this.game.priceMult();
  }

  unlocked(): CropDef[] {
    return CROPS.filter((c) => this.game.s.maxSector >= c.fromSector);
  }

  have(id: string): number {
    return this.h.crops[id] ?? 0;
  }

  private take(needs: Record<string, number>): boolean {
    if (Object.entries(needs).some(([id, n]) => this.have(id) < n)) return false;
    for (const [id, n] of Object.entries(needs)) this.h.crops[id] = this.have(id) - n;
    return true;
  }

  // ---------------------------------------------------------------- greenhouse
  growMs(p: Plot): number {
    return this.growMsOf(p.crop!);
  }

  // the forcefield's Greenhouse track makes plants grow faster
  growMsOf(id: string): number {
    return (crop(id).growMinutes * 60e3) / this.game.trackBuff('green');
  }

  // 0 to 1 through the plant's growth.
  progress(p: Plot, now = Date.now()): number {
    if (!p.crop) return 0;
    return Math.max(0, Math.min(1, (now - p.at) / this.growMs(p)));
  }

  msLeft(p: Plot, now = Date.now()): number {
    return p.crop ? Math.max(0, p.at + this.growMs(p) - now) : 0;
  }

  phase(p: Plot, now = Date.now()): PlotPhase {
    if (!p.crop) return 'empty';
    const k = this.progress(p, now);
    if (k >= 1) return 'ready';
    return p.water < (k >= 0.5 ? 2 : 1) ? 'thirsty' : 'growing';
  }

  seedPrice(id: string): number {
    return stepPrice(crop(id).seedPays * this.pricePay());
  }

  plant(i: number, id: string, now = Date.now()): boolean {
    const p = this.h.plots[i];
    const price = this.seedPrice(id);
    if (!p || p.crop || this.game.s.credits < price || !this.unlocked().some((c) => c.id === id)) return false;
    this.game.s.credits -= price;
    Object.assign(p, { crop: id, at: now, water: 0 });
    if (this.h.upgrades.sprinkler) this.sprinkle(p);
    return true;
  }

  water(i: number, now = Date.now()): boolean {
    const p = this.h.plots[i];
    if (!p || this.phase(p, now) !== 'thirsty') return false;
    p.water++;
    // planting a little earlier is the same as growing faster
    p.at -= this.growMs(p) * HOMESTEAD.waterSpeedup;
    return true;
  }

  // Sprinklers give a plant both its waterings straight away.
  private sprinkle(p: Plot) {
    while (p.crop && p.water < 2) {
      p.water++;
      p.at -= this.growMs(p) * HOMESTEAD.waterSpeedup;
    }
  }

  yieldOf(p: Plot): number {
    return HOMESTEAD.baseYield + p.water + this.h.upgrades.soil;
  }

  harvest(i: number, now = Date.now()): { id: string; n: number; stamps: { name: string; crystals: number }[] } | null {
    const p = this.h.plots[i];
    if (!p || this.phase(p, now) !== 'ready') return null;
    const id = p.crop!;
    const n = this.yieldOf(p);
    this.h.crops[id] = this.have(id) + n;
    this.h.grown[id] = (this.h.grown[id] ?? 0) + n;
    Object.assign(p, { crop: null, at: 0, water: 0 });
    return { id, n, stamps: this.stampUp(id) };
  }

  // ---------------------------------------------------------------- collection book
  stamps(id: string): number {
    return this.h.stamps[id] ?? 0;
  }

  // Awards any stamps a crop has earned; returns them (with their crystal gifts).
  private stampUp(id: string) {
    const got: { name: string; crystals: number }[] = [];
    const grown = this.h.grown[id] ?? 0;
    while (this.stamps(id) < GREENHOUSE.stamps.length && grown >= GREENHOUSE.stamps[this.stamps(id)].grown) {
      const st = GREENHOUSE.stamps[this.stamps(id)];
      this.h.stamps[id] = this.stamps(id) + 1;
      this.game.s.crystals += st.crystals;
      got.push({ name: st.name, crystals: st.crystals });
    }
    return got;
  }

  // ---------------------------------------------------------------- greenhouse upgrades
  // The next thing each upgrade costs, or null when it's maxed.
  upgradePrice(kind: 'plot' | 'soil' | 'sprinkler'): { credits?: number; crystals?: number } | null {
    const u = this.h.upgrades;
    if (kind === 'plot') {
      const set = GREENHOUSE.plotSets[u.plotSets];
      if (!set) return null;
      return set.pays ? { credits: stepPrice(set.pays * this.bigPay()) } : { crystals: set.crystals };
    }
    if (kind === 'soil') return u.soil < GREENHOUSE.soilPays.length ? { credits: stepPrice(GREENHOUSE.soilPays[u.soil] * this.bigPay()) } : null;
    return u.sprinkler ? null : { crystals: GREENHOUSE.sprinklerCrystals };
  }

  buyUpgrade(kind: 'plot' | 'soil' | 'sprinkler'): boolean {
    const price = this.upgradePrice(kind);
    if (!price || !this.game.canAfford(price)) return false;
    this.game.s.credits -= price.credits ?? 0;
    this.game.s.crystals -= price.crystals ?? 0;
    const u = this.h.upgrades;
    if (kind === 'plot') {
      u.plotSets++;
      for (let i = 0; i < GREENHOUSE.plotStep; i++) this.h.plots.push({ crop: null, at: 0, water: 0 });
    } else if (kind === 'soil') u.soil++;
    else {
      u.sprinkler = true;
      for (const p of this.h.plots) if (this.phase(p) !== 'ready') this.sprinkle(p);
    }
    return true;
  }

  // ---------------------------------------------------------------- trading post
  window(now = Date.now()): number {
    return Math.floor(now / (HOMESTEAD.marketHours * 3600e3));
  }

  nextWindowIn(now = Date.now()): number {
    return (this.window(now) + 1) * HOMESTEAD.marketHours * 3600e3 - now;
  }

  private freshMarket(now = Date.now()) {
    const w = this.window(now);
    if (this.h.market.window !== w) this.h.market = { window: w, weaponDone: false };
    return this.h.market;
  }

  // This window's price swing for a crop (x0.7 to x1.4), the same for everyone at the same time.
  swing(id: string, now = Date.now()): number {
    const r = rng(this.window(now) * 97 + CROPS.findIndex((c) => c.id === id) * 13 + 5);
    r();
    const [lo, hi] = HOMESTEAD.priceSwing;
    return lo + r() * (hi - lo);
  }

  sellPrice(id: string, now = Date.now()): number {
    // the Greenhouse track raises what a harvest is worth, and Civilization what traders pay
    return Math.ceil(crop(id).sellPays * this.pay() * this.swing(id, now) * this.game.trackBuff('green', now) * this.game.trackBuff('civ', now));
  }

  sell(id: string, n: number, now = Date.now()): number {
    const count = Math.min(n, this.have(id));
    if (count <= 0) return 0;
    const total = this.sellPrice(id, now) * count;
    this.h.crops[id] = this.have(id) - count;
    this.game.addCredits(total);
    return total;
  }

  // The window's special offer (crops for crafting parts), picked from the crops you can grow.
  specials(now = Date.now()) {
    const m = this.freshMarket(now);
    const r = rng(m.window * 31 + 7);
    const can = this.unlocked();
    r();
    const wCan = can.filter((c) => WEAPON_TRADES[c.id]);
    const wId = wCan.length ? wCan[Math.floor(r() * wCan.length)].id : null;
    return {
      parts: wId ? { crop: wId, need: WEAPON_TRADES[wId], part: this.tradePart(), n: PARTS.tradeCount, done: m.weaponDone } : null,
    };
  }

  // The parts trade pays parts one rarity better than your progress rarity (Epic at most).
  tradePart(): Rarity {
    const order = Object.keys(RARITY) as Rarity[];
    return order[Math.min(2, order.indexOf(this.game.partRarity()) + 1)];
  }

  // (market.weaponDone records whether this window's parts offer was taken)
  tradeParts(now = Date.now()): { id: string; n: number } | null {
    const sp = this.specials(now).parts;
    if (!sp || sp.done || !this.take({ [sp.crop]: sp.need })) return null;
    this.h.market.weaponDone = true;
    this.game.addPart(sp.part, sp.n, 'trade');
    return { id: sp.part, n: sp.n };
  }

  // ---------------------------------------------------------------- cantina: residents
  residents(): string[] {
    return residentIds(this.game);
  }

  friendship(id: string): number {
    return this.h.friends[id] ?? 0;
  }

  // A resident's current request, made up the first time it is asked for.
  request(id: string, now = Date.now()) {
    let q = this.h.requests[id];
    const can = this.unlocked();
    if (!q || !can.some((c) => c.id === q!.crop)) {
      const r = rng(Math.floor(now / 1000) + id.length * 977);
      const c = can[Math.floor(r() * can.length)];
      q = { crop: c.id, n: 3 + Math.floor(r() * 4), readyAt: 0 };
      this.h.requests[id] = q;
    }
    return { ...q, part: this.game.partRarity(), parts: HOMESTEAD.requestGiftParts, waitMs: Math.max(0, q.readyAt - now) };
  }

  // Fills a request: the resident gives crafting parts, friendship goes up (a crystal gift at
  // full friendship) and they think of something new after a short while.
  fill(id: string, now = Date.now()): { part: Rarity; parts: number; level: number; gift: number; story: Chapter | null } | null {
    const q = this.request(id, now);
    if (q.waitMs > 0 || !this.take({ [q.crop]: q.n })) return null;
    this.game.addPart(q.part, q.parts, 'friend');
    const before = this.friendship(id);
    const level = Math.min(HOMESTEAD.friendshipMax, before + 1);
    this.h.friends[id] = level;
    const gift = level === HOMESTEAD.friendshipMax && before < level ? HOMESTEAD.friendGiftCrystals : 0;
    this.game.s.crystals += gift;
    const r = rng(now % 1e9);
    const can = this.unlocked();
    this.h.requests[id] = { crop: can[Math.floor(r() * can.length)].id, n: 3 + Math.floor(r() * 4), readyAt: now + this.requestGapMs(now) };
    // each new friendship star tells the next chapter of the resident's story
    const story = level > before ? chapters(id)[level - 1] ?? null : null;
    return { part: q.part, parts: q.parts, level, gift, story };
  }

  // How long a resident waits before asking again: the Civilization track shortens it, down to
  // SHIELD.visitFloor of the usual wait.
  requestGapMs(now = Date.now()): number {
    const cut = Math.max(SHIELD.visitFloor, 2 - this.game.trackBuff('civ', now));
    return HOMESTEAD.requestCooldownMinutes * 60e3 * cut;
  }

  // Story chapters a resident has told (one per friendship star), and how many of them are still unread.
  storiesTold(id: string): Chapter[] {
    return chapters(id).slice(0, this.friendship(id));
  }

  unread(id: string): number {
    return Math.max(0, this.storiesTold(id).length - (this.h.stories[id] ?? 0));
  }

  markRead(id: string) {
    this.h.stories[id] = this.storiesTold(id).length;
  }

  // ---------------------------------------------------------------- cantina: meals
  canCook(m: MealDef): boolean {
    return Object.entries(m.needs).every(([id, n]) => this.have(id) >= n);
  }

  // a boost already at its cap (within a minute) has no room for another meal; time under a
  // running Shop multiplier doesn't count towards the cap
  boostFull(kind: keyof typeof BOOSTS, now = Date.now()): boolean {
    return this.h.boosts[kind] - this.game.mealStart(kind, now) >= HOMESTEAD.boostMaxMinutes * 60e3 - 60e3;
  }

  cook(m: MealDef, now = Date.now()): boolean {
    if (this.boostFull(m.boost, now) || !this.take(m.needs)) return false;
    const b = this.h.boosts;
    const start = this.game.mealStart(m.boost, now);
    b[m.boost] = Math.min(start + HOMESTEAD.boostMaxMinutes * 60e3, Math.max(start, b[m.boost]) + m.minutes * 60e3);
    return true;
  }

  boostLeft(kind: keyof typeof BOOSTS, now = Date.now()): number {
    return Math.max(0, this.h.boosts[kind] - now);
  }
}

export { MEALS };
