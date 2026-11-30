// The colony's working stations: the Greenhouse (plots that grow crops in real time), the
// Supply Depot's trading post (crops for credits, crystals or a weapon) and the Cantina
// (residents' requests and meals that boost the fleet). All state lives in save.home.
import {
  BOOSTS, CROPS, CRYSTAL_TRADES, CropDef, HOMESTEAD, MEALS, MealDef, PARTS, PILOTS, RARITY, Rarity, WEAPON_TRADES,
  asteroidReward,
} from './balance';
import type { Game, Plot } from './game';
import { rng } from './sprites';

export type PlotPhase = 'empty' | 'thirsty' | 'growing' | 'ready';

export function crop(id: string): CropDef {
  return CROPS.find((c) => c.id === id) ?? CROPS[0];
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

  unlocked(): CropDef[] {
    return CROPS.filter((c) => this.game.s.bestSector >= c.fromSector);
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
    return crop(p.crop!).growMinutes * 60e3;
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
    return Math.ceil(crop(id).seedPays * this.pay());
  }

  plant(i: number, id: string, now = Date.now()): boolean {
    const p = this.h.plots[i];
    const price = this.seedPrice(id);
    if (!p || p.crop || this.game.s.credits < price || !this.unlocked().some((c) => c.id === id)) return false;
    this.game.s.credits -= price;
    Object.assign(p, { crop: id, at: now, water: 0 });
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

  yieldOf(p: Plot): number {
    return HOMESTEAD.baseYield + p.water;
  }

  harvest(i: number, now = Date.now()): { id: string; n: number } | null {
    const p = this.h.plots[i];
    if (!p || this.phase(p, now) !== 'ready') return null;
    const id = p.crop!;
    const n = this.yieldOf(p);
    this.h.crops[id] = this.have(id) + n;
    this.h.grown[id] = (this.h.grown[id] ?? 0) + n;
    Object.assign(p, { crop: null, at: 0, water: 0 });
    return { id, n };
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
    if (this.h.market.window !== w) this.h.market = { window: w, crystalDone: false, weaponDone: false };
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
    return Math.ceil(crop(id).sellPays * this.pay() * this.swing(id, now));
  }

  sell(id: string, n: number, now = Date.now()): number {
    const count = Math.min(n, this.have(id));
    if (count <= 0) return 0;
    const total = this.sellPrice(id, now) * count;
    this.h.crops[id] = this.have(id) - count;
    this.game.addCredits(total);
    return total;
  }

  // The window's two special offers, picked from the crops you can grow.
  specials(now = Date.now()) {
    const m = this.freshMarket(now);
    const r = rng(m.window * 31 + 7);
    const can = this.unlocked();
    const cId = can[Math.floor(r() * can.length)].id;
    const wCan = can.filter((c) => WEAPON_TRADES[c.id]);
    const wId = wCan.length ? wCan[Math.floor(r() * wCan.length)].id : null;
    return {
      crystal: { crop: cId, ...CRYSTAL_TRADES[cId], done: m.crystalDone },
      parts: wId ? { crop: wId, need: WEAPON_TRADES[wId], part: this.tradePart(), n: PARTS.tradeCount, done: m.weaponDone } : null,
    };
  }

  // The parts trade pays parts one rarity better than your crates usually hold (Epic at most).
  tradePart(): Rarity {
    const order = Object.keys(RARITY) as Rarity[];
    return order[Math.min(2, order.indexOf(this.game.partRarity()) + 1)];
  }

  tradeCrystals(now = Date.now()): number {
    const sp = this.specials(now).crystal;
    if (sp.done || !this.take({ [sp.crop]: sp.need })) return 0;
    this.h.market.crystalDone = true;
    this.game.s.crystals += sp.crystals;
    return sp.crystals;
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
    return this.game.s.owned.pilot.filter((id) => PILOTS.some((p) => p.id === id));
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
    return { ...q, reward: this.requestReward(q.crop, q.n), waitMs: Math.max(0, q.readyAt - now) };
  }

  requestReward(id: string, n: number): number {
    return Math.ceil(crop(id).sellPays * n * HOMESTEAD.requestPayMult * this.pay());
  }

  // Fills a request: pays credits, raises friendship (a crystal gift at full friendship) and
  // the resident thinks of something new after a short while.
  fill(id: string, now = Date.now()): { credits: number; level: number; gift: number } | null {
    const q = this.request(id, now);
    if (q.waitMs > 0 || !this.take({ [q.crop]: q.n })) return null;
    this.game.addCredits(q.reward);
    const before = this.friendship(id);
    const level = Math.min(HOMESTEAD.friendshipMax, before + 1);
    this.h.friends[id] = level;
    const gift = level === HOMESTEAD.friendshipMax && before < level ? HOMESTEAD.friendGiftCrystals : 0;
    this.game.s.crystals += gift;
    const r = rng(now % 1e9);
    const can = this.unlocked();
    this.h.requests[id] = { crop: can[Math.floor(r() * can.length)].id, n: 3 + Math.floor(r() * 4), readyAt: now + HOMESTEAD.requestCooldownMinutes * 60e3 };
    return { credits: q.reward, level, gift };
  }

  // ---------------------------------------------------------------- cantina: meals
  canCook(m: MealDef): boolean {
    return Object.entries(m.needs).every(([id, n]) => this.have(id) >= n);
  }

  cook(m: MealDef, now = Date.now()): boolean {
    if (!this.take(m.needs)) return false;
    const b = this.h.boosts;
    const from = Math.max(now, b[m.boost]);
    b[m.boost] = Math.min(now + HOMESTEAD.boostMaxMinutes * 60e3, from + m.minutes * 60e3);
    return true;
  }

  boostLeft(kind: keyof typeof BOOSTS, now = Date.now()): number {
    return Math.max(0, this.h.boosts[kind] - now);
  }
}

export { MEALS };
