// Every tunable number in the Belt lives here.
import { numbersFirst } from './effectText';

export type UpgradeId = 'power' | 'rate' | 'cargo';

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  baseCost: number;
  costGrowth: number;
  // Multiplier applied once per level (1.1 = +10% per level, compounding).
  effect: number;
  // Highest level that can be bought (otherwise the last level whose price fits in a number).
  maxLevel?: number;
  // A gentler start: prices grow by `growth` a level up to level `until`, then by `climb` until
  // they meet the usual costGrowth curve, which they follow from there.
  early?: { growth: number; until: number; climb: number };
  // A gentler finish: each level past `from` multiplies by `effect` and its price by `growth`.
  late?: { from: number; effect: number; growth: number };
}

export const BALANCE = {
  shipBaseDamage: 5,
  shipBaseRate: 1, // shots per second
  maxRate: 10,

  asteroidsPerSector: 10,
  // The last sector. Breaking its giant finishes the journey; the fleet keeps mining it after.
  finalSector: 2000,
  // In the final sector an asteroid never has less health than this many volleys from the whole
  // fleet (a giant bossHpMult times that), so the strongest fleet still has to work on each one.
  finalVolleys: 10,
  hpBase: 20,
  // Health growth per sector, set so a smart spender with the best ships needs about 75 hours of
  // play (offline earnings included) to reach sector 500, and one who buys less Cargo still gets there.
  hpGrowth: 1.31,
  // Past the sector where the top weapon (Legendary Mk X) is the usual tier.
  hpLateGrowth: 1.1275,
  rewardBase: 3.75,
  // Pay growth per sector. With Cargo's `effect` it decides how big coin numbers get: these keep
  // a balance around 1e18 at sector 250.
  rewardGrowth: 1.086,
  respawnSeconds: 0.3,
  // How long a new asteroid takes to drift into place.
  arriveSeconds: 1.2,
  // The fleet (and taps) open fire this long after an asteroid appears, when it is about three
  // quarters of the way in, so even a very strong fleet lets each asteroid arrive before it breaks.
  openFireSeconds: 0.6,

  bossHpMult: 5,
  bossRewardMult: 5,
  bossSeconds: 30,
  // A giant that runs out the timer takes this long to drift away before the next asteroid.
  bossEscapeSeconds: 0.7,
  // A giant broken with this many seconds left, or one that got away needing no more than
  // this many seconds of fire, counts as a close call and gets its own jingle.
  closeCallSeconds: 2,

  // Each asteroid type covers this many sectors before the next one appears.
  sectorsPerType: 10,

  offlineMaxHours: 12,
  offlineMinSeconds: 60,
  maxTapsPerSecond: 8,
  // taps quicker than that wait in line, up to this many, and fire evenly spaced
  tapQueue: 3,
};

export const UPGRADES: UpgradeDef[] = [
  { id: 'power', name: 'Laser Power', baseCost: 10, costGrowth: 1.146, effect: 1.15, maxLevel: 2000,
    // The last 250 levels are small steps, about 40 full-size levels between them, so the top level
    // is strong at sector 2000 without breaking ordinary asteroids in one shot. Each costs as much
    // for the damage it adds as the levels before it.
    late: { from: 1750, effect: 1.0225, growth: 1.022 } },
  // Fire Rate stops at level 25, so each level costs far more and it keeps pace with the others
  { id: 'rate', name: 'Fire Rate', baseCost: 100, costGrowth: 1.48, effect: 1.1 },
  // Cargo starts almost as cheap to climb as Laser Power, then catches up with its 1.265x curve by level 122
  { id: 'cargo', name: 'Cargo Value', baseCost: 12, costGrowth: 1.265, effect: 1.072, early: { growth: 1.16, until: 40, climb: 1.32 }, maxLevel: 3000 },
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
  const l = def.late;
  const usual = def.baseCost * Math.pow(def.costGrowth, Math.min(level, l?.from ?? level)) * Math.pow(l?.growth ?? 1, Math.max(0, level - (l?.from ?? level)));
  const e = def.early;
  if (!e) return Math.ceil(usual);
  const start = def.baseCost * Math.pow(e.growth, Math.min(level, e.until)) * Math.pow(e.climb, Math.max(0, level - e.until));
  return Math.ceil(Math.min(usual, start));
}

// Total cost and count for buying up to `want` levels starting at `level` with `credits`.
export function bulkCost(def: UpgradeDef, level: number, want: number, credits: number, cap = Infinity) {
  let total = 0;
  let count = 0;
  while (count < want && level + count < cap) {
    const c = upgradeCost(def, level + count);
    if (!Number.isFinite(total + c)) break;
    if (want === Infinity && total + c > credits) break;
    total += c;
    count++;
  }
  return { total, count };
}

// The sector where the top weapon becomes the usual tier (200).
export function weaponCapSector(): number {
  return MARKS * 4 * CRATES.sectorsPerTier;
}

export function asteroidHp(sector: number, boss: boolean): number {
  const knee = weaponCapSector();
  const hp = BALANCE.hpBase * Math.pow(BALANCE.hpGrowth, Math.min(sector, knee) - 1)
    * Math.pow(BALANCE.hpLateGrowth, Math.max(0, sector - knee));
  return Math.ceil(boss ? hp * BALANCE.bossHpMult : hp);
}

// Saves carry the coin scale they were played on (`ev`). One on scale 1 is brought to today's,
// ECON, as it loads (game.ts). These are scale 1's growth figures; the account server has the
// same ones for the Coins board.
export const ECON = 2;
const SCALE_1 = { reward: 1.18, cargo: 1.15, hp: 1.29, hpLate: 1.131 };
// What one coin on scale 1 is worth today: the same number of asteroids' pay at that sector and
// Cargo level buys the same things.
export function coinScale(sector: number, cargo: number): number {
  const now = UPGRADES.find((u) => u.id === 'cargo')!.effect;
  return Math.pow(BALANCE.rewardGrowth / SCALE_1.reward, sector - 1) * Math.pow(now / SCALE_1.cargo, cargo);
}
// The Laser Power levels that make up for how much tougher that sector's asteroids are than on scale 1.
export function powerTopUp(sector: number): number {
  const knee = weaponCapSector();
  const tougher = (Math.min(sector, knee) - 1) * Math.log(BALANCE.hpGrowth / SCALE_1.hp)
    + Math.max(0, sector - knee) * Math.log(BALANCE.hpLateGrowth / SCALE_1.hpLate);
  return Math.max(0, Math.ceil(tougher / Math.log(UPGRADES.find((u) => u.id === 'power')!.effect)));
}

export function asteroidReward(sector: number, boss: boolean): number {
  const r = BALANCE.rewardBase * Math.pow(BALANCE.rewardGrowth, sector - 1);
  return boss ? r * BALANCE.bossRewardMult : r;
}

// What an upgrade multiplies by at a level.
export function upgradeEffect(def: UpgradeDef, level: number): number {
  const from = def.late?.from ?? level;
  return Math.pow(def.effect, Math.min(level, from)) * Math.pow(def.late?.effect ?? 1, Math.max(0, level - from));
}

// The highest level an upgrade can reach: its maxLevel, or else the last level whose price still
// fits in a number.
export function priceLevelCap(def: UpgradeDef): number {
  const fits = Math.floor(Math.log(Number.MAX_VALUE / def.baseCost) / Math.log(def.costGrowth));
  return Math.min(def.maxLevel ?? Infinity, fits);
}

// Fire Rate stops being buyable once it reaches the cap.
export function rateLevelCap(): number {
  const def = UPGRADES.find((u) => u.id === 'rate')!;
  return Math.ceil(Math.log(BALANCE.maxRate / BALANCE.shipBaseRate) / Math.log(def.effect));
}

// The highest level of any upgrade.
export function upgradeCap(id: UpgradeId): number {
  return id === 'rate' ? rateLevelCap() : priceLevelCap(UPGRADES.find((u) => u.id === id)!);
}

// ---------------------------------------------------------------- asteroid tiers

// One rarity colour scheme for the whole game: asteroid tiers, fire methods and anything
// else ranked Common < Rare < Epic < Legendary uses these.
export const RARITY = {
  common: { name: 'Common', color: '#e4e7ef', deep: '#9aa1b5' },
  rare: { name: 'Rare', color: '#4aa8ff', deep: '#1f6fc9' },
  epic: { name: 'Epic', color: '#b36bff', deep: '#7432c9' },
  legendary: { name: 'Legendary', color: '#ffc93c', deep: '#d98a12' },
};
export type Rarity = keyof typeof RARITY;

export interface TierDef {
  id: Rarity;
  name: string;
  chance: number; // percent, rolled for ordinary asteroids only
  // First sector this tier can appear in; before it, its share goes to Common.
  fromSector: number;
  hpMult: number;
  rewardMult: number;
  crystals: number;
}

export const TIERS: TierDef[] = [
  { id: 'common', name: 'Common', fromSector: 1, chance: 88.5, hpMult: 1, rewardMult: 1, crystals: 0 },
  { id: 'rare', name: 'Rare', fromSector: 3, chance: 8, hpMult: 1.5, rewardMult: 3, crystals: 0 },
  { id: 'epic', name: 'Epic', fromSector: 10, chance: 2.5, hpMult: 2, rewardMult: 10, crystals: 0 },
  { id: 'legendary', name: 'Legendary', fromSector: 25, chance: 1, hpMult: 3, rewardMult: 50, crystals: 5 },
];

