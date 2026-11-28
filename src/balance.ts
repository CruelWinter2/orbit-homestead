// Every tunable number in the Belt lives here.

export type UpgradeId = 'power' | 'rate' | 'cargo';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  baseCost: number;
  costGrowth: number;
  // Multiplier applied once per level (1.1 = +10% per level, compounding).
  effect: number;
}

export const BALANCE = {
  shipBaseDamage: 5,
  shipBaseRate: 1, // shots per second
  maxRate: 10,

  asteroidsPerSector: 10,
  hpBase: 20,
  hpGrowth: 1.4,
  rewardBase: 3,
  rewardGrowth: 1.18,
  respawnSeconds: 0.3,
  // How long a new asteroid takes to drift into place. The fleet holds fire until it arrives.
  arriveSeconds: 1.5,

  bossHpMult: 8,
  bossRewardMult: 5,
  bossSeconds: 30,

  // Each asteroid type covers this many sectors before the next one appears.
  sectorsPerType: 10,

  offlineMaxHours: 8,
  offlineMinSeconds: 60,
  maxTapsPerSecond: 8,
};

export const UPGRADES: UpgradeDef[] = [
  { id: 'power', name: 'Laser Power', baseCost: 10, costGrowth: 1.2, effect: 1.1 },
  { id: 'rate', name: 'Fire Rate', baseCost: 25, costGrowth: 1.25, effect: 1.05 },
  { id: 'cargo', name: 'Cargo Value', baseCost: 12, costGrowth: 1.2, effect: 1.1 },
];

export interface AsteroidType {
  name: string;
  body: string;
  shade: string;
  rim: string;
  crack: string;
}

export const ASTEROID_TYPES: AsteroidType[] = [
  { name: 'Rocky', body: '#7a6352', shade: '#4d3c31', rim: '#a3866f', crack: '#2a1f19' },
  { name: 'Icy', body: '#9fd3e8', shade: '#5f9ab3', rim: '#e2f6ff', crack: '#2f6a85' },
  { name: 'Metallic', body: '#8d949c', shade: '#565c63', rim: '#d0d6dc', crack: '#2b2f33' },
  { name: 'Crystal', body: '#a77be0', shade: '#6a43a3', rim: '#e6ccff', crack: '#3b1f63' },
  { name: 'Molten', body: '#b5532f', shade: '#6e2a17', rim: '#ffb36b', crack: '#ffdf7a' },
  { name: 'Void', body: '#2b2d4a', shade: '#16172b', rim: '#7d84ff', crack: '#b9bdff' },
];

export function typeForSector(sector: number): number {
  return Math.floor((sector - 1) / BALANCE.sectorsPerType) % ASTEROID_TYPES.length;
}

export function upgradeCost(def: UpgradeDef, level: number): number {
  return Math.ceil(def.baseCost * Math.pow(def.costGrowth, level));
}

// Total cost and count for buying up to `want` levels starting at `level` with `credits`.
export function bulkCost(def: UpgradeDef, level: number, want: number, credits: number, cap = Infinity) {
  let total = 0;
  let count = 0;
  while (count < want && level + count < cap) {
    const c = upgradeCost(def, level + count);
    if (want === Infinity && total + c > credits) break;
    total += c;
    count++;
  }
  return { total, count };
}

export function asteroidHp(sector: number, boss: boolean): number {
  const hp = BALANCE.hpBase * Math.pow(BALANCE.hpGrowth, sector - 1);
  return Math.ceil(boss ? hp * BALANCE.bossHpMult : hp);
}

export function asteroidReward(sector: number, boss: boolean): number {
  const r = BALANCE.rewardBase * Math.pow(BALANCE.rewardGrowth, sector - 1);
  return boss ? r * BALANCE.bossRewardMult : r;
}

// Fire Rate stops being buyable once it reaches the cap.
export function rateLevelCap(): number {
  const def = UPGRADES.find((u) => u.id === 'rate')!;
  return Math.ceil(Math.log(BALANCE.maxRate / BALANCE.shipBaseRate) / Math.log(def.effect));
}
