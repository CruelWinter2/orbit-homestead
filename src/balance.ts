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

  bossHpMult: 5,
  bossRewardMult: 5,
  bossSeconds: 30,

  // Each asteroid type covers this many sectors before the next one appears.
  sectorsPerType: 10,

  offlineMaxHours: 8,
  offlineMinSeconds: 60,
  maxTapsPerSecond: 8,
};

export const UPGRADES: UpgradeDef[] = [
  { id: 'power', name: 'Laser Power', baseCost: 10, costGrowth: 1.3, effect: 1.15 },
  { id: 'rate', name: 'Fire Rate', baseCost: 25, costGrowth: 1.3, effect: 1.1 },
  { id: 'cargo', name: 'Cargo Value', baseCost: 12, costGrowth: 1.3, effect: 1.15 },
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

// ---------------------------------------------------------------- asteroid tiers

export interface TierDef {
  id: 'common' | 'rich' | 'rare' | 'legendary';
  name: string;
  chance: number; // percent, rolled for ordinary asteroids only
  hpMult: number;
  rewardMult: number;
  crystals: number;
}

export const TIERS: TierDef[] = [
  { id: 'common', name: 'Common', chance: 89, hpMult: 1, rewardMult: 1, crystals: 0 },
  { id: 'rich', name: 'Rich', chance: 8, hpMult: 1.5, rewardMult: 3, crystals: 0 },
  { id: 'rare', name: 'Rare', chance: 2.5, hpMult: 2, rewardMult: 10, crystals: 0 },
  { id: 'legendary', name: 'Legendary', chance: 0.5, hpMult: 3, rewardMult: 50, crystals: 5 },
];

export function rollTier(roll = Math.random() * 100): number {
  let acc = 0;
  for (let i = TIERS.length - 1; i > 0; i--) {
    acc += TIERS[i].chance;
    if (roll < acc) return i;
  }
  return 0;
}

// ---------------------------------------------------------------- weapons

export const WEAPON_FAMILIES = [
  'Pulse Laser', 'Ion Beam', 'Plasma Cutter', 'Railgun',
  'Graviton Lance', 'Nova Cannon', 'Quasar Driver', 'Singularity Projector',
];
export const MARKS_PER_FAMILY = 5;
export const MAX_WEAPON_TIER = WEAPON_FAMILIES.length * MARKS_PER_FAMILY - 1;
const ROMAN = ['I', 'II', 'III', 'IV', 'V'];

export function weaponName(tier: number): string {
  return `${WEAPON_FAMILIES[Math.floor(tier / MARKS_PER_FAMILY)]} Mk ${ROMAN[tier % MARKS_PER_FAMILY]}`;
}

// Every tier doubles damage; tier 0 matches the ship's starting damage.
export function weaponDamage(tier: number): number {
  return BALANCE.shipBaseDamage * Math.pow(2, tier);
}

export const CRATES = {
  // Price follows what an asteroid in your best sector pays, and creeps up with each crate bought.
  rewardsPerCrate: 20,
  priceGrowth: 1.03,
  // Crates hand out weapons around (best sector / sectorsPerTier), with a chance of one or two better.
  sectorsPerTier: 5,
  bonusTierChances: [70, 25, 5],
  // Chance an ordinary broken asteroid drops a free weapon.
  dropChance: 2,
};

export const DRONE_SLOT_COSTS = [100, 300];

// ---------------------------------------------------------------- skins and pilots

export type FireMethod = 'single' | 'twin' | 'triple' | 'laser';

export const FIRE_METHODS: Record<FireMethod, { name: string; bolts: number; perBolt: number; about: string }> = {
  single: { name: 'Single Shot', bolts: 1, perBolt: 1, about: 'one bolt per shot' },
  twin: { name: 'Twin Shot', bolts: 2, perBolt: 0.6, about: 'two bolts per shot, 120% damage' },
  triple: { name: 'Triple Shot', bolts: 3, perBolt: 0.5, about: 'three bolts in a fan, 150% damage' },
  laser: { name: 'Steady Laser', bolts: 0, perBolt: 2, about: 'an unbroken beam, double damage, hits 20 times a second' },
};
export const LASER_TICKS_PER_SECOND = 20;

export interface Price { credits?: number; crystals?: number }

export interface ShipSkinDef { id: string; name: string; price: Price; damage: number; rate: number; method: FireMethod }
export interface DroneSkinDef { id: string; name: string; price: Price; damage: number; rate: number; method: FireMethod }
export interface PilotDef { id: string; name: string; about: string; price: Price; credits: number }

export const SHIP_SKINS: ShipSkinDef[] = [
  { id: 'rustbucket', name: 'Rustbucket', price: {}, damage: 0, rate: 0, method: 'single' },
  { id: 'patchwork', name: 'Patchwork', price: { credits: 5000 }, damage: 5, rate: 0, method: 'single' },
  { id: 'hauler', name: 'Hauler', price: { credits: 50000 }, damage: 0, rate: 5, method: 'single' },
  { id: 'redline', name: 'Redline', price: { credits: 500000 }, damage: 10, rate: 5, method: 'single' },
  { id: 'prospector', name: 'Prospector', price: { crystals: 50 }, damage: 15, rate: 5, method: 'single' },
  { id: 'ironclad', name: 'Ironclad', price: { crystals: 150 }, damage: 20, rate: 10, method: 'single' },
  { id: 'comet', name: 'Comet', price: { crystals: 400 }, damage: 25, rate: 10, method: 'twin' },
  { id: 'aurora', name: 'Aurora', price: { crystals: 1000 }, damage: 35, rate: 15, method: 'twin' },
  { id: 'nebula', name: 'Nebula Runner', price: { crystals: 2500 }, damage: 50, rate: 20, method: 'triple' },
  { id: 'solar', name: 'Solar Crown', price: { crystals: 6000 }, damage: 75, rate: 25, method: 'triple' },
  { id: 'void', name: 'Void Monarch', price: { crystals: 15000 }, damage: 100, rate: 30, method: 'laser' },
];

export const DRONE_SKINS: DroneSkinDef[] = [
  { id: 'scrap', name: 'Scrap Drone', price: {}, damage: 0, rate: 0, method: 'single' },
  { id: 'tincan', name: 'Tin Can', price: { credits: 10000 }, damage: 5, rate: 0, method: 'single' },
  { id: 'buzzer', name: 'Buzzer', price: { credits: 250000 }, damage: 5, rate: 5, method: 'single' },
  { id: 'scout', name: 'Scout', price: { crystals: 30 }, damage: 15, rate: 5, method: 'single' },
  { id: 'hornet', name: 'Hornet', price: { crystals: 100 }, damage: 25, rate: 10, method: 'single' },
  { id: 'starling', name: 'Starling', price: { crystals: 300 }, damage: 50, rate: 15, method: 'single' },
  { id: 'wraith', name: 'Wraith', price: { crystals: 800 }, damage: 100, rate: 20, method: 'single' },
  { id: 'seraph', name: 'Seraph', price: { crystals: 2000 }, damage: 150, rate: 25, method: 'twin' },
];

export const PILOTS: PilotDef[] = [
  { id: 'zib', name: 'Zib', about: 'a cheerful green alien', price: {}, credits: 0 },
  { id: 'pip', name: 'Pip-9', about: 'a small repair robot', price: { credits: 20000 }, credits: 5 },
  { id: 'mora', name: 'Mora', about: 'a grizzled human captain', price: { credits: 400000 }, credits: 10 },
  { id: 'quill', name: 'Quill', about: 'a squid-like navigator', price: { crystals: 75 }, credits: 15 },
  { id: 'grizz', name: 'Grizz', about: 'a space bear in goggles', price: { crystals: 250 }, credits: 25 },
  { id: 'lumi', name: 'Lumi', about: 'a glowing star spirit', price: { crystals: 700 }, credits: 40 },
  { id: 'vex', name: 'Vex', about: 'a hotshot ace pilot', price: { crystals: 2000 }, credits: 60 },
  { id: 'navigator', name: 'The Navigator', about: 'an ancient, hooded being', price: { crystals: 6000 }, credits: 100 },
];

// ---------------------------------------------------------------- weak spots

export const WEAK_SPOT = {
  damageMult: 1.25,
  // Angle from straight below the asteroid, in radians. The spot never sits dead centre,
  // so the ship has to move to line up.
  minAngle: 0.12,
  maxAngle: 0.38,
  // Shots land on the asteroid's edge (at edgeRadius x its radius) facing the ship.
  // They count as weak-spot hits when that point is within hitRadius of the spot's
  // centre, i.e. when the bolts visibly touch the glowing spot.
  edgeRadius: 0.82,
  spotRadius: 0.13,
  hitRadius: 0.2,
  // A new spot is placed at least this far (radians) from the old one.
  minShift: 0.2,
  // The spot moves to a new place this often while an asteroid lasts.
  moveSeconds: 8,
};