// A tier's chance in a given sector (0 before it unlocks; Common takes up the rest).
export function tierChance(i: number, sector: number): number {
  if (i === 0) return 100 - TIERS.slice(1).reduce((sum, _t, k) => sum + tierChance(k + 1, sector), 0);
  return sector >= TIERS[i].fromSector ? TIERS[i].chance : 0;
}

// `lode` scales the chance of every tier past Common (Motherlode).
export function rollTier(sector: number, roll = Math.random() * 100, lode = 1): number {
  let acc = 0;
  for (let i = TIERS.length - 1; i > 0; i--) {
    acc += tierChance(i, sector) * lode;
    if (roll < acc) return i;
  }
  return 0;
}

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
  // A new spot is placed at least this far (radians) from the last one.
  minShift: 0.2,
  // On a giant the spot moves to a new place each time it loses this share of its health, or
  // after moveSeconds without losing it, whichever comes first.
  moveEvery: 1 / 3,
  moveSeconds: 8,
};

// ---------------------------------------------------------------- weapons

// Fifteen weapons in four rarities. The damage ladder has 40 ranks, ten per rarity (Mk I to
// Mk X); every weapon of a rarity has the same base damage at the same mark, so picking one is
// about its perks and drawbacks. A weapon is stored as a code: type * 64 + rank (0 to 39).
export interface WeaponEffects {
  dmg?: number; // base damage
  rate?: number; // fire rate
  boss?: number; // damage to bosses
  normal?: number; // damage to everything but bosses
  rare?: number; // damage to Rare and better asteroids and giants
  common?: number; // damage to Common asteroids
  weak?: number; // share of the weak-spot bonus kept (2 = double, 0 = none)
  crit?: [number, number]; // chance, damage on a crit
  split?: boolean; // a crit is drawn as three coloured bolts
  tap?: number; // damage of the player's own taps (and the held Eon Laser boost), ship only
  finisher?: boolean; // FINISHER: more damage once an asteroid is low
  surge?: boolean; // SURGE: damage builds up against a giant
  spark?: boolean; // SPARK: a chance of extra seconds against a giant
  // fleet perks: each equipped weapon's adds up across the ship and drones
  credits?: number; // credits per break
  parts?: number; // part drop chance
  partUp?: number; // chance a dropped part comes one rarity better
  bossTime?: number; // extra seconds on the boss timer
  offline?: number; // offline earnings
  overkill?: boolean; // damage past a break carries into the next asteroid (see NOVA)
  lode?: number; // added share on the chance of Rare and better asteroids
  comets?: number; // added crystal comet pace (1 = twice as often)
  lock?: boolean; // LOCK: a giant's weak spot holds still longer
}

// Named perk mechanics. Finisher: `mult` damage once an asteroid is under `below` of its health.
// Surge: each shot on a giant adds `perShot`, up to `max`. Spark: each shot on a giant has `chance`
// of adding `seconds`, at most `perGiant` times a giant for each weapon with it. Lock: the weak
// spot's move timer and health share are multiplied by 1 + `per` for each weapon with it.
// Nova Cannon: damage left after a break lands on the next asteroid, up to `carryMax` of its
// health; past that it pays `perAsteroid` more coins for each further asteroid's worth of damage,
// up to `cap` for each Nova Cannon in the fleet.
export const NOVA = { carryMax: 0.95, perAsteroid: 0.1, cap: 0.5 };
export const FINISHER = { below: 0.25, mult: 2 };
export const SURGE = { perShot: 0.01, max: 0.5 };
export const SPARK = { chance: 0.0025, seconds: 3, perGiant: 3 };
export const LOCK = { per: 1 };

// One perk or drawback line; `info` is the longer explanation shown when it's tapped.
export interface Trait { text: string; info?: string }
const pct = (n: number) => `${Math.round(n * 100)}%`;
const t = (text: string, info?: string): Trait => ({ text, info });
const TAPS = 'Taps are the shots you fire yourself by tapping the play area, and holding the Eon Laser counts too. Only works with this weapon on your ship, since drones don\'t take taps.';
const tap = (n: number) => t(`+${pct(n - 1)} damage on taps`, TAPS);
const coins = (n: number) => t(`+${pct(n - 1)} coins per break`, `Every asteroid you break pays ${pct(n - 1)} more. Coin perks on your ship and drones add up.`);
const time = (n: number) => t(`${n} extra seconds against giants`, `A giant has to be broken within ${BALANCE.bossSeconds} seconds. This adds ${n} seconds to that, and extra seconds from every weapon in your fleet add up.`);
const RARER = 'Rare, Epic and Legendary asteroids, and giants.';
const magnet = () => t('Comet Magnet: crystal comets come twice as often', 'Crystal comets cross the sky twice as often. Each Comet Magnet in your fleet adds the same again, so two make them three times as often. Comets only fly in regions that have them.');
const crit = (c: [number, number]) => t(`${pct(c[0])} chance of a ${c[1] === 3 ? 'triple' : 'double'}-damage hit`, `About one shot in ${Math.round(1 / c[0])} does ${c[1] === 3 ? 'triple' : 'double'} damage.`);

// `power` scales a weapon's damage against others of its rarity and mark; every weapon is at 1
// so a drawback is a real cost. A weapon's place in WEAPON_TYPES is its saved id, so new weapons
// go at the end; lists use WEAPON_ORDER. Rarer weapons carry more perks and milder drawbacks,
// and Legendaries have none.
export interface WeaponType { name: string; power: number; rarity: Rarity; role: string; perks: Trait[]; drawbacks: Trait[]; fx: WeaponEffects }

export const WEAPON_TYPES: WeaponType[] = [
  { name: 'Pulse Laser', power: 1, rarity: 'common', role: 'Steady starter', perks: [t('+15% fire rate')], drawbacks: [t('−10% damage')], fx: { rate: 1.15, dmg: 0.9 } },
  { name: 'Ion Beam', power: 1, rarity: 'common', role: 'Giant hunter', perks: [t('+30% damage to giants')], drawbacks: [t('−15% damage to other asteroids')], fx: { boss: 1.3, normal: 0.85 } },
  { name: 'Heavy Blaster', power: 1, rarity: 'common', role: 'Heavy hitter', perks: [t('+15% damage'), tap(1.5)], drawbacks: [t('−10% fire rate')], fx: { dmg: 1.15, tap: 1.5, rate: 0.9 } },
  { name: 'Mining Drill', power: 1, rarity: 'common', role: 'Coin farming', perks: [coins(1.2)], drawbacks: [t('−15% damage')], fx: { credits: 1.2, dmg: 0.85 } },
  { name: 'Plasma Cutter', power: 1, rarity: 'common', role: 'For steering onto the weak spot', perks: [t('Double weak-spot bonus', 'Lining up on the glowing weak spot normally adds 25% damage. With this weapon it adds 50%.')], drawbacks: [t('−10% fire rate')], fx: { weak: 2, rate: 0.9 } },
  { name: 'Railgun', power: 1, rarity: 'rare', role: 'Big hits and taps', perks: [t('+50% damage a shot'), t('+20% damage to giants')], drawbacks: [t('−30% fire rate')], fx: { dmg: 1.5, rate: 0.7, boss: 1.2 } },
  { name: 'Arc Thrower', power: 1, rarity: 'rare', role: 'Rare asteroid hunter', perks: [t('+25% damage to giants and Rare and better asteroids', RARER), t('+10% fire rate'), t('Time Spark: a chance of 3 extra seconds against giants', `Each shot at a giant has a 1 in ${Math.round(1 / SPARK.chance)} chance to add ${SPARK.seconds} seconds to its timer, up to ${SPARK.perGiant} times a giant for each Arc Thrower in your fleet.`)], drawbacks: [t('−10% damage to Common asteroids', 'Common asteroids are the everyday grey ones. Giants never count as Common.')], fx: { rare: 1.25, common: 0.9, rate: 1.1, spark: true } },
  { name: 'Salvage Ray', power: 1, rarity: 'rare', role: 'Parts farming', perks: [t('Double part drops', 'Broken asteroids drop twice as many parts. Part perks on your ship and drones add up.'), coins(1.15), t('Refined Salvage: 20% chance a part comes one rarity better', 'Each part a broken asteroid drops has a 20% chance to be one rarity better, once you have unlocked that rarity. More Salvage Rays in your fleet add up.')], drawbacks: [t('−15% damage')], fx: { parts: 2, partUp: 0.2, credits: 1.15, dmg: 0.85 } },
  { name: 'Cryo Lance', power: 1, rarity: 'rare', role: 'Slows the giant timer', perks: [time(5), t('+15% damage to giants')], drawbacks: [t('−10% damage to other asteroids')], fx: { bossTime: 5, boss: 1.15, normal: 0.9 } },
  { name: 'Graviton Lance', power: 1, rarity: 'epic', role: 'Idle play', perks: [t('+30% offline earnings', 'Your fleet earns 30% more while the game is closed. Offline perks on your ship and drones add up.'), coins(1.15), magnet()], drawbacks: [t('−5% damage')], fx: { offline: 1.3, credits: 1.15, comets: 1, dmg: 0.95 } },
  { name: 'Nova Cannon', power: 1, rarity: 'epic', role: 'Fast clearing', perks: [t('Soulrock: leftover damage carries into the next asteroid', `Damage left over after a break lands on the next asteroid, up to ${pct(NOVA.carryMax)} of its health. Past that, each further asteroid's worth pays ${pct(NOVA.perAsteroid)} more coins, up to +${pct(NOVA.cap)} for each Nova Cannon in your fleet.`), t('+15% damage'), tap(1.4)], drawbacks: [t('−5% fire rate')], fx: { overkill: true, dmg: 1.15, tap: 1.4, rate: 0.95 } },
  { name: 'Prism Splitter', power: 1, rarity: 'epic', role: 'Burst damage', perks: [t('10% chance of a triple-damage hit', 'About one shot in 10 splits into three coloured bolts and does triple damage.'), t('+15% fire rate')], drawbacks: [t('−5% damage')], fx: { crit: [0.1, 3], split: true, rate: 1.15, dmg: 0.95 } },
  { name: 'Quasar Driver', power: 1, rarity: 'legendary', role: 'Endgame giants', perks: [t('+50% damage to giants'), time(10), t('+15% fire rate'), tap(1.5), t('Gravity Lock: a giant\'s weak spot holds still longer', `On a giant, the weak spot moves after ${WEAK_SPOT.moveSeconds} seconds, or when the giant loses a third of its health. Gravity Lock doubles both: ${WEAK_SPOT.moveSeconds * (1 + LOCK.per)} seconds, or two thirds of its health. Each Quasar Driver in your fleet adds the same again.`), t('Singularity Surge: damage builds up against giants', `Every shot this weapon lands on a giant adds ${pct(SURGE.perShot)} to its damage, up to +${pct(SURGE.max)}. It starts over with each giant.`)], drawbacks: [], fx: { boss: 1.5, bossTime: 10, rate: 1.15, tap: 1.5, lock: true, surge: true } },
  { name: 'Starbreaker', power: 1, rarity: 'legendary', role: 'Endgame farming', perks: [t('+25% damage'), coins(1.2), t('+25% damage to giants and Rare and better asteroids', RARER), t('Motherlode: Rare and better asteroids turn up 25% more often', 'Rare, Epic and Legendary asteroids appear 25% more often than usual (Rare ones 10 times in 100 instead of 8). Each Starbreaker in your fleet adds the same again.'), magnet(), t(`Finisher: double damage below a quarter of health`, `Once an asteroid or giant is down to a quarter of its health, this weapon's hits do double damage.`)], drawbacks: [], fx: { dmg: 1.25, credits: 1.2, rare: 1.25, lode: 0.25, comets: 1, finisher: true } },
  // listed last so saved weapon ids stay put; WEAPON_ORDER puts it first among the Rares
  { name: 'Strobe Repeater', power: 1, rarity: 'rare', role: 'Fast firing', perks: [t('+30% fire rate'), crit([0.1, 2])], drawbacks: [t('−20% damage')], fx: { rate: 1.3, crit: [0.1, 2], dmg: 0.8 } },
];
// perks and drawbacks that open with a number are listed before the ones that open with words
for (const w of WEAPON_TYPES) {
  w.perks = numbersFirst(w.perks, (x) => x.text);
  w.drawbacks = numbersFirst(w.drawbacks, (x) => x.text);
}
export const MARKS = 10;
export const MAX_WEAPON_TIER = 39;
const RARITY_ORDER: Rarity[] = ['common', 'rare', 'epic', 'legendary'];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

