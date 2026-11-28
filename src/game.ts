import {
  BALANCE, UPGRADES, UpgradeId, asteroidHp, asteroidReward, bulkCost, rateLevelCap, typeForSector,
} from './balance';

export interface Settings {
  sound: boolean;
  haptics: boolean;
  // off: nothing spoken; key: sectors, bosses and purchases; all: also every asteroid
  speech: 'off' | 'key' | 'all';
  autoBoss: boolean;
}

export interface SaveData {
  v: 1;
  credits: number;
  crystals: number;
  totalEarned: number;
  sector: number;
  bestSector: number;
  kills: number;
  bossFailed: boolean;
  levels: Record<UpgradeId, number>;
  lastSeen: number;
  settings: Settings;
}

export interface Asteroid {
  hp: number;
  maxHp: number;
  boss: boolean;
  type: number;
  seed: number;
}

export type GameEvent =
  | { kind: 'shot'; tap: boolean; damage: number }
  | { kind: 'break'; reward: number; boss: boolean; type: number }
  | { kind: 'spawn'; boss: boolean }
  | { kind: 'bossStart'; seconds: number }
  | { kind: 'bossWarn'; seconds: number }
  | { kind: 'bossFail' }
  | { kind: 'sector'; sector: number; newType: boolean; typeIndex: number }
  | { kind: 'upgrade'; id: UpgradeId; count: number; level: number };

export function freshSave(): SaveData {
  return {
    v: 1,
    credits: 0,
    crystals: 0,
    totalEarned: 0,
    sector: 1,
    bestSector: 1,
    kills: 0,
    bossFailed: false,
    levels: { power: 0, rate: 0, cargo: 0 },
    lastSeen: Date.now(),
    settings: { sound: true, haptics: true, speech: 'key', autoBoss: true },
  };
}

export class Game {
  s: SaveData;
  asteroid: Asteroid | null = null;
  respawnIn = 0;
  arriveLeft = 0;
  bossLeft = 0;
  private fireIn = 0;
  private bossWarned = false;
  private tapTimes: number[] = [];
  private listeners: ((e: GameEvent) => void)[] = [];

  constructor(save: SaveData) {
    this.s = save;
    this.spawn(false);
  }

  on(fn: (e: GameEvent) => void) {
    this.listeners.push(fn);
  }

  private emit(e: GameEvent) {
    for (const fn of this.listeners) fn(e);
  }

  // ---- derived stats
  damage(): number {
    return BALANCE.shipBaseDamage * Math.pow(this.def('power').effect, this.s.levels.power);
  }

  rate(): number {
    return Math.min(BALANCE.maxRate, BALANCE.shipBaseRate * Math.pow(this.def('rate').effect, this.s.levels.rate));
  }

  cargoMult(): number {
    return Math.pow(this.def('cargo').effect, this.s.levels.cargo);
  }

  def(id: UpgradeId) {
    return UPGRADES.find((u) => u.id === id)!;
  }

  levelCap(id: UpgradeId): number {
    return id === 'rate' ? rateLevelCap() : Infinity;
  }

  inBoss(): boolean {
    return !!this.asteroid?.boss;
  }

  // Credits per second against ordinary asteroids of the current sector.
  incomePerSecond(): number {
    const hp = asteroidHp(this.s.sector, false);
    const shots = Math.ceil(hp / this.damage());
    const seconds = shots / this.rate() + BALANCE.respawnSeconds + BALANCE.arriveSeconds;
    return (asteroidReward(this.s.sector, false) * this.cargoMult()) / seconds;
  }

  // ---- simulation
  update(dt: number) {
    if (this.inBoss() && this.arriveLeft <= 0) {
      this.bossLeft -= dt;
      if (!this.bossWarned && this.bossLeft <= 10) {
        this.bossWarned = true;
        this.emit({ kind: 'bossWarn', seconds: 10 });
      }
      if (this.bossLeft <= 0) {
        this.s.bossFailed = true;
        this.s.kills = 0;
        this.emit({ kind: 'bossFail' });
        this.asteroid = null;
        this.respawnIn = BALANCE.respawnSeconds;
        return;
      }
    }

    if (!this.asteroid) {
      this.respawnIn -= dt;
      if (this.respawnIn <= 0) this.spawn(this.shouldStartBoss());
      return;
    }

    if (this.arriveLeft > 0) {
      this.arriveLeft -= dt;
      return;
    }

    this.fireIn -= dt;
    const interval = 1 / this.rate();
    while (this.fireIn <= 0 && this.asteroid) {
      this.fireIn += interval;
      this.hit(false);
    }
    if (!this.asteroid) this.fireIn = Math.max(this.fireIn, 0);
  }