export const wCode = (type: number, tier: number) => type * 64 + tier;
export const wTier = (code: number) => code % 64;
export const wType = (code: number) => Math.floor(code / 64);
export const wDef = (code: number) => WEAPON_TYPES[wType(code)] ?? WEAPON_TYPES[0];
export const markOf = (code: number) => (wTier(code) % MARKS) + 1;
export const markName = (code: number) => `Mk ${ROMAN[markOf(code) - 1]}`;

// The rarity a rank belongs to, and the first rank of a rarity.
export function tierRarity(tier: number): Rarity {
  return RARITY_ORDER[Math.min(3, Math.floor(tier / MARKS))];
}
export function rarityStart(r: Rarity): number {
  return RARITY_ORDER.indexOf(r) * MARKS;
}
export function weaponRarity(code: number): Rarity {
  return tierRarity(wTier(code));
}
// How much faster the Finisher breaks an asteroid, on average (1 without it).
export function finisherGain(fx: WeaponEffects): number {
  return fx.finisher ? 1 / (1 - FINISHER.below + FINISHER.below / FINISHER.mult) : 1;
}
// Every weapon in list order: by rarity, then weakest to strongest. A weapon's place in its rarity
// also sets its build price (WEAPON_PART_COST), so the cheapest comes first.
const LIST_ORDER = [
  'Pulse Laser', 'Mining Drill', 'Ion Beam', 'Plasma Cutter', 'Heavy Blaster',
  'Strobe Repeater', 'Cryo Lance', 'Railgun', 'Arc Thrower', 'Salvage Ray',
  'Graviton Lance', 'Nova Cannon', 'Prism Splitter',
  'Quasar Driver', 'Starbreaker',
];
export const WEAPON_ORDER: number[] = LIST_ORDER.map((n) => WEAPON_TYPES.findIndex((w) => w.name === n));
export function typesOf(r: Rarity): number[] {
  return WEAPON_ORDER.filter((i) => WEAPON_TYPES[i].rarity === r);
}
// What building weapon `type` takes, in parts of its rarity.
export function weaponPartCost(type: number): number {
  const r = WEAPON_TYPES[type].rarity;
  const list = WEAPON_PART_COST[r];
  return list[Math.min(list.length - 1, Math.max(0, typesOf(r).indexOf(type)))];
}
export function weaponName(code: number): string {
  return `${wDef(code).name} ${markName(code)}`;
}
// Pulse Laser Mk I matches the ship's starting damage and Starbreaker Mk X hits for TOP_DAMAGE;
// each mark between is the same step up (about 1.62x). Each rarity's ten marks sit above the
// last one's, so a Rare Mk I beats any Common.
export const TOP_DAMAGE = 1e9;
const TOP_WEAPON = WEAPON_TYPES.find((w) => w.name === 'Starbreaker')!;
export const WEAPON_STEP = Math.pow(TOP_DAMAGE / (BALANCE.shipBaseDamage * TOP_WEAPON.power * (TOP_WEAPON.fx.dmg ?? 1)), 1 / MAX_WEAPON_TIER);
// rounded to 12 significant digits so the ladder lands on round numbers (Starbreaker Mk X is
// exactly TOP_DAMAGE with its +25%, not a hair under it)
export function weaponDamage(code: number): number {
  return Number((BALANCE.shipBaseDamage * Math.pow(WEAPON_STEP, wTier(code)) * (WEAPON_TYPES[wType(code)]?.power ?? 1)).toPrecision(12));
}

export const CRATES = {
  // Price: what rewardsPerCrate asteroids in your best sector pay you (with the price bonus, Game.priceMult),
  // or crateSeconds of your current earnings, whichever is more; then it creeps up with each
  // crate bought.
  rewardsPerCrate: 20,
  crateSeconds: 60,
  priceGrowth: 1.03,
  // Parts from other rewards are the rarity of rank (best sector / sectorsPerTier), but never
  // past the rarest one you can build yet.
  sectorsPerTier: 5,
  // Odds (percent) of each part in a supply crate. A rarity you can't find yet (PARTS.findFrom)
  // comes as the next one down, and parts luck can lift a part one rarity.
  odds: { common: 50, rare: 32, epic: 14, legendary: 4 } as Record<Rarity, number>,
};

// Drone slots are bought with credits: Drone 1, then Drone 2.
export const DRONE_SLOT_COSTS = [2.5e4, 2.5e8];

// ---------------------------------------------------------------- skins and pilots

export type FireMethod = 'single' | 'twin' | 'triple' | 'laser';

// `total` is the damage of one volley compared with a single bolt; each bolt carries total / bolts.
export const FIRE_METHODS: Record<FireMethod, { name: string; rarity: Rarity; bolts: number; total: number; perBolt: number; about: string }> = {
  single: { name: 'Single Shot', rarity: 'common', bolts: 1, total: 1, perBolt: 1, about: 'one bolt per shot' },
  twin: { name: 'Twin Shot', rarity: 'rare', bolts: 2, total: 1.5, perBolt: 1.5 / 2, about: 'two bolts per shot, 1.5x damage' },
  triple: { name: 'Triple Shot', rarity: 'epic', bolts: 3, total: 2, perBolt: 2 / 3, about: 'three bolts in a fan, 2x damage' },
  laser: { name: 'Eon Laser', rarity: 'legendary', bolts: 0, total: 3, perBolt: 3, about: 'an unbroken golden beam, 3x damage, hits 20 times a second' },
};
// A running fire rate boost makes the beam hit that much more often (25 a second at +25%), each
// hit the usual size (Game.laserTicks).
export const LASER_TICKS_PER_SECOND = 20;
// Eco mode: every bolt gun fires at this calm pace (about Fire Rate level 2) and each shot
// carries the damage the skipped shots would have done, so damage a second is unchanged.
// Eon Laser beams stay steady.
export const ECO = { shotsPerSecond: 1.2 };
// The Eon Laser is held, not tapped: while the player holds, the beam adds this many extra
// volleys of damage per second (like tapping that fast). Letting go of a hold longer than
// pauseSeconds pauses the beam for that long; a quick tap doesn't.
export const LASER_HOLD = { boostPerSecond: 5, pauseSeconds: 0.2 };

// `finish`: not sold; given for reaching the final sector.
// Skins kept in the game's files but left out of the Hangar and never given out (add or remove ids to switch them).
export const HIDDEN_SKINS = new Set(['horizon', 'farlight']);

export interface Price { credits?: number; crystals?: number; finish?: boolean }

export interface ShipSkinDef { id: string; name: string; rarity: Rarity; price: Price; damage: number; rate: number; method: FireMethod }
export interface DroneSkinDef { id: string; name: string; rarity: Rarity; price: Price; damage: number; rate: number; method: FireMethod }
// `luck` sets a pilot's parts luck by hand; otherwise it comes from the rarity (PILOT_PART_LUCK).
export interface PilotDef { id: string; name: string; rarity: Rarity; about: string; price: Price; credits: number; luck?: number }

export const SHIP_SKINS: ShipSkinDef[] = [
  // The free starter ship. Its id stays 'rustbucket' so older saves keep it.
  { id: 'rustbucket', name: 'Hauler', rarity: 'common', price: {}, damage: 0, rate: 0, method: 'single' },
  { id: 'patchwork', name: 'Patchwork', rarity: 'common', price: { credits: 1000000 }, damage: 5, rate: 0, method: 'single' },
  { id: 'prospector', name: 'Prospector', rarity: 'common', price: { credits: 5000000 }, damage: 10, rate: 5, method: 'single' },
  // Rare skins fire Twin Shot, Epic Triple Shot, Legendary the Eon Laser.
  { id: 'redline', name: 'Redline', rarity: 'rare', price: { crystals: 75 }, damage: 15, rate: 5, method: 'twin' },
  { id: 'ironclad', name: 'Ironclad', rarity: 'rare', price: { crystals: 200 }, damage: 20, rate: 10, method: 'twin' },
  { id: 'comet', name: 'Comet', rarity: 'rare', price: { crystals: 500 }, damage: 25, rate: 10, method: 'twin' },
  { id: 'aurora', name: 'Aurora', rarity: 'epic', price: { crystals: 750 }, damage: 30, rate: 15, method: 'triple' },
  { id: 'nebula', name: 'Nebula Runner', rarity: 'epic', price: { crystals: 1000 }, damage: 40, rate: 20, method: 'triple' },
  { id: 'tempest', name: 'Tempest', rarity: 'epic', price: { crystals: 1500 }, damage: 50, rate: 25, method: 'triple' },
  { id: 'solar', name: 'Solar Crown', rarity: 'legendary', price: { crystals: 3000 }, damage: 75, rate: 30, method: 'laser' },
  { id: 'void', name: 'Void Monarch', rarity: 'legendary', price: { crystals: 4000 }, damage: 100, rate: 40, method: 'laser' },
  { id: 'celestine', name: 'Celestine', rarity: 'legendary', price: { crystals: 5000 }, damage: 125, rate: 50, method: 'laser' },
  { id: 'horizon', name: 'Horizon', rarity: 'legendary', price: { finish: true }, damage: 125, rate: 50, method: 'laser' },
];

export const DRONE_SKINS: DroneSkinDef[] = [
  { id: 'scrap', name: 'Scrap Drone', rarity: 'common', price: {}, damage: 0, rate: 0, method: 'single' },
  { id: 'tincan', name: 'Tinkan', rarity: 'common', price: { credits: 1000000 }, damage: 5, rate: 0, method: 'single' },
  { id: 'buzzer', name: 'Rotor', rarity: 'common', price: { credits: 5000000 }, damage: 5, rate: 5, method: 'single' },
  { id: 'scout', name: 'Scout', rarity: 'rare', price: { crystals: 75 }, damage: 15, rate: 5, method: 'twin' },
  { id: 'hornet', name: 'Hornet', rarity: 'rare', price: { crystals: 200 }, damage: 25, rate: 10, method: 'twin' },
  { id: 'firefly', name: 'Firefly', rarity: 'rare', price: { crystals: 500 }, damage: 35, rate: 10, method: 'twin' },
  { id: 'starling', name: 'Starling', rarity: 'epic', price: { crystals: 750 }, damage: 50, rate: 15, method: 'triple' },
  { id: 'wraith', name: 'Wraith', rarity: 'epic', price: { crystals: 1000 }, damage: 100, rate: 20, method: 'triple' },
  { id: 'valkyrie', name: 'Valkyrie', rarity: 'epic', price: { crystals: 1500 }, damage: 125, rate: 25, method: 'triple' },
  { id: 'seraph', name: 'Seraph', rarity: 'legendary', price: { crystals: 3000 }, damage: 150, rate: 25, method: 'laser' },
  { id: 'sentinel', name: 'Eon Sentinel', rarity: 'legendary', price: { crystals: 4000 }, damage: 200, rate: 40, method: 'laser' },
  { id: 'warden', name: 'Halo Warden', rarity: 'legendary', price: { crystals: 5000 }, damage: 200, rate: 50, method: 'laser' },
  { id: 'farlight', name: 'Farlight', rarity: 'legendary', price: { finish: true }, damage: 250, rate: 50, method: 'laser' },
];

// Parts luck by pilot rarity, in percent: Common asteroids drop parts that much more often, rarer
// asteroids have that chance to drop a second part, and each part from a supply crate has that
// chance to come one rarity better.
export const PILOT_PART_LUCK: Record<Rarity, number> = { common: 3, rare: 8, epic: 15, legendary: 25 };
export const pilotLuck = (p: { rarity: Rarity; luck?: number }) => p.luck ?? PILOT_PART_LUCK[p.rarity];

// Villagers live in the colony from the start, so there is always someone in the Cantina asking
// for crops; owned pilots (except the one flying the ship) join them.
export const VILLAGERS = [
  { id: 'ela', name: 'Ela', about: 'the colony gardener' },
  { id: 'wallace', name: 'Wallace', about: 'the colony mechanic' },
  { id: 'nim', name: 'Nim', about: 'a travelling trader' },
];

export const PILOTS: PilotDef[] = [
  { id: 'zib', name: 'Zib', rarity: 'common', about: 'a cheerful green alien', price: {}, credits: 0, luck: 0 },
  { id: 'pip', name: 'Pip-9', rarity: 'common', about: 'a small repair robot', price: { credits: 1000000 }, credits: 5 },
  { id: 'grizz', name: 'Barry', rarity: 'common', about: 'a space bear in goggles', price: { credits: 5000000 }, credits: 10 },
  { id: 'quill', name: 'Quill', rarity: 'rare', about: 'a squid-like navigator', price: { crystals: 100 }, credits: 15 },
  { id: 'mason', name: 'Mason', rarity: 'rare', about: 'a grizzled human captain', price: { crystals: 300 }, credits: 25 },
  { id: 'fenn', name: 'Fenn', rarity: 'rare', about: 'a fox salvager with a welding visor', price: { crystals: 500 }, credits: 30 },
  { id: 'lumi', name: 'Lumi', rarity: 'epic', about: 'a glowing star spirit', price: { crystals: 1000 }, credits: 40 },
  { id: 'vex', name: 'Vex', rarity: 'epic', about: 'a hotshot ace pilot', price: { crystals: 2500 }, credits: 60 },
  { id: 'navigator', name: 'The Navigator', rarity: 'epic', about: 'an ancient, hooded being', price: { crystals: 5000 }, credits: 100 },
];

// ---------------------------------------------------------------- weak spots

// ---------------------------------------------------------------- colony

export const COLONY = {
  unlockSector: 10,
  // Ondra the quartermaster hands out a ration of Eon Crystals on a real-time timer.
  rationCrystals: 5,
  rationHours: 12,
};

// ---------------------------------------------------------------- homestead (greenhouse, depot, cantina)

// Crop prices are counted in "asteroid pays": what one ordinary asteroid in your best sector
// pays you, so crops stay worth growing at every point in the game.
export interface CropDef {
  id: string;
  name: string;
  plural: string;
  // Real minutes from planting to harvest.
  growMinutes: number;
  seedPays: number;
  sellPays: number;
  fromSector: number;
  about: string;
}

export const CROPS: CropDef[] = [
  { id: 'starbloom', name: 'Starbloom', plural: 'Starblooms', growMinutes: 10, seedPays: 4, sellPays: 3, fromSector: 10, about: 'A quick little star-shaped flower. Goes into Ember Stew and Moonmelon Pie.' },
  { id: 'emberfern', name: 'Ember Fern', plural: 'Ember Ferns', growMinutes: 30, seedPays: 10, sellPays: 6, fromSector: 10, about: 'Warm to the touch. Cooks into Ember Stew and Glowcap Soup.' },
  { id: 'moonmelon', name: 'Moonmelon', plural: 'Moonmelons', growMinutes: 60, seedPays: 20, sellPays: 12, fromSector: 20, about: 'A pale melon that glows faintly at night. Bakes into Moonmelon Pie.' },
  { id: 'glowcap', name: 'Glowcap', plural: 'Glowcaps', growMinutes: 180, seedPays: 40, sellPays: 30, fromSector: 35, about: 'A shining mushroom. Simmers into Glowcap Soup.' },
  { id: 'voidorchid', name: 'Void Orchid', plural: 'Void Orchids', growMinutes: 360, seedPays: 80, sellPays: 70, fromSector: 50, about: 'Rare and dark. Parts traders ask for it.' },
];

export const HOMESTEAD = {
  plots: 3,
  // Each plant is thirsty when planted and again halfway; each watering takes 10% off its
  // total growing time and adds one to the harvest (2 crops unwatered, up to 4).
  baseYield: 2,
  waterSpeedup: 0.1,
  // Trading post prices and special offers change this often.
  marketHours: 4,
  // Day-to-day price swing at the trading post (x0.7 to x1.4).
  priceSwing: [0.7, 1.4] as [number, number],
  // A resident asks again this long after a request is filled.
  requestCooldownMinutes: 30,
  // A filled request is thanked with this many crafting parts of your progress rarity (Game.partRarity).
  requestGiftParts: 2,
  friendshipMax: 5,
  // A one-time gift of Eon Crystals when a resident reaches full friendship.
  friendGiftCrystals: 5,
  // Meals can stack up to this long.
  boostMaxMinutes: 120,
};