  tap(now: number): boolean {
    this.tapTimes = this.tapTimes.filter((t) => now - t < 1000);
    if (this.tapTimes.length >= BALANCE.maxTapsPerSecond || !this.asteroid) return false;
    this.tapTimes.push(now);
    this.hit(true);
    return true;
  }

  challengeBoss() {
    if (this.inBoss() || this.s.kills < BALANCE.asteroidsPerSector) return;
    this.spawn(true);
  }

  canChallenge(): boolean {
    return !this.inBoss() && this.s.bossFailed && this.s.kills >= BALANCE.asteroidsPerSector;
  }

  private shouldStartBoss(): boolean {
    if (this.s.kills < BALANCE.asteroidsPerSector) return false;
    return !this.s.bossFailed || this.s.settings.autoBoss;
  }

  private spawn(boss: boolean) {
    const maxHp = asteroidHp(this.s.sector, boss);
    this.asteroid = {
      hp: maxHp,
      maxHp,
      boss,
      type: typeForSector(this.s.sector),
      seed: Math.floor(Math.random() * 1e9),
    };
    this.arriveLeft = BALANCE.arriveSeconds;
    this.fireIn = 0;
    if (boss) {
      this.bossLeft = BALANCE.bossSeconds;
      this.bossWarned = false;
      this.emit({ kind: 'bossStart', seconds: BALANCE.bossSeconds });
    }
    this.emit({ kind: 'spawn', boss });
  }

  private hit(tap: boolean) {
    const a = this.asteroid;
    if (!a) return;
    const damage = this.damage();
    a.hp -= damage;
    this.emit({ kind: 'shot', tap, damage });
    if (a.hp > 0) return;

    const reward = asteroidReward(this.s.sector, a.boss) * this.cargoMult();
    this.s.credits += reward;
    this.s.totalEarned += reward;
    this.asteroid = null;
    this.respawnIn = BALANCE.respawnSeconds;
    this.emit({ kind: 'break', reward, boss: a.boss, type: a.type });

    if (a.boss) {
      const oldType = typeForSector(this.s.sector);
      this.s.sector++;
      this.s.bestSector = Math.max(this.s.bestSector, this.s.sector);
      this.s.kills = 0;
      this.s.bossFailed = false;
      const typeIndex = typeForSector(this.s.sector);
      this.emit({ kind: 'sector', sector: this.s.sector, newType: typeIndex !== oldType, typeIndex });
    } else if (this.s.kills < BALANCE.asteroidsPerSector) {
      this.s.kills++;
    } else if (this.s.bossFailed && this.s.settings.autoBoss) {
      // After a failed boss, auto mode farms another full sector before retrying.
      this.s.kills = 0;
      this.s.bossFailed = false;
    }
  }

  // ---- upgrades
  quote(id: UpgradeId, want: number) {
    const def = this.def(id);
    const level = this.s.levels[id];
    const cap = this.levelCap(id);
    const q = bulkCost(def, level, want, this.s.credits, cap);
    if (want === Infinity && q.count === 0 && level < cap) {
      return { total: bulkCost(def, level, 1, Infinity, cap).total, count: 1 };
    }
    return q;
  }

  buy(id: UpgradeId, want: number): boolean {
    const q = this.quote(id, want);
    if (q.count === 0 || q.total > this.s.credits) return false;
    this.s.credits -= q.total;
    this.s.levels[id] += q.count;
    this.emit({ kind: 'upgrade', id, count: q.count, level: this.s.levels[id] });
    return true;
  }

  // ---- offline
  offlineEarnings(seconds: number): { credits: number; seconds: number } {
    const capped = Math.min(seconds, BALANCE.offlineMaxHours * 3600);
    if (capped < BALANCE.offlineMinSeconds) return { credits: 0, seconds: 0 };
    return { credits: this.incomePerSecond() * capped, seconds: capped };
  }

  addCredits(n: number) {
    this.s.credits += n;
    this.s.totalEarned += n;
  }
}