export const WEAPON_TRADES: Record<string, number> = { emberfern: 15, moonmelon: 8, glowcap: 5, voidorchid: 3 };

export type BoostKind = 'rate' | 'damage' | 'credits';
export const BOOSTS: Record<BoostKind, { name: string; bonus: number; label: string }> = {
  rate: { name: 'Fire Rate', bonus: 0.25, label: '+25% fire rate' },
  damage: { name: 'Damage', bonus: 0.5, label: '+50% damage' },
  credits: { name: 'Coins', bonus: 1, label: '+100% coins' },
};

// Multipliers bought in the Shop with Eon Crystals: each purchase adds `minutes` to that kind's
// timer, for `crystals`, up to `maxHours` banked. `mult` is the whole multiplier (2 = double).
// A meal boost of the same kind doesn't stack with it: whichever is stronger counts, so fire
// rate never goes past 1.5x. Time bought while an equal or stronger boost of the same kind runs
// (the daily reward's 2x coins) starts when that one ends, so none of it is wasted.
export const MULTIPLIERS: Record<BoostKind, { name: string; mult: number; crystals: number; minutes: number; about: string }> = {
  credits: { name: '2x Coins', mult: 2, crystals: 30, minutes: 30, about: 'Every asteroid pays double.' },
  damage: { name: '2x Damage', mult: 2, crystals: 40, minutes: 30, about: 'Every shot hits twice as hard.' },
  rate: { name: '1.5x Fire Rate', mult: 1.5, crystals: 50, minutes: 30, about: 'The whole fleet fires half again as fast.' },
};
export const MULTIPLIER_MAX_HOURS = 6;

export interface MealDef { id: string; name: string; needs: Record<string, number>; boost: BoostKind; minutes: number; about: string }
export const MEALS: MealDef[] = [
  { id: 'emberstew', name: 'Ember Stew', needs: { emberfern: 3, starbloom: 2 }, boost: 'rate', minutes: 30, about: 'Spicy. The crews fire faster.' },
  { id: 'melonpie', name: 'Moonmelon Pie', needs: { moonmelon: 3, starbloom: 1 }, boost: 'damage', minutes: 30, about: 'Hearty. Every shot hits harder.' },
  { id: 'glowsoup', name: 'Glowcap Soup', needs: { glowcap: 2, emberfern: 2 }, boost: 'credits', minutes: 30, about: 'Lucky. Asteroids pay double.' },
];

// ---------------------------------------------------------------- parts and crafting

// Items are crafted from parts of their rarity: Common, Rare, Epic or Legendary Parts.
// A craft takes this many parts. (Nothing costs more than 5,000 Eon Crystals.)
// Upgrading a weapon one mark costs what this many asteroids in your best sector pay you (with
// every credit bonus), times markGrowth for each mark it already has. It can be paid in parts of
// the weapon's rarity instead, at the same worth (PART_WORTH).
export const WEAPON_UPGRADE = {
  asteroids: { common: 25, rare: 80, epic: 250, legendary: 700 } as Record<Rarity, number>,
  markGrowth: 1.35,
};
// Building any weapon of a rarity needs at least this share of the rarity below built (3 of 5
// Common, 3 of 5 Rare, 2 of 3 Epic).
export const UNLOCK_SHARE = 0.5;

// Parts to build each weapon of a rarity, in list order (WEAPON_ORDER): the weakest is cheapest.
// The same price on the ship and on each drone.
export const WEAPON_PART_COST: Record<Rarity, number[]> = {
  common: [10, 25, 50, 75, 100],
  rare: [50, 75, 100, 250, 500],
  epic: [100, 250, 500],
  legendary: [1000, 1000],
};
export const SHIP_PART_COST: Record<Rarity, number> = { common: 50, rare: 250, epic: 500, legendary: 1000 };
// drone skins take half a ship skin's parts
export const DRONE_PART_COST: Record<Rarity, number> = { common: 25, rare: 125, epic: 250, legendary: 500 };


export const PARTS = {
  // A supply crate holds this many parts (inclusive), each rolled on CRATES.odds.
  perCrate: [2, 3] as [number, number],
  // The Supply Depot's scout finds one part this often.
  scoutHours: 8,
  // Odds (percent) of each rarity from the scout, and how far each day of a claiming streak
  // moves them towards the rarer ones, up to streakMaxDays.
  scoutOdds: { common: 60, rare: 28, epic: 10, legendary: 2 } as Record<Rarity, number>,
  streakShift: { common: -4, rare: 2, epic: 1.5, legendary: 0.5 } as Record<Rarity, number>,
  streakMaxDays: 7,
  // The trading post's parts offer: this many parts for some crops.
  tradeCount: 3,
  // The furthest sector you must have reached before a rarity can turn up by chance (crates, the
  // scout, parts luck). Asteroid drops, bought, traded and daily-reward parts aren't limited.
  findFrom: { common: 1, rare: 10, epic: 25, legendary: 50 } as Record<Rarity, number>,
  // A Common asteroid drops a Common Part 1 in this many times. Rare, Epic and Legendary asteroids
  // always drop a part of their own rarity.
  commonDropOneIn: 20,
};

// What one part is worth in coins, counted in asteroids of your best sector: a supply crate's
// price over the parts it holds on average. A weapon upgrade paid in parts of the weapon's rarity
// costs its coin price at this rate (WEAPON_UPGRADE.asteroids / PART_WORTH parts, before marks).
export const PART_WORTH = CRATES.rewardsPerCrate / ((PARTS.perCrate[0] + PARTS.perCrate[1]) / 2);
// A parts cost rounded to the nearest tidy number: steps of 5 under 50, 10 under 75, 25 under 500,
// then 50 (so 88 becomes 100 and 966 becomes 950). Never under 5.
export function roundParts(n: number): number {
  const step = n < 50 ? 5 : n < 75 ? 10 : n < 500 ? 25 : 50;
  return Math.max(5, Math.round(n / step) * step);
}

// ---------------------------------------------------------------- premium shop (real money)

export interface ShopItem { id: string; name: string; price: string; about: string }
// The 10,000 crystal pack's one-time bonus: its first purchase pays `crystals` more. A ribbon
// shows it from the first Shop visit after reaching `fromSector`; bought before then, the first
// purchase pays `gift` more instead, as a thank-you gift.
export const PACK_BONUS = { id: 'crystals_10000', crystals: 5000, gift: 2500, fromSector: 100 };
export const SHOP_CRYSTALS: (ShopItem & { crystals: number })[] = [
  { id: 'crystals_100', name: '100 Eon Crystals', price: '$0.99', crystals: 100, about: 'A handful of crystals.' },
  { id: 'crystals_500', name: '500 Eon Crystals', price: '$4.99', crystals: 500, about: 'A pouch of crystals.' },
  { id: 'crystals_1000', name: '1,000 Eon Crystals', price: '$7.49', crystals: 1000, about: 'A crate of crystals.' },
  { id: 'crystals_5000', name: '5,000 Eon Crystals', price: '$29.99', crystals: 5000, about: 'A vault of crystals.' },
  { id: 'crystals_10000', name: '10,000 Eon Crystals', price: '$49.99', crystals: 10000, about: 'A whole asteroid of crystals. Best value.' },
];
// Starter Pack: a one-time bundle at the top of the Shop, on offer for `days` days from the
// first time the game is opened, with a countdown, until it's bought. Weapons are given at
// Mk I; one already owned turns into the parts it takes to build.
export const SHOP_STARTER: ShopItem & { crystals: number; credits: number; days: number; parts: { part: Rarity; n: number }; weapons: string[] } = {
  id: 'starter_pack', name: 'Starter Pack', price: '$3.99', crystals: 500, credits: 2500000, days: 3, parts: { part: 'epic' as Rarity, n: 25 },
  weapons: ['Cryo Lance', 'Heavy Blaster', 'Ion Beam'],
  about: '500 Eon Crystals, 2.5M coins, 25 Epic Parts, and three weapons: the Rare Cryo Lance, Heavy Blaster and Ion Beam. Once only.',
};
export const SHOP_PARTS: (ShopItem & { part: Rarity; n: number })[] = [
  { id: 'parts_rare_250', name: '250 Rare Parts', price: '$1.99', part: 'rare', n: 250, about: 'For crafting Rare ships, drones and weapons.' },
  { id: 'parts_epic_100', name: '100 Epic Parts', price: '$4.99', part: 'epic', n: 100, about: 'For crafting Epic ships, drones and weapons.' },
  { id: 'parts_legendary_50', name: '50 Legendary Parts', price: '$9.99', part: 'legendary', n: 50, about: 'For crafting Legendary ships, drones and weapons.' },
];
// No Ads: a one-time purchase that removes the game's ads for good.
export const SHOP_NO_ADS: ShopItem = { id: 'no_ads', name: 'No Ads', price: '$1.99', about: 'Removes ads from the game for good.' };
// Offline storage: how long the fleet keeps earning while the app is closed. Permanent.
export const SHOP_STORAGE: (ShopItem & { hours: number })[] = [
  { id: 'storage_1d', name: '1 Day of Offline Storage', price: '$0.99', hours: 24, about: 'Your fleet keeps earning for a day while you’re away.' },
  { id: 'storage_3d', name: '3 Days of Offline Storage', price: '$2.49', hours: 72, about: 'Three days of earnings while you’re away.' },
  { id: 'storage_7d', name: '7 Days of Offline Storage', price: '$4.99', hours: 168, about: 'A whole week of earnings while you’re away.' },
];

// Cents taken off a reduced storage price so it ends in 9 like the full prices ($1.50 becomes $1.49).
export const STORAGE_OFFER_TRIM = 1;
// What a storage package costs a player whose storage already runs `ownedHours`: its price less
// the price of the package they have and STORAGE_OFFER_TRIM.
// `off` is that saving as a whole percent and `product` the store product sold at that price.
export function storageOffer(item: ShopItem & { hours: number }, ownedHours: number): { price: string; off: number; product: string } {
  const cents = (t: string) => Math.round(parseFloat(t.replace(/[^0-9.]/g, '')) * 100);
  const had = [...SHOP_STORAGE].reverse().find((s) => s.hours <= ownedHours && s.hours < item.hours);
  if (!had) return { price: item.price, off: 0, product: item.id };
  const full = cents(item.price), left = full - cents(had.price) - STORAGE_OFFER_TRIM;
  return { price: `$${(left / 100).toFixed(2)}`, off: Math.round((1 - left / full) * 100), product: `${item.id}_from_${had.id.replace('storage_', '')}` };
}

// ---------------------------------------------------------------- crystal comets

// Small comets with an Eon Crystal head cross the sky now and then, from the region with the id
// in `fromRegion` outwards; tapping one shatters it for a few crystals. They only come while
// you're flying in one of those regions: the timer counts time watching them, at least
// minMinutes apart (so 6 an hour at most), about 3 to 4 an hour on average.
export const COMETS = {
  fromRegion: 'sunforge',
  minMinutes: 10,
  // average extra wait on top of the minimum (random, so arrivals stay unpredictable)
  extraMeanMinutes: 7,
  crystals: 5,
  // how long one takes to cross the screen
  seconds: 7,
};

// ---------------------------------------------------------------- regions

// Reaching a region's sector in REGION_UNLOCK (same order as REGIONS) opens it. The fleet flies
// in whichever open region the player picks in Regions; each region further out adds
// REGION_STEP.credits to all credits, and REGION_LUCK sets each region's parts luck. The sectors
// carry on the same in every region.
export const REGION_UNLOCK = [0, 50, 100, 200, 300, 400, 500];
export const REGION_STEP = { credits: 0.25 };
// Parts luck in each region, in percent (same order as REGIONS).
export const REGION_LUCK = [0, 2.5, 5, 7.5, 10, 15, 25];
// Regions whose credit bonus is set by hand instead of counted in steps (2.5 = +250%).
export const REGION_CREDITS: Record<string, number> = { eon: 2.5 };
export interface RegionDef { id: string; name: string; about: string }
export const REGIONS: RegionDef[] = [
  { id: 'belt', name: 'The Belt', about: 'Home space, where every fleet starts out.' },
  { id: 'ember', name: 'Ember Reach', about: 'A smouldering red nebula of molten rock and burning worlds.' },
  { id: 'frost', name: 'Frostveil Expanse', about: 'Ice comets, pale moons and drifting frost.' },
  { id: 'verdant', name: 'Verdant Drift', about: 'Green auroras ripple over mossy, living moons.' },
  { id: 'sunforge', name: 'Solaris Supercluster', about: 'Golden dust swirling round a blazing star.' },
  { id: 'rift', name: 'Void Rift', about: 'A black hole bends the starlight around it.' },
  { id: 'eon', name: 'Eon Core', about: 'The bright heart of a spiral galaxy, where Eon Crystals form.' },
];
// The furthest sector needed to open a region, and what flying there adds.
export const regionUnlockSector = (i: number) => REGION_UNLOCK[i] ?? Infinity;
export const regionCredits = (i: number) => REGION_CREDITS[REGIONS[i]?.id] ?? i * REGION_STEP.credits;
export const regionLuck = (i: number) => REGION_LUCK[i] ?? 0;
// whether crystal comets fly in region i (COMETS.fromRegion and every region past it)
export const regionHasComets = (i: number) => i >= REGIONS.findIndex((r) => r.id === COMETS.fromRegion);

// ---------------------------------------------------------------- daily supplies

// A seven-day calendar: one reward a day, claimed in order. Only day 7 gives crystals.
// Parts come `up` rarities above your progress rarity (Game.partRarity) (topping out at Legendary).
// Missing a day starts the calendar again from day 1 (see Game.dailyMissed).
export type DailyReward =
  | { kind: 'credits'; pays: number }
  | { kind: 'crystals'; n: number }
  | { kind: 'parts'; n: number; up: number }
  | { kind: 'boost'; boost: BoostKind; minutes: number }
  | { kind: 'crop'; crop: string; n: number };
export const DAILY: DailyReward[] = [
  { kind: 'credits', pays: 50 },
  { kind: 'parts', n: 10, up: 0 },
  { kind: 'boost', boost: 'credits', minutes: 30 },
  { kind: 'parts', n: 5, up: 1 },
  { kind: 'boost', boost: 'rate', minutes: 30 },
  { kind: 'parts', n: 3, up: 2 },
  { kind: 'crystals', n: 25 },
];

// ---------------------------------------------------------------- greenhouse upgrades

// Prices in credits are counted in asteroid pays at the furthest sector you have ever reached.
export const GREENHOUSE = {
  // Plots come in sets of plotStep, on top of HOMESTEAD.plots, up to 15 in all. Each set costs
  // credits (counted in asteroid pays) or Eon Crystals, in order.
  plotStep: 3,
  plotSets: [{ pays: 400 }, { pays: 2000 }, { crystals: 150 }, { crystals: 400 }] as { pays?: number; crystals?: number }[],
  // Rich soil: each level adds one crop to every harvest. Each level's price in asteroid pays.
  soilPays: [500, 2000, 5000],
  // Sprinklers water every plant for you, as soon as it's planted.
  sprinklerCrystals: 250,
  // Collection book stamps: grow this many of a crop for a one-time crystal gift.
  stamps: [
    { name: 'Bronze', grown: 10, crystals: 5 },
    { name: 'Silver', grown: 100, crystals: 20 },
    { name: 'Gold', grown: 500, crystals: 75 },
  ],
};

// ---------------------------------------------------------------- the late game

// Landmark giants: every `every` sectors from `from` to the final sector, the giant is a named
// one with its own colour. Breaking it pays its Legendary Parts once per journey, and its Eon
// Crystals only the first time it is ever broken. The last one guards
// the final sector and pays `final` instead.
export interface LandmarkDef { name: string; color: string }
export const LANDMARKS = {
  from: 1000,
  every: 250,
  list: [
    { name: 'Old Titan', color: '#ffb35c' },
    { name: 'Ashen Crown', color: '#ff8fb1' },
    { name: 'Starforge', color: '#ffe37a' },
    { name: 'Eclipse', color: '#e9c2ff' },
    { name: 'Eternus Crystal', color: '#ffffff' },
  ] as LandmarkDef[],
  reward: { crystals: 250, legendary: 25 },
  final: { crystals: 250, legendary: 50 },
};
// The landmark guarding a sector's giant, if any.
export function landmarkAt(sector: number): (LandmarkDef & { index: number }) | null {
  if (sector < LANDMARKS.from || (sector - LANDMARKS.from) % LANDMARKS.every) return null;
  const index = (sector - LANDMARKS.from) / LANDMARKS.every;
  const def = LANDMARKS.list[index];
  return def ? { ...def, index } : null;
}

// Golden giants: from sector `from`, any giant that isn't a landmark has `chance` to be golden.
// It pays `pay` times a giant's credits plus Legendary Parts and Eon Crystals.
export const GOLDEN = { from: 1000, chance: 0.05, pay: 10, legendary: 3, crystals: 25 };

// Eon Crystals earned for free in one local day (Daily Supplies, Ondra's ration, Legendary
// asteroids, golden giants and crystal comets) stay within `cap`, without a word to the player.
// Daily Supplies and the ration always pay; the most they can pay in a day is kept back, and
// the flying sources share the rest. Legendary asteroids always pay their crystals, but turn up
// at most often enough to pay `legendaryPerDay` crystals in 24 hours (each one at least
// 24h / (legendaryPerDay / its crystals) after the last; a roll that comes too soon is an Epic
// asteroid instead), and only while their crystals fit. Giants stop turning golden and comets
// stop coming once their crystals wouldn't fit. One-time rewards (landmarks, Collection Book
// stamps, friendship gifts) and bought crystals don't count.
export const CRYSTAL_DAY = { cap: 500, legendaryPerDay: 400 };

// A fleet that would break an asteroid within `seconds` brings asteroids in faster, one every
// `cycle` seconds from break to break (the usual is respawnSeconds + openFireSeconds, 0.9).
// `cycle` is also the shortest time between breaks, so sounds and effects never pile up.
export const BLITZ = { seconds: 0.1, cycle: 0.5 };

// New Journey: from sector `minSector`, start again at sector 1 for Journey Stars. Stars are one
// per `starSectors` of the furthest sector, plus `finishStars` for breaking the final giant.
// Each star multiplies damage and credits by `perStar`, up to `maxStars` stars.
// `on` switches New Journey and its Journey Stars on or off (off: no panel, no stars counted).
export const JOURNEY = { on: false, minSector: 500, starSectors: 100, finishStars: 10, perStar: 10, maxStars: 100 };
export function journeyStars(bestSector: number, finished: boolean): number {
  if (bestSector < JOURNEY.minSector) return 0;
  return Math.floor(bestSector / JOURNEY.starSectors) + (finished ? JOURNEY.finishStars : 0);
}

// A price that follows progress, rounded to a whole or a half of the unit it shows in
// (1,500, 15.5B), and to a whole coin below 1,000.
export function tidyPrice(n: number): number {
  if (!isFinite(n) || n < 1000) return Math.max(1, Math.ceil(n));
  const unit = Math.pow(1000, Math.floor(Math.log10(n) / 3 + 1e-9));
  // nudged up a hair so a whole number never shows as one just under it
  return Math.max(0.5, Math.round((n / unit) * 2) / 2) * unit * (1 + 1e-12);
}

// What something costs when its price follows progress: the worked-out figure rounded down, in
// the unit it shows in (K, M, B...), to a 00 or a 50 from 100 up and to a whole or a half below
// that (311B is 300B, 365B is 350B, 12.7B is 12.5B, 1.8M is 1.5M). Below 100 coins it is a
// whole coin.
export function stepPrice(n: number): number {
  if (!isFinite(n)) return n;
  if (n < 100) return Math.max(1, Math.floor(n + 1e-9));
  // numbers too big for a named unit show as a power of ten, which is then the unit
  const unit = n >= 1e36 ? Math.pow(10, Math.floor(Math.log10(n) + 1e-9)) : Math.pow(1000, Math.floor(Math.log10(n) / 3 + 1e-9));
  const step = n / unit >= 100 ? 50 : 0.5;
  const price = Math.floor(n / unit / step + 1e-9) * step * unit;
  // past 1,000, nudged up a hair so a whole number never shows as one just under it
  return price < 1000 ? price : price * (1 + 1e-12);
}

// The Command Center: the Supply Depot rebuilt once signals from other colonies come in.
// `stagePays` is each stage's price in ordinary asteroids of the furthest sector reached (the
// first stage is free). Later stages give the fleet more health in raids (`shield`), add raids a
// day (`raids`) and raise what a won raid pays (`loot`).
export const COMMAND = {
  fromSector: 100,
  buildSeconds: 10,
  stages: [
    { name: 'Command Post', pays: 0, shield: 1, raids: 0, loot: 1 },
    { name: 'Fortified Command', pays: 300, shield: 1.1, raids: 2, loot: 1 },
    { name: 'Shield Citadel', pays: 1000, shield: 1.25, raids: 5, loot: 1.25 },
  ],
  nameMax: 16,
  // a colony's first name is free; changing it costs `crystals` Eon Crystals, at most once every `days` days
  rename: { crystals: 500, days: 7 },
};

// The forcefield's three tracks. Each Greenhouse or Civilization level adds `perLevel` to its
// buff (Fortitude's gifts are DUEL's); a level costs
// `basePays` asteroids' worth, growing by `growth` a level. A lost raid takes `hit` of the
// Greenhouse and Civilization buffs (never more than `dayCap` in all), which heals evenly over
// `healHours`; a repair costs `repairPays` asteroids' worth.
export type ShieldTrack = 'green' | 'civ' | 'fort';
export const SHIELD = {
  perLevel: 0.02,
  maxLevel: 50,
  basePays: 20,
  growth: 1.18,
  visitFloor: 1 / 3,
  hit: 0.05,
  dayCap: 0.15,
  healHours: 24,
  repairPays: 10,
  tracks: {
    green: { name: 'Greenhouse', gives: 'plant growth speed and harvest value' },
    civ: { name: 'Civilization', gives: 'pay from trades, and residents ask again sooner' },
    fort: { name: 'Fortitude', gives: 'fleet health in raids, and less damage taken' },
  } as Record<ShieldTrack, { name: string; gives: string }>,
};

// Raids: `perDay` duels a day, counted afresh at midnight UTC. A beaten colony is left alone for `protectHours`.
// A request to the server about a raid or a strike is given up after `netWait` seconds.
// Launching a raid costs `launchCrystals` Eon Crystals, spent whether it is won, lost or given
// up. A win pays `winPays` asteroids' worth and the haul the other colony's rovers were carrying,
// both times the fight's pay rate: 1 for an even fight, and as many times more as the rival's
// fleet would strip yours faster than you strip theirs (or less, for a weaker rival), kept
// between `rateMin` and `rateMax`. The fight's kind (DUEL.evenBand decides it) sets the Eon
// Crystals, the crafting parts and how many rarities above the sector's they are (`up`). Only
// even and harder wins count towards Raids Won.
export type FightKind = 'easy' | 'even' | 'hard';
export const RAID = {
  // drones a fleet must have flying, each with a weapon, to raid, be raided, practise or strike
  drones: 2,
  perDay: 3, launchCrystals: 5, netWait: 8, winPays: 30, protectHours: 8, outposts: 5,
  rateMin: 0.25, rateMax: 2.5,
  kinds: {
    easy: { crystals: 0, parts: 1, up: 0 },
    even: { crystals: 5, parts: 2, up: 0 },
    hard: { crystals: 10, parts: 3, up: 1 },
  } as Record<FightKind, { crystals: number; parts: number; up: number }>,
  // each medal a win earns adds this share to its coins
  medalPays: 0.1,
  // a win faster than this many seconds earns Blitz
  blitz: 25,
  // what the three sealed crates after a win can hold: coins in asteroids' worth (at the
  // fight's pay rate), crafting parts of the sector's rarity, Eon Crystals and harvested crops
  crates: { coins: 15, parts: 2, crystals: 2, crops: 5 },
  // each class above the first adds `classPays` to a win's coins, and each full run through
  // the class names adds `rankParts` crafting parts to a win
  classPays: 0.05, rankParts: 1,
};
// Medals a won raid can earn.
export type Medal = 'flawless' | 'blitz' | 'steady';
export const MEDALS: Record<Medal, { name: string; line: string }> = {
  flawless: { name: 'Flawless', line: 'No units lost' },
  blitz: { name: 'Blitz', line: `Won in under ${RAID.blitz} seconds` },
  steady: { name: 'No Repairs', line: 'Won without repairing' },
};

// A raid is a duel between two fleets (a ship and up to two drones each).
// The show: the fleets fly in over `intro` seconds, a countdown runs from `count`, and the fight
// clock runs `seconds`. The raider wins by destroying the enemy flagship (its drones still
// flying then flee) and loses if its own fleet is wiped out. Once the clock runs out it is sudden death: both fleets take `sudden`
// times the damage until one falls.
// Health: every fleet has `hp` in all, more with Fortitude (`fortHp` a level) and the Command
// Center's stage; with drones flying the ship holds `shipShare` of it and of the damage, the
// drones the rest between them. A rival without drones has only `lone` of a fleet's health, since
// its flagship alone has to fall for the raider to win. Fortitude also cuts damage taken by `fortResist` a level, up to
// `resistCap`. A flagship takes `guard` less damage for each of its own drones still flying.
// Damage: an even fleet strips `hp` (a fleet with no Fortitude) in `kill` seconds, so every
// bit of extra health is extra time alive. Fleet Power is 100
// for every tenfold of damage a second; a lead of `gapHalf` Power doubles a fleet's damage, up
// to `maxEdge` times.
// The raider's hand: Fire adds `fireVolley` seconds of the ship's damage, every `fireEvery`
// seconds at most. Holding Fire runs Overdrive: the whole fleet hits `boost` harder (0.85 is
// +85%) and the ship keeps firing volleys while the gauge lasts (`gauge` seconds, starting
// full). A tap runs it for at least `minOn` seconds, so tapping burns the gauge like holding.
// After `wait` seconds at rest it refills, empty to full in `refill` seconds.
// Shield cuts the damage the raider's fleet takes by `cut` while it is up. It runs on a gauge of
// `secs` seconds that drains while up and starts refilling, empty to full in `refill` seconds, the
// moment it drops. It can be lowered at any time once it has been up `minOn` seconds, and raised
// again `rest` seconds after it came down, from `least` of a full gauge. Repair gives every unit still flying `heal` of its
// health and needs `cool` seconds. The enemy flagship warns of a barrage `every` seconds
// after its last one landed (the first warning at `first`) and fires it `warn` seconds later: a storm of shots `storm`
// seconds long, worth `hit` seconds of the enemy fleet's damage in all, landing in `waves` equal
// waves spread over the raider's units. A shield that is up as it starts holds until it ends. The enemy raises its own shield the same way
// (`foeShield`). The enemy repairs when one of its units
// falls to `foeRepair.at` of its own health: `heal` of the whole fleet's health, shared out by
// what each unit still flying is missing. A fleet with more than one repair waits `gap` seconds
// between them.
// Each ability costs something: Overdrive leaves the fleet Exposed (it takes `more` extra
// damage) while it runs and `after` seconds beyond; Shield leaves it Weakened (it deals `less`
// damage) while up and `after` seconds beyond; Repair leaves it Slowed (firing at `rate` of its
// pace, volleys included) for `secs` seconds.
// Classes: every `classWidth` of Fleet Power is a class (CLASS_NAMES, then the same names with a
// rank number), and rivals come from the raider's own class.
// The haul: a win takes `steal` of what the other colony earned while away (the server works
// it out), kept between `haulMin` and `haulMax` asteroids' worth for the raider; a drifting
// outpost carries between the two `drifterHaul` figures. A colony never loses more than
// `stealCap` of one offline pay-out.
export const DUEL = {
  intro: 1.8, count: 3, seconds: 60,
  hp: 1000, kill: 30, shipShare: 0.6, lone: 0.68,
  guard: 0.05, sudden: 2,
  fortHp: 0.01, fortResist: 0.004, resistCap: 0.2,
  gapHalf: 150, maxEdge: 2.5,
  // a rival counts as an even fight while neither fleet would strip the other this many times faster
  evenBand: 1.5,
  // the Weaker and Stronger practice fleets sit this much Fleet Power below or above the player's
  practiceEdge: 60,
  fireVolley: 0.5, fireEvery: 0.7,
  // `tapTwice`: on open space Overdrive takes a double tap with the second touch held. The first
  // must be a tap of at most `tap` seconds, the second land within `gap` seconds of it and `near` px.
  overdrive: { gauge: 4, boost: 0.85, minOn: 0.35, wait: 1, refill: 8, tapTwice: { tap: 0.3, gap: 0.45, near: 56 } },
  shield: { secs: 3, cut: 0.75, refill: 11, least: 0.25, minOn: 0.35, rest: 3 },
  repair: { heal: 0.3, cool: 20 },
  exposed: { more: 0.2, after: 3 },
  weakened: { less: 0.3, after: 1 },
  slowed: { rate: 0.75, secs: 6 },
  // health below which the advice is to repair
  repairAt: 0.7,
  barrage: { first: 8, every: 12, warn: 2, hit: 3, storm: 1.5, waves: 10 },
  foeShield: { first: 13, every: 16, secs: 3, cut: 0.7 },
  foeRepair: { at: 0.3, heal: 0.2, gap: 10 },
  classWidth: 300,
  steal: 0.1, stealCap: 0.3, haulMin: 5, haulMax: 60, drifterHaul: [10, 30],
};
// How a colony's fleet fights when it is raided. Each tactic changes one of the enemy's moves:
// `barrage` and `foeShield` replace figures in DUEL's, `repairs` is how many times it repairs.
export type Tactic = 'aggressor' | 'defender' | 'medic';
export interface TacticDef { name: string; line: string; tip: string; barrage?: { first: number; every: number }; foeShield?: { secs: number }; repairs?: number }
export const TACTICS: Record<Tactic, TacticDef> = {
  aggressor: { name: 'Aggressor', line: 'Barrages every 8 seconds', tip: 'Its flagship fires barrages far more often.', barrage: { first: 6, every: 6 } },
  defender: { name: 'Defender', line: 'Shields last 5 seconds', tip: 'Its shields last 5 seconds, not 3.', foeShield: { secs: 5 } },
  medic: { name: 'Medic', line: 'Repairs twice', tip: 'It repairs its fleet twice.', repairs: 2 },
};
export const TACTIC_IDS = Object.keys(TACTICS) as Tactic[];
export const isTactic = (v: unknown): v is Tactic => typeof v === 'string' && v in TACTICS;

// Meteors falling through a fight: the first land at `first` seconds and more every `every`, each
// fall called `warn` seconds ahead. One hits every unit still flying on both sides for `hit` of its
// full health, whatever its Fortitude, guard or costs (`hull` of it for a dreadnought's section, far
// too big to feel them as much). A fleet whose shield is up as they land takes nothing.
export const METEORS = { first: 6, every: 10, warn: 1.5, hit: 0.08, hull: 0.02 };

// Sector conditions: one a day (UTC) for every raid, practice fight and dreadnought strike.
// `shield` scales how long every shield lasts, `barrage` what a barrage hits for, `refill`
// the seconds Overdrive takes to refill and `repair` what every repair heals. `meteors` has
// METEORS fall on both fleets. `good` says whether it helps the player on the whole,
// which colours its name on the radar.
// `launch` replaces what a raid costs to launch, in Eon Crystals, and changes nothing in the fight
// itself, so it means nothing to a strike or a practice fight.
export interface ConditionDef { id: string; name: string; line: string; good: boolean; shield?: number; barrage?: number; refill?: number; repair?: number; meteors?: boolean; launch?: number }
export const CONDITIONS: ConditionDef[] = [
  { id: 'flare', name: 'Solar Flare', line: 'All shields last half as long', good: false, shield: 0.5 },
  { id: 'debris', name: 'Debris Field', line: 'Barrages hit 50% harder', good: false, barrage: 1.5 },
  { id: 'ion', name: 'Ion Storm', line: 'Overdrive refills twice as fast', good: true, refill: 0.5 },
  { id: 'meteors', name: 'Meteor Shower', line: `Meteors hit both fleets every ${METEORS.every} seconds, and shields block them`, good: false, meteors: true },
  { id: 'mist', name: 'Nebula Mist', line: 'All repairs heal 50% more', good: true, repair: 1.5 },
  { id: 'tide', name: 'Crystal Tide', line: 'Raids cost no Eon Crystals to launch', good: true, launch: 0 },
];
// Whether a condition is about what raids pay or cost, and so leaves the fight as it is.
export const isBounty = (c: ConditionDef) => c.launch !== undefined;
// The condition every fight is flown under today.
export function raidCondition(now = Date.now()): ConditionDef {
  return CONDITIONS[Math.floor(now / 86400e3) % CONDITIONS.length];
}

// The weekly pirate dreadnought. Every player strikes the same ship: its hull is shared and
// kept by the account server. A strike is a fight with one hull section, scaled to the
// striker's own fleet: `section` clocks of the fleet's plain fire strip it, and the Hull Damage
// scored is 100 for one clock's worth. `fire` scales how hard it hits back. A strike pays
// `strikePays` asteroids' worth for 100 Hull Damage; the bounty goes to everyone who struck it
// once it falls.
// `skin` is its own ship (dreadnought.ts), which nobody can fly. `barrage` replaces figures in DUEL's.
export const DREAD = {
  skin: 'dreadnought', pilot: 'grizz', scale: 1.45,
  barrage: { every: 13, hit: 3.5 },
  section: 1.2, fire: 0.5,
  strikePays: 10,
  bounty: { coins: 60, crystals: 10, parts: 5, up: 1 },
};

// What a raider in class number `n` gets on top of every win: a share of its coins and extra parts.
export function classBonus(n: number): { coins: number; parts: number } {
  return { coins: RAID.classPays * n, parts: Math.floor(n / CLASS_NAMES.length) * RAID.rankParts };
}

// How much harder a fleet hits for leading by `gap` Fleet Power.
export function duelEdge(gap: number): number {
  return Math.max(1 / DUEL.maxEdge, Math.min(DUEL.maxEdge, Math.pow(2, gap / DUEL.gapHalf)));
}

export const CLASS_NAMES = ['Scout', 'Ranger', 'Raider', 'Corsair', 'Marauder', 'Admiral', 'Vanguard', 'Warlord'];
// The class a Fleet Power falls in: its number, name and the Power it runs from and to.
export function raidClass(power: number): { n: number; name: string; from: number; to: number } {
  const n = Math.max(0, Math.floor(power / DUEL.classWidth));
  const rank = Math.floor(n / CLASS_NAMES.length);
  return { n, name: CLASS_NAMES[n % CLASS_NAMES.length] + (rank ? ` ${rank + 1}` : ''), from: n * DUEL.classWidth, to: (n + 1) * DUEL.classWidth };
}

// Daily orders from the Command Center: one for the fleet, one for the colony and one for the
// forcefield or raids each local day, so every part of the game gets a visit. `key` is the
// game event that counts towards it (`field` names a number in the event to add in place of 1,
// `when` a flag it must carry). Each order pays `pays` asteroids' worth; finishing all three
// pays `bonusCrystals` Eon Crystals and `bonusParts` crafting parts.
export interface OrderDef { id: string; group: 'fleet' | 'colony' | 'command'; key: string; need: number; text: string; field?: string; when?: string }
export const ORDERS = {
  pays: 10,
  bonusCrystals: 5,
  bonusParts: 3,
  pool: [
    { id: 'giants', group: 'fleet', key: 'giant-won', need: 3, text: 'Break 3 giants' },
    { id: 'sectors', group: 'fleet', key: 'sector', need: 5, text: 'Clear 5 sectors' },
    { id: 'upgrades', group: 'fleet', key: 'upgrade', need: 10, text: 'Buy 10 fleet upgrades', field: 'count' },
    { id: 'crates', group: 'fleet', key: 'crate', need: 2, text: 'Open 2 supply crates' },
    { id: 'sell', group: 'colony', key: 'sell', need: 20, text: 'Sell 20 crops at the trading post', field: 'count' },
    { id: 'plant', group: 'colony', key: 'plant', need: 6, text: 'Plant 6 seeds' },
    { id: 'requests', group: 'colony', key: 'request', need: 2, text: 'Bring 2 residents what they ask for' },
    { id: 'cook', group: 'colony', key: 'cook', need: 1, text: 'Cook a meal at the Cantina' },
    { id: 'raid', group: 'command', key: 'raid-end', need: 1, text: 'Win a raid', when: 'won' },
    { id: 'track', group: 'command', key: 'shield-track', need: 1, text: 'Raise a shield track a level' },
    { id: 'flawless', group: 'command', key: 'raid-end', need: 1, text: 'Win a raid without losing a unit', when: 'flawless' },
    { id: 'blitz', group: 'command', key: 'raid-end', need: 1, text: `Win a raid in under ${RAID.blitz} seconds`, when: 'blitz' },
    { id: 'steady', group: 'command', key: 'raid-end', need: 1, text: 'Win a raid without repairing', when: 'steady' },
  ] as OrderDef[],
};
