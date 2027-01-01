import { rudeName } from './names';
import { NUMBERED_SONGS } from './tracks';
import { HIDDEN_SKINS,
  BALANCE, CRATES, DRONE_SKINS, DRONE_SLOT_COSTS, FIRE_METHODS, FireMethod, LASER_HOLD, LASER_TICKS_PER_SECOND, MAX_WEAPON_TIER,
  PILOTS, Price, SHIP_SKINS, TIERS, UPGRADES, UpgradeId, asteroidHp, asteroidReward, bulkCost, priceLevelCap, upgradeCap, upgradeEffect, rollTier, tierChance,
  typeForSector, weaponDamage, WEAK_SPOT, COLONY, GREENHOUSE, HOMESTEAD, BOOSTS, BoostKind,
  MARKS, WEAPON_TYPES, WeaponEffects, wCode, wTier, wType, wDef, typesOf, tierRarity, rarityStart, DRONE_PART_COST, PARTS, RARITY, Rarity, SHIP_PART_COST, weaponPartCost,
  LANDMARKS, GOLDEN, CRYSTAL_DAY, BLITZ, NOVA, FINISHER, SURGE, SPARK, LOCK, finisherGain, JOURNEY, journeyStars, landmarkAt,
  REGIONS, regionCredits, regionLuck, regionUnlockSector, DAILY, DailyReward, pilotLuck, WEAPON_UPGRADE, PART_WORTH, roundParts, UNLOCK_SHARE, ECO,
  MULTIPLIERS, MULTIPLIER_MAX_HOURS, COMMAND, SHIELD, RAID, DUEL, ShieldTrack, tidyPrice, stepPrice, ORDERS, OrderDef, FightKind, duelEdge, Tactic, isTactic, Medal, DREAD, CROPS, raidClass, raidCondition, classBonus, ECON, coinScale, powerTopUp,
} from './balance';

export interface Settings {
  sound: boolean;
  haptics: boolean;
  // off: nothing spoken; key: sectors, bosses and purchases; all: also every asteroid
  speech: 'off' | 'key' | 'all';
  autoBoss: boolean;
  // advice during a raid: spoken tips and the Shield button's flash
  raidHints: boolean;
  autoEquip: boolean;
  // 0 to 100
  volume: number;
  soundShip: boolean;
  soundDrone: boolean;
  soundAsteroid: boolean;
  soundUi: boolean;
  shake: boolean;
  // 'mine' is the ship's numbers only, 'drones' the drones' only
  damageNumbers: 'all' | 'mine' | 'drones' | 'off';
  // 'floating' sends a number up from every hit; 'clean' keeps one counter each for the ship and
  // the drones, showing the latest hit and how many hits the asteroid has taken from them
  damageStyle: 'floating' | 'clean';
  effects: 'full' | 'reduced';
  // 'device' follows the phone's reduced-motion setting, 'reduce' always reduces motion and
  // 'full' never does
  motion: 'device' | 'reduce' | 'full';
  confirmCrystals: boolean;
  // show coin and crystal amounts in full (1,240,512) instead of compact (1.24M)
  exactAmounts: boolean;
  // swipe-to-steer sensitivity in percent (100 = the ship moves exactly with the finger)
  swipeSensitivity: number;
  // Eco mode: 30 frames a second, a little lower resolution, calmer effects, and the fleet
  // fires at a slow, calm pace with each shot hitting harder (same damage per second).
  eco: boolean;
  // which screen edge the side menu and its tab sit against
  menuSide: 'left' | 'right';
  // Accessibility: text size (scales every bit of text in the interface)
  textSize: 'normal' | 'large' | 'xlarge';
  highContrast: boolean;
  colourBlind: boolean;
  monoAudio: boolean;
  captions: boolean;
  speechPace: 'relaxed' | 'normal' | 'quick';
  music: boolean;
  // fountain, birds, chatter and other colony sounds
  ambience: boolean;
  notifications: boolean;
  // how many levels the upgrade cards buy per tap: 1, 10, or 0 for as many as you can afford
  buyAmount: number;
  // the orbit soundtrack: the id of the last song started ('' none yet), the ids of every song
  // played at least once, and (songPaused) whether the player paused it
  song: string;
  songsHeard: string[];
  songPaused: boolean;
  // Music volume and Sounds volume, 0 to 100, each under the Master volume
  musicVolume: number;
  soundsVolume: number;
  // signed in: start each session without connecting to the account (no saving to it, no
  // online play) until this is turned off
  startOffline: boolean;
}

export type SkinKind = 'ship' | 'drone' | 'pilot';

export interface SaveData {
  v: 1;
  credits: number;
  crystals: number;
  totalEarned: number;
  sector: number;
  // The furthest sector reached, and the furthest ever (the same unless a save is edited).
  bestSector: number;
  maxSector: number;
  // The region of space the fleet flies in (an index into REGIONS).
  region: number;
  // Daily supplies: the local day of the last claim, and how many days of the calendar are claimed.
  daily: { day: number; claimed: number };
  // Free Eon Crystals earned on one local day, and when the last Legendary asteroid appeared (ms)
  // (see CRYSTAL_DAY).
  freeCrystals: { day: number; got: number };
  legendaryAt: number;
  // when this save was first opened (ms); the Starter Pack is on offer for `SHOP_STARTER.days` from then
  firstOpenAt: number;
  kills: number;
  bossFailed: boolean;
  // The final sector's giant has been broken: no more giants, the fleet just mines.
  finished: boolean;
  // New Journey: Journey Stars earned so far, and how many times the final giant has been broken.
  stars: number;
  finishes: number;
  levels: Record<UpgradeId, number>;
  // Each ship's own weapons in storage (the ship, then Drone 1 and Drone 2): weapon code
  // (type * 64 + rank, see balance.ts) -> how many.
  stored: [Record<number, number>, Record<number, number>, Record<number, number>];
  // Storage shared by the whole fleet, from saves before each ship kept its own (read once, then dropped).
  weapons?: Record<number, number>;
  // Weapon code equipped on the ship and each drone (null = empty).
  slots: [number | null, number | null, number | null];
  // 2 once weapons are stored as codes; older saves held bare ranks.
  wv?: number;
  // which way percent bonuses combine in this save's stored numbers (2: they add up)
  bv?: number;
  // which coin scale this save's amounts are on (ECON)
  ev?: number;
  // set when the coins were brought to today's scale, until the player has been told
  coinNote?: boolean;
  // 2 once regions are numbered without the three retired ones (Coral Nebula, Prism Shoals, Storm Halo)
  rv?: number;
  drones: number;
  cratesBought: number;
  owned: { ship: string[]; drone: string[]; pilot: string[] };
  shipSkin: string;
  // One skin for all drones: it applies to every drone you have and to any you unlock later.
  droneSkin: string;
  // Names the player gives their drones (blank = "Drone 1" / "Drone 2").
  droneNames: [string, string];
  pilot: string;
  // When Ondra's crystal ration was last claimed (ms since 1970, 0 = never).
  rationClaimedAt: number;
  home: HomeData;
  // Crafting parts on hand, by rarity: 'common', 'rare', 'epic', 'legendary'.
  parts: Record<string, number>;
  // The Supply Depot scout: last claim time, the day (local) it was on, and the run of days in a row.
  // `found` is the part Kip brought back, picked when he returns so the Claim button can show it.
  scout: { claimedAt: number; day: number; streak: number; found?: Rarity };
  // Offline storage bought in the shop, in hours (0 = only the free allowance).
  offlineHours: number;
  // Shop purchases made, by product id, with how many times each was bought.
  purchases: Record<string, number>;
  // whether the Shop has shown the 10,000 crystal pack's bonus ribbon (PACK_BONUS)
  packBonusShown?: boolean;
  // the best pilot and region coin bonus ever flown with, which prices follow (see priceMult)
  peakBonus?: number;
  // Multipliers bought with Eon Crystals: when each kind's runs out.
  mults: Record<BoostKind, number>;
  lastSeen: number;
  // Offline earnings shown but not collected yet, and the seconds they cover; kept in the save so
  // closing the app with the Offline Earnings box open doesn't lose them.
  pendingOffline?: number;
  pendingSeconds?: number;
  // what raiders took out of the offline earnings waiting to be collected
  pendingRaided?: number;
  // One-time pop-ups already shown (see tips.ts), and when the colony was last visited (for the
  // Colony button's dot).
  seen: string[];
  colonySeenAt: number;
  // Leaderboard identity (blank until the player joins), and whether the developer panel has
  // changed this save, which keeps it off the leaderboards.
  board: { name: string; token: string };
  // seconds spent playing with the game on screen
  playSeconds: number;
  devUsed: boolean;
  // Names this run: a new game or a loaded save gets a new, later one, so every other open copy
  // of the game can tell its own run has been replaced.
  run: string;
  // The Command Center and the forcefield (see COMMAND, SHIELD and RAID in balance.ts).
  cc: CommandData;
  settings: Settings;
}

// `stage` is 0 until the Command Center is built, then 1 to 3. `hits` holds when each lost raid
// landed (ms) and `log` the raids against this colony, newest first.
export interface RaidNote { by: string; colony: string; at: number; id: string; took?: number }
// A fleet as another colony meets it in a duel: the ship, its pilot, the drones flying and how
// each of them shoots (ship first).
// What one of the sealed crates after a won raid holds.
export interface CratePrize { kind: 'coins' | 'parts' | 'crystals' | 'crops'; n: number; part?: Rarity; crop?: string; name?: string }
// whether a saved crate can still be opened
const isCrate = (z: CratePrize | null): z is CratePrize => !!z && Number.isFinite(z.n) && z.n > 0
  && (z.kind === 'coins' || z.kind === 'crystals' || (z.kind === 'parts' && !!z.part && z.part in RARITY) || (z.kind === 'crops' && CROPS.some((c) => c.id === z.crop)));
export interface FleetLook { skin: string; pilot: string; drone: string; drones: number; methods: string[] }
export interface CommandData {
  stage: number;
  name: string;
  // when the colony's name was last changed for Eon Crystals, or 0
  renamedAt: number;
  tracks: Record<ShieldTrack, number>;
  hits: number[];
  won: number;
  log: RaidNote[];
  // coins raiders have taken from the rovers, owed out of the next offline pay-out
  stolen: number;
  // today's orders (ORDERS): their ids, how far along each is, which are claimed, and the bonus
  orders: { day: number; ids: string[]; done: number[]; claimed: boolean[]; bonus: boolean };
  // how the fleet fights when the colony is raided (TACTICS)
  tactic: Tactic;
  // medals earned in won raids, by kind (MEDALS)
  medals: Record<Medal, number>;
  // the sealed crates of a won raid until one is picked
  crates: CratePrize[];
  // the weeks whose dreadnought bounty has been paid
  bounties: string[];
}
export function freshCommand(): CommandData {
  return { stage: 0, name: '', renamedAt: 0, tracks: { green: 0, civ: 0, fort: 0 }, hits: [], won: 0, log: [], stolen: 0, orders: { day: 0, ids: [], done: [], claimed: [], bonus: false }, tactic: 'aggressor', medals: { flawless: 0, blitz: 0, steady: 0 }, crates: [], bounties: [] };
}

// The colony's greenhouse, trading post and cantina. Times are ms since 1970.
export interface Plot { crop: string | null; at: number; water: number }
// plotSets: extra sets of GREENHOUSE.plotStep plots bought on top of the starting ones
export interface GreenhouseUpgrades { plotSets: number; soil: number; sprinkler: boolean }
export interface HomeData {
  plots: Plot[];
  upgrades: GreenhouseUpgrades;
  // Collection book stamps earned, by crop id (0 to 3).
  stamps: Record<string, number>;
  // How many story chapters each resident has heard.
  stories: Record<string, number>;
  // Harvested crops on hand, by crop id.
  crops: Record<string, number>;
  // Every crop ever harvested (the collection book).
  grown: Record<string, number>;
  // Which market window the special offers below belong to, and whether they were taken.
  market: { window: number; weaponDone: boolean };
  requests: Record<string, { crop: string; n: number; readyAt: number }>;
  friends: Record<string, number>;
  // Meal boosts: when each one runs out.
  boosts: Record<BoostKind, number>;
}

export function freshHome(): HomeData {
  return {
    plots: Array.from({ length: HOMESTEAD.plots }, () => ({ crop: null, at: 0, water: 0 })),
    upgrades: { plotSets: 0, soil: 0, sprinkler: false }, stamps: {}, stories: {},
    crops: {}, grown: {}, market: { window: 0, weaponDone: false },
    requests: {}, friends: {}, boosts: { rate: 0, damage: 0, credits: 0 },
  };
}

export interface Asteroid {
  hp: number;
  maxHp: number;
  boss: boolean;
  type: number;
  tier: number;
  seed: number;
  // Direction of the weak spot from the asteroid's centre, 0 = straight down, positive = right.
  weakAngle: number;
  // a landmark giant (index into LANDMARKS.list) or a golden giant
  landmark?: number;
  golden?: boolean;
}

export type PartSource = 'crate' | 'drop' | 'scout' | 'trade' | 'friend' | 'shop' | 'daily' | 'landmark' | 'golden' | 'raid';

export type GameEvent =
  | { kind: 'shot'; shooter: number; tap: boolean; damage: number; bolts: number; weak: boolean; split?: boolean }
  // a named perk just did something worth showing: `text` floats over the asteroid, `said` is spoken
  | { kind: 'perkCue'; text: string; said: string }
  | { kind: 'beam'; shooter: number; damage: number; weak: boolean; tap?: boolean }
  | { kind: 'break'; reward: number; boss: boolean; type: number; tier: number; crystals: number; close: boolean; golden?: boolean }
  | { kind: 'landmark'; name: string; crystals: number; parts: number; final: boolean }
  | { kind: 'golden'; parts: number; crystals: number }
  | { kind: 'finishSkins'; names: string[] }
  | { kind: 'journey'; stars: number; total: number }
  | { kind: 'spawn'; boss: boolean; tier: number; landmark?: string; golden?: boolean }
  | { kind: 'bossStart'; seconds: number }
  | { kind: 'bossWarn'; seconds: number }
  | { kind: 'bossFail'; close: boolean }
  | { kind: 'sector'; sector: number; newType: boolean; typeIndex: number }
  | { kind: 'finished' }
  | { kind: 'upgrade'; id: UpgradeId; count: number; level: number }
  | { kind: 'weapon'; tier: number; source: 'crate' | 'drop' | 'craft' | 'shop' }
  | { kind: 'part'; id: string; n: number; source: PartSource }
  | { kind: 'wupgrade'; tier: number; price: number; parts: number }
  | { kind: 'multiplier'; boost: BoostKind; crystals: number }
  | { kind: 'loadout' }
  // a whole different save is now in play (a new game, or one loaded in)
  | { kind: 'newSave' };

// starts with the time, so a later run always sorts after an earlier one
// how far apart (seconds) the ship and the two drones fire their first shots
const FIRE_STAGGER = [0, 0.15, 0.3];
const newRun = () => Date.now().toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 8);

export function freshSave(): SaveData {
  return {
    v: 1,
    credits: 0,
    crystals: 0,
    totalEarned: 0,
    sector: 1,
    bestSector: 1,
    maxSector: 1,
    region: 0,
    daily: { day: 0, claimed: 0 },
    freeCrystals: { day: 0, got: 0 },
    legendaryAt: 0,
    firstOpenAt: Date.now(),
    kills: 0,
    bossFailed: false,
    finished: false,
    stars: 0,
    finishes: 0,
    levels: { power: 0, rate: 0, cargo: 0 },
    stored: [{}, {}, {}],
    slots: [0, null, null],
    wv: 4,
    bv: 2,
    ev: ECON,
    rv: 2,
    drones: 0,
    cratesBought: 0,
    owned: { ship: ['rustbucket'], drone: ['scrap'], pilot: ['zib'] },
    shipSkin: 'rustbucket',
    droneSkin: 'scrap',
    droneNames: ['', ''],
    pilot: 'zib',
    rationClaimedAt: 0,
    home: freshHome(),
    parts: {},
    scout: { claimedAt: 0, day: 0, streak: 0 },
    offlineHours: 0,
    purchases: {},
    mults: { rate: 0, damage: 0, credits: 0 },
    seen: [],
    colonySeenAt: 0,
    lastSeen: Date.now(),
    board: { name: '', token: '' },
    playSeconds: 0,
    devUsed: false,
    run: newRun(),
    cc: freshCommand(),
    settings: {
      sound: true, haptics: true, speech: 'key', autoBoss: true, raidHints: true, autoEquip: true,
      volume: 100, soundShip: true, soundDrone: true, soundAsteroid: true, soundUi: true,
      shake: true, damageNumbers: 'all', damageStyle: 'floating', effects: 'full', motion: 'device', confirmCrystals: true, exactAmounts: false, swipeSensitivity: 130, eco: false, buyAmount: 1, song: '', songsHeard: [], songPaused: false, musicVolume: 100, soundsVolume: 100, menuSide: 'left', textSize: 'normal', highContrast: false, colourBlind: false, monoAudio: false, captions: false, speechPace: 'normal',
      music: true, ambience: true, notifications: true, startOffline: false,
    },
  };
}

// Fills in anything an older save is missing.
// Older saves number the regions with Coral Nebula, Prism Shoals and Storm Halo still in the list:
// a fleet that was in one of those moves to the nearest region before it.
const OLD_REGION = [0, 1, 2, 2, 3, 4, 5, 5, 5, 6];
function openRegion(data: Partial<SaveData>): number {
  let r = data.region;
  if (!Number.isInteger(r) || r! < 0) return 0;
  if ((data.rv ?? 1) < 2) r = OLD_REGION[r!] ?? 0;
  const reached = Math.max(data.maxSector ?? 1, data.bestSector ?? 1);
  return r! < REGIONS.length && reached >= regionUnlockSector(r!) ? r! : 0;
}

export function normalizeSave(data: Partial<SaveData>): SaveData {
  const out = normalizeSaveData(data);
  if (!(out.firstOpenAt > 0)) out.firstOpenAt = Date.now();
  if ((data.wv ?? 1) < 3) oneOfEach(out);
  // fleet-wide storage goes to the ship; each drone keeps the weapon it has on
  if ((data.wv ?? 1) < 4) out.stored = [{ ...(out.weapons ?? {}) }, {}, {}];
  delete out.weapons;
  if ((data.ev ?? 1) < ECON) rescale(out);
  return out;
}

// Brings a save on coin scale 1 to today's: every coin amount keeps what it can buy, and Laser
// Power gains the levels that keep the fleet's pace against tougher asteroids.
function rescale(s: SaveData) {
  const sector = Math.max(s.maxSector, s.sector);
  const k = coinScale(sector, s.levels.cargo);
  s.coinNote = sector > 1;
  s.credits *= k;
  s.totalEarned *= k;
  if (s.pendingOffline) s.pendingOffline *= k;
  if (s.pendingRaided) s.pendingRaided *= k;
  s.cc.stolen *= k;
  s.cc.log = s.cc.log.map((n) => (n.took ? { ...n, took: n.took * k } : n));
  s.cc.crates = s.cc.crates.map((z) => (z.kind === 'coins' ? { ...z, n: tidyPrice(z.n * k) } : z));
  s.levels.power = Math.min(priceLevelCap(UPGRADES[0]), s.levels.power + powerTopUp(sector));
}

// Saves from when weapons merged could hold several of one weapon. Each weapon keeps its best
// copy (equipped where it was), and every other copy comes back as the parts that build it.
function oneOfEach(s: SaveData) {
  const all: { code: number; slot: number }[] = [];
  for (const [c, n] of Object.entries(s.weapons ?? {})) for (let k = 0; k < n; k++) all.push({ code: Number(c), slot: -1 });
  s.slots.forEach((c, i) => { if (c !== null) all.push({ code: c, slot: i }); });
  all.sort((a, b) => wTier(b.code) - wTier(a.code) || b.slot - a.slot);
  const kept = new Set<number>();
  s.weapons = {};
  const slots: SaveData['slots'] = [null, null, null];
  for (const w of all) {
    const type = wType(w.code);
    if (kept.has(type)) {
      const r = WEAPON_TYPES[type].rarity;
      s.parts[r] = (s.parts[r] ?? 0) + weaponPartCost(type);
      continue;
    }
    kept.add(type);
    if (w.slot >= 0) slots[w.slot] = w.code;
    else s.weapons[w.code] = 1;
  }
  s.slots = slots;
  if (s.slots[0] === null || s.settings.autoEquip) {
    const pool = Object.keys(s.weapons).map(Number);
    for (let i = 0; i < 3; i++) if (s.slots[i] === null && i <= s.drones && pool.length) {
      pool.sort((a, b) => wTier(b) - wTier(a));
      const c = pool.shift()!;
      delete s.weapons[c];
      s.slots[i] = c;
    }
  }
}

// Pilot ids that were renamed: every key or value in the save equal to an old id is switched
// to the new one (owned pilots, the chosen pilot, story progress, colony homes and so on).
const RENAMED_PILOTS: Record<string, string> = { mora: 'mason' };
function renameIds(v: unknown): unknown {
  if (typeof v === 'string') return RENAMED_PILOTS[v] ?? v;
  if (Array.isArray(v)) return v.map(renameIds);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) out[RENAMED_PILOTS[k] ?? k] = renameIds(x);
    return out;
  }
  return v;
}

// The soundtrack as song ids: a save that counted along NUMBERED_SONGS has its last song and
// the songs it heard turned into ids.
function songsById(st?: Partial<Settings> | { song?: unknown; songsHeard?: unknown }) {
  const song = st?.song;
  const heard = st?.songsHeard;
  return {
    song: typeof song === 'number' ? NUMBERED_SONGS[song] ?? '' : typeof song === 'string' ? song : '',
    songsHeard: typeof heard === 'number' ? NUMBERED_SONGS.slice(0, Math.max(0, heard)) : Array.isArray(heard) ? heard.filter((x) => typeof x === 'string') : [],
  };
}

function normalizeSaveData(raw: Partial<SaveData>): SaveData {
  // names the player typed are left as they are
  const data = { ...(renameIds(raw) as Partial<SaveData>), droneNames: raw.droneNames };
  const base = freshSave();
  const { droneSkins: _old, charts: _c, relocations: _r, ...rest } = data as Partial<SaveData> & { droneSkins?: string[]; charts?: number; relocations?: number };
  return {
    ...base,
    ...rest,
    // a level past an upgrade's cap comes down to it
    levels: { ...base.levels, ...Object.fromEntries(UPGRADES.map((u) => [u.id, Math.min(upgradeCap(u.id), data.levels?.[u.id] ?? 0)])) },
    settings: { ...base.settings, ...data.settings, ...songsById(data.settings) },
    owned: {
      ship: (data.owned?.ship ?? base.owned.ship).filter((id) => SHIP_SKINS.some((k) => k.id === id)),
      drone: data.owned?.drone ?? base.owned.drone,
      pilot: data.owned?.pilot ?? base.owned.pilot,
    },
    weapons: (data.wv ?? 1) < 2 ? oldWeapons(data.weapons) : { ...(data.weapons ?? {}) },
    // A retired ship skin falls back to the free starter ship.
    shipSkin: SHIP_SKINS.some((k) => k.id === data.shipSkin) ? data.shipSkin! : base.shipSkin,
    slots: ([0, 1, 2].map((i) => (data.slots ?? base.slots)[i] ?? null) as SaveData['slots']).map((t) => (t !== null && (data.wv ?? 1) < 2 ? oldCode(t) : t)) as SaveData['slots'],
    stored: [0, 1, 2].map((h) => ({ ...(data.stored?.[h] ?? {}) })) as SaveData['stored'],
    wv: 4,
    bv: 2,
    ev: ECON,
    // a best bonus kept from before percentages added up starts again from the one flown with now
    peakBonus: (data.bv ?? 1) < 2 ? undefined : data.peakBonus,
    droneSkin: data.droneSkin ?? bestOf(_old) ?? base.droneSkin,
    droneNames: [cleanName(data.droneNames?.[0]), cleanName(data.droneNames?.[1])],
    home: normalizeHome(data.home),
    mults: { ...base.mults, ...data.mults },
    parts: generalParts(data.parts),
    scout: { ...base.scout, ...data.scout },
    // nothing lies past the final sector
    sector: Math.min(data.sector ?? 1, BALANCE.finalSector),
    bestSector: Math.min(data.bestSector ?? 1, BALANCE.finalSector),
    maxSector: Math.min(Math.max(data.maxSector ?? 1, data.bestSector ?? 1), BALANCE.finalSector),
    finished: !!data.finished || (data.sector ?? 1) > BALANCE.finalSector,
    // a region the save can't have reached yet falls back to the Belt
    region: openRegion(data),
    rv: 2,
    daily: { ...base.daily, ...data.daily },
    freeCrystals: { ...base.freeCrystals, ...data.freeCrystals },
    legendaryAt: data.legendaryAt ?? 0,
    purchases: { ...data.purchases },
    seen: [...(data.seen ?? [])],
    cc: { ...base.cc, ...data.cc, tracks: { ...base.cc.tracks, ...data.cc?.tracks }, hits: [...(data.cc?.hits ?? [])], log: [...(data.cc?.log ?? [])], orders: { ...base.cc.orders, ...data.cc?.orders }, tactic: isTactic(data.cc?.tactic) ? data.cc.tactic : base.cc.tactic, medals: { ...base.cc.medals, ...data.cc?.medals },
      crates: Array.isArray(data.cc?.crates) ? data.cc.crates.filter(isCrate) : [], bounties: Array.isArray(data.cc?.bounties) ? data.cc.bounties.filter((w: unknown) => typeof w === 'string').slice(-8) : [],
      name: savedColonyName(data.cc?.name) },
  };
}

// A saved drone name is kept unless it holds a rude word.
const cleanName = (n: unknown) => (typeof n === 'string' && !rudeName(n) ? n : '');
// A saved colony name is cut to a name's length, and dropped if it holds a rude word.
function savedColonyName(n: unknown): string {
  const name = typeof n === 'string' ? n.slice(0, COMMAND.nameMax).trim() : '';
  return rudeName(name) ? '' : name;
}

// Saves from before the fourteen weapons held bare ranks: each keeps its rank (and damage) as
// the first weapon of that rank's rarity.
const FIRST_OF_RARITY = [0, 5, 9, 12];
function oldCode(tier: number): number {
  return wCode(FIRST_OF_RARITY[Math.min(3, Math.floor(tier / MARKS))], tier);
}
function oldWeapons(w?: Record<number, number>): Record<number, number> {
  const out: Record<number, number> = {};
  for (const [t, n] of Object.entries(w ?? {})) out[oldCode(Number(t))] = (out[oldCode(Number(t))] ?? 0) + n;
  return out;
}

// Parts on hand, by rarity. Any other id in an older save counts as Legendary Parts.
function generalParts(p?: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [id, n] of Object.entries(p ?? {})) {
    const key = ['common', 'rare', 'epic', 'legendary'].includes(id) ? id : 'legendary';
    out[key] = (out[key] ?? 0) + n;
  }
  return out;
}

function normalizeHome(h?: Partial<HomeData>): HomeData {
  const base = freshHome();
  if (!h) return base;
  const { plots: oneByOne, ...kept } = (h.upgrades ?? {}) as Partial<GreenhouseUpgrades> & { plots?: number };
  const upgrades = { ...base.upgrades, ...kept };
  // saves from when plots were bought one at a time round up to the next full set
  if (kept.plotSets === undefined && oneByOne !== undefined) {
    const had = Math.max(h.plots?.length ?? 0, 4 + oneByOne);
    upgrades.plotSets = Math.ceil(had / GREENHOUSE.plotStep) - 1;
  }
  upgrades.plotSets = Math.max(0, Math.min(GREENHOUSE.plotSets.length, Math.floor(upgrades.plotSets) || 0));
  const plots = Array.from({ length: base.plots.length + upgrades.plotSets * GREENHOUSE.plotStep }, (_, i) => ({ crop: null, at: 0, water: 0, ...(h.plots?.[i] ?? {}) }));
  return {
    ...base, ...h, plots, upgrades,
    crops: { ...h.crops }, grown: { ...h.grown }, requests: { ...h.requests }, friends: { ...h.friends },
    stamps: { ...h.stamps }, stories: { ...h.stories },
    market: { ...base.market, ...h.market }, boosts: { ...base.boosts, ...h.boosts },
  };
}

export interface Shooter {
  index: number;
  weapon: number;
  fx: WeaponEffects;
  boltDamage: number;
  bolts: number;
  rate: number;
  method: FireMethod;
}

// A weapon's average hit against ordinary asteroids (for estimates: crits on average, the
// common/normal multipliers, no weak spot).
// A ship's or drone's own damage or fire rate bonus: its skin's percent and its weapon's perk
// or drawback added together (a +20% skin with a +25% weapon is +45%), never multiplied.
function craftBonus(skinPercent: number, weapon = 1): number {
  return Math.max(0.05, 1 + skinPercent / 100 + (weapon - 1));
}

function averageHit(fx: WeaponEffects, boss = false): number {
  const crit = fx.crit ? 1 + fx.crit[0] * (fx.crit[1] - 1) : 1;
  return crit * finisherGain(fx) * (boss ? (fx.boss ?? 1) * (fx.rare ?? 1) : (fx.normal ?? 1) * (fx.common ?? 1));
}

export class Game {
  s: SaveData;
  asteroid: Asteroid | null = null;
  respawnIn = 0;
  arriveLeft = 0;
  bossLeft = 0;
  // how long this giant fight lasts in all, Time Sparks included (seconds)
  private bossTotal = 0;
  // Set by the renderer each frame: whether the fleet is lined up on the weak spot.
  weakAligned = false;
  // each drone lined up on the weak spot by itself (index 1 and 2), set by the renderer; a drone
  // also hits the spot whenever the ship is lined up
  weakBy = [false, false, false];
  // The fleet far outguns this asteroid, so asteroids come in faster (BLITZ).
  blitz = false;
  // Eon Laser hold: boosted while held, then a short pause after letting go.
  laserHeld = false;
  private laserPause = 0;
  // how long the current hold has lasted, in seconds
  private heldFor = 0;
  // Damage past the last break, carried into the next asteroid by the Nova Cannon.
  private overkill = 0;
  // Developer panel switches (prototype only, never saved).
  dev = { invincible: false, freezeGiant: false, alwaysWeak: false, nextTier: null as number | null, nextGolden: false };
  // the giant's health at which its weak spot moves next (-1: it doesn't move)
  private weakMoveAt = -1;
  // per shooter: the Singularity Surge's built-up damage and Time Sparks used on this giant
  private surge = [0, 0, 0];
  private sparks = [0, 0, 0];
  // whether the last hitMult rolled a crit
  private crit = false;
  // seconds until a giant's weak spot moves anyway, if it hasn't lost a share of health by then
  private weakMoveIn = Infinity;
  // the health and seconds the current spot was given before it moves (for weakSpent)
  private weakSpan = { hp: 0, sec: 0 };
  // Seconds until each gun's next shot. They start a little apart so the fleet doesn't fire in
  // unison, and carry over from one asteroid to the next.
  private fireIn = [...FIRE_STAGGER];
  private beamIn = [0, 0, 0];
  // When each gun last fired (a running count), so the one that waited longest goes first
  private firedAt = [0, 0, 0];
  private shotCount = 0;
  // Eco mode: damage each gun has earned since its last slow shot, frame by frame, with the
  // weak spot and bonuses as they were at that moment. The shot delivers exactly this.
  private ecoBank = [0, 0, 0];
  private wasEco = false;
  private bossWarned = false;
  // taps fire at most one every 1000/maxTapsPerSecond ms; quicker ones wait their turn in a
  // short queue (tapQueue long) instead of being dropped
  private nextTapAt = 0;
  private queuedTaps = 0;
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
  def(id: UpgradeId) {
    return UPGRADES.find((u) => u.id === id)!;
  }

  powerMult(level = this.s.levels.power): number {
    return upgradeEffect(this.def('power'), level);
  }

  upgradeRate(level = this.s.levels.rate): number {
    return Math.min(BALANCE.maxRate, BALANCE.shipBaseRate * Math.pow(this.def('rate').effect, level));
  }

  cargoMult(level = this.s.levels.cargo): number {
    return Math.pow(this.def('cargo').effect, level);
  }

  pilotDef() {
    return PILOTS.find((p) => p.id === this.s.pilot) ?? PILOTS[0];
  }

  shipSkinDef() {
    return SHIP_SKINS.find((k) => k.id === this.s.shipSkin) ?? SHIP_SKINS[0];
  }

  droneSkinDef() {
    return DRONE_SKINS.find((k) => k.id === this.s.droneSkin) ?? DRONE_SKINS[0];
  }

  // The boost of a kind right now: the stronger of a meal boost and a Shop multiplier (they
  // never stack), or 1 when neither is running.
  boost(kind: BoostKind, now = Date.now()): number {
    const meal = this.s.home.boosts[kind] > now ? 1 + BOOSTS[kind].bonus : 1;
    const shop = this.s.mults[kind] > now ? MULTIPLIERS[kind].mult : 1;
    return Math.max(meal, shop);
  }

  // Where a meal boost's own time starts: after a running Shop multiplier of the same kind, which
  // is always at least as strong, so meal time is never spent underneath it.
  mealStart(kind: BoostKind, now = Date.now()): number {
    return Math.max(now, this.s.mults[kind]);
  }

  // Time left on a Shop multiplier, in milliseconds.
  multLeft(kind: BoostKind, now = Date.now()): number {
    return Math.max(0, this.s.mults[kind] - now);
  }

  // Whether another lot of a multiplier fits under MULTIPLIER_MAX_HOURS. Only bought time counts:
  // a meal boost the bought time waits behind is left out.
  multRoom(kind: BoostKind, now = Date.now()): boolean {
    const meal = 1 + BOOSTS[kind].bonus >= MULTIPLIERS[kind].mult ? this.s.home.boosts[kind] : 0;
    const banked = Math.max(0, this.s.mults[kind] - Math.max(now, meal));
    return banked + MULTIPLIERS[kind].minutes * 60e3 <= MULTIPLIER_MAX_HOURS * 3600e3;
  }

  // Where newly bought time would start: after what's banked, and after an equal or stronger
  // meal boost of the same kind (see MULTIPLIERS).
  private multEnd(kind: BoostKind, now: number): number {
    const meal = 1 + BOOSTS[kind].bonus >= MULTIPLIERS[kind].mult ? this.s.home.boosts[kind] : 0;
    return Math.max(now, this.s.mults[kind], meal);
  }

  // Buys one lot of a multiplier with Eon Crystals. Returns false when short or full.
  buyMultiplier(kind: BoostKind, now = Date.now()): boolean {
    const m = MULTIPLIERS[kind];
    if (this.s.crystals < m.crystals || !this.multRoom(kind, now)) return false;
    this.s.crystals -= m.crystals;
    this.s.mults[kind] = this.multEnd(kind, now) + m.minutes * 60e3;
    this.emit({ kind: 'multiplier', boost: kind, crystals: m.crystals });
    return true;
  }

  // Journey Stars: damage and credits multiply by JOURNEY.perStar for each one.
  starMult(): number {
    if (!JOURNEY.on) return 1;
    return Math.pow(JOURNEY.perStar, Math.min(this.s.stars, JOURNEY.maxStars));
  }

  creditMult(cargoLevel = this.s.levels.cargo): number {
    return this.starMult() * this.cargoMult(cargoLevel) * this.flightBonus();
  }

  // The pilot and region part of the coin bonus. Percent bonuses add up, they never multiply.
  private flightBonus(): number {
    return 1 + this.pilotDef().credits / 100 + regionCredits(this.s.region);
  }

  // What the fleet's coin weapons are worth on top of the pilot and region bonus: their
  // percentages join the same sum, so +20% from weapons beside +85% from a pilot and a region
  // makes +105% in all.
  weaponCoins(): number {
    const flight = this.flightBonus();
    return (flight + this.perks().credits - 1) / flight;
  }

  // What prices scale with: the coin bonus, but with the pilot and region part held at the best
  // ever flown with, so switching to a weaker pilot or region never makes anything cheaper.
  priceMult(): number {
    const now = this.flightBonus();
    if (now > (this.s.peakBonus ?? 0)) this.s.peakBonus = now;
    return this.starMult() * this.cargoMult() * this.s.peakBonus!;
  }

  // Everything that fires: the ship, then each unlocked drone with a weapon.
  // `boosted` includes running meal boosts; offline earnings leave them out.
  shooters(levels: Partial<Record<UpgradeId, number>> = {}, boosted = true): Shooter[] {
    const power = this.powerMult(levels.power) * this.starMult() * (boosted ? this.boost('damage') : 1);
    const rate = this.upgradeRate(levels.rate) * (boosted ? this.boost('rate') : 1);
    const list: Shooter[] = [];
    for (let i = 0; i < 3; i++) {
      if (i > 0 && i > this.s.drones) break;
      const weapon = this.s.slots[i];
      if (weapon === null) continue;
      const skin = i === 0 ? this.shipSkinDef() : this.droneSkinDef();
      const m = FIRE_METHODS[skin.method];
      const fx = wDef(weapon).fx;
      list.push({
        index: i,
        weapon,
        fx,
        boltDamage: weaponDamage(weapon) * power * craftBonus(skin.damage, fx.dmg) * m.perBolt,
        bolts: m.bolts,
        rate: rate * craftBonus(skin.rate, fx.rate),
        method: skin.method,
      });
    }
    return list;
  }

  // Damage a second weapon `code` would do on ship `i` (0 the ship, 1 and 2 the drones), with
  // that ship's skin, the upgrades and running boosts: what the Hangar's weapon card shows.
  // `boss`: against a giant.
  weaponDps(code: number, i: number, boss = false): number {
    const power = this.powerMult() * this.starMult() * this.boost('damage');
    const skin = i === 0 ? this.shipSkinDef() : this.droneSkinDef();
    const m = FIRE_METHODS[skin.method];
    const fx = wDef(code).fx;
    const bolt = weaponDamage(code) * power * craftBonus(skin.damage, fx.dmg) * m.perBolt;
    const rate = this.upgradeRate() * this.boost('rate') * craftBonus(skin.rate, fx.rate);
    return bolt * Math.max(1, m.bolts) * rate * averageHit(fx, boss);
  }

  // What one volley of weapon `code` does on ship or drone `i`, everything on that craft counted:
  // the Laser upgrade, journey stars, running boosts, its skin and fire mode, and the weapon's
  // own perks and drawbacks (crits at their average, against ordinary asteroids).
  weaponVolley(code: number, i: number): number {
    const power = this.powerMult() * this.starMult() * this.boost('damage');
    const skin = i === 0 ? this.shipSkinDef() : this.droneSkinDef();
    const m = FIRE_METHODS[skin.method];
    const fx = wDef(code).fx;
    return weaponDamage(code) * power * craftBonus(skin.damage, fx.dmg) * m.perBolt * Math.max(1, m.bolts) * averageHit(fx);
  }

  // `boss`: against a giant, where boss-hunting weapons count.
  dps(levels: Partial<Record<UpgradeId, number>> = {}, boosted = true, boss = false): number {
    return this.shooters(levels, boosted).reduce((sum, sh) => sum + sh.boltDamage * Math.max(1, sh.bolts) * sh.rate * averageHit(sh.fx, boss), 0);
  }

  // Damage a second from each ship in the fleet (ship first, then drones) and the total,
  // with boosts and weapon perks counted, as the Hangar shows it.
  fleetDamage(): { total: number; parts: { index: number; dps: number }[] } {
    const parts = this.shooters().map((sh) => ({ index: sh.index, dps: sh.boltDamage * Math.max(1, sh.bolts) * sh.rate * averageHit(sh.fx) }));
    return { total: parts.reduce((a, p) => a + p.dps, 0), parts };
  }

  // Damage one ship volley does (what the Laser card shows).
  shipVolley(levels: Partial<Record<UpgradeId, number>> = {}): number {
    const sh = this.shooters(levels).find((x) => x.index === 0);
    return sh ? sh.boltDamage * Math.max(1, sh.bolts) : 0;
  }

  shipRate(levels: Partial<Record<UpgradeId, number>> = {}): number {
    const w = this.s.slots[0];
    return this.upgradeRate(levels.rate) * craftBonus(this.shipSkinDef().rate, w === null ? 1 : wDef(w).fx.rate);
  }

  // Fleet perks from the equipped weapons, added up across the ship and drones: two +20% coin
  // weapons give +40%, two 10-second giant perks give 20 seconds. `overkill` counts Nova Cannons.
  // `lode` multiplies the chance of Rare and better asteroids, `comets` the comet pace, and `lock`
  // counts Gravity Locks.
  perks() {
    const out = { credits: 1, parts: 1, partUp: 0, bossTime: 0, offline: 1, overkill: 0, lode: 1, comets: 1, lock: 0 };
    for (let i = 0; i <= Math.min(2, this.s.drones); i++) {
      const w = this.s.slots[i];
      if (w === null) continue;
      const fx = wDef(w).fx;
      out.credits += (fx.credits ?? 1) - 1;
      out.parts += (fx.parts ?? 1) - 1;
      out.bossTime += fx.bossTime ?? 0;
      out.offline += (fx.offline ?? 1) - 1;
      out.partUp += fx.partUp ?? 0;
      out.lode += fx.lode ?? 0;
      out.comets += fx.comets ?? 0;
      if (fx.lock) out.lock++;
      if (fx.overkill) out.overkill++;
    }
    return out;
  }

  // One hit's multiplier from shooter `i`'s weapon: the weak spot, the target, the Finisher, the
  // Singularity Surge and crits. `mean` counts a critical hit's average worth instead of rolling
  // for it (Eco mode's bank). Whether the hit was a crit is left in `crit`.
  private hitMult(fx: WeaponEffects, weak: boolean, i: number, mean = false): number {
    const a = this.asteroid;
    let m = weak ? 1 + (WEAK_SPOT.damageMult - 1) * (fx.weak ?? 1) : 1;
    this.crit = false;
    if (a) {
      m *= a.boss ? fx.boss ?? 1 : fx.normal ?? 1;
      // giants count as Rare and better
      m *= a.tier > 0 || a.boss ? fx.rare ?? 1 : fx.common ?? 1;
      if (fx.finisher && a.hp <= a.maxHp * FINISHER.below) m *= FINISHER.mult;
      if (fx.surge && a.boss) m *= 1 + this.surge[i];
    }
    if (fx.crit) {
      if (mean) m *= 1 + fx.crit[0] * (fx.crit[1] - 1);
      else if (Math.random() < fx.crit[0]) { m *= fx.crit[1]; this.crit = true; }
    }
    return m;
  }

  // After shooter `sh` lands a hit on a giant worth `shots` ordinary shots (a beam tick or an
  // eco shot counts for its share): the Singularity Surge builds and the Time Spark may add time.
  private afterHit(sh: Shooter, shots: number) {
    const a = this.asteroid;
    if (!a?.boss || shots <= 0) return;
    const i = sh.index;
    if (sh.fx.surge && this.surge[i] < SURGE.max) {
      this.surge[i] = Math.min(SURGE.max, this.surge[i] + SURGE.perShot * shots);
      if (this.surge[i] >= SURGE.max) this.emit({ kind: 'perkCue', text: 'Surge Max', said: `Singularity Surge at full power: plus ${Math.round(SURGE.max * 100)}% damage.` });
    }
    if (sh.fx.spark && this.sparks[i] < SPARK.perGiant && Math.random() < 1 - Math.pow(1 - SPARK.chance, shots)) {
      this.sparks[i]++;
      this.bossLeft += SPARK.seconds;
      this.bossTotal += SPARK.seconds;
      this.emit({ kind: 'perkCue', text: `+${SPARK.seconds}s`, said: `Time Spark: plus ${SPARK.seconds} seconds.` });
    }
  }

  levelCap(id: UpgradeId): number {
    return upgradeCap(id);
  }

  inBoss(): boolean {
    return !!this.asteroid?.boss;
  }

  // Average credits per second against the current sector, counting rarer tiers by their odds.
  // Credits per second the fleet makes by itself on this sector, giants included: ten
  // asteroids, then the giant. A giant the fleet can't break in time costs the whole timer
  // for nothing when giants are retried automatically; with retries off the fleet just mines.
  incomePerSecond(boosted = true): number {
    const dps = this.dps({}, boosted);
    if (dps <= 0) return 0;
    const hp = this.sectorHp(false, boosted);
    const mult = this.creditMult() * (boosted ? this.boost('credits') : 1) * this.weaponCoins();
    const reward = asteroidReward(this.s.sector, false) * mult;
    const gap = BALANCE.respawnSeconds + BALANCE.openFireSeconds;
    let time = 0;
    let pay = 0;
    for (let i = 0; i < TIERS.length; i++) {
      const t = TIERS[i];
      const p = tierChance(i, this.s.sector) / 100;
      time += p * ((hp * t.hpMult) / dps + gap);
      pay += p * reward * t.rewardMult;
    }
    const retries = this.s.settings.autoBoss;
    if (this.isFinished() || (this.s.bossFailed && !retries)) return pay / time;
    const n = BALANCE.asteroidsPerSector;
    const giantTime = this.sectorHp(true, boosted) / this.dps({}, boosted, true);
    // the timer starts once the giant has arrived, a moment after the fleet opens fire
    const limit = BALANCE.bossSeconds + this.perks().bossTime + BALANCE.arriveSeconds - BALANCE.openFireSeconds;
    if (giantTime <= limit) return (n * pay + asteroidReward(this.s.sector, true) * mult) / (n * time + gap + giantTime);
    if (!retries) return pay / time;
    return (n * pay) / (n * time + gap + limit);
  }

  // ---- simulation
  update(dt: number) {
    this.releaseTap();
    if (this.laserHeld) this.heldFor += dt;
    // runs down between asteroids too, so a pause never holds up the next one
    if (this.laserPause > 0) this.laserPause -= dt;
    if (this.inBoss() && this.arriveLeft <= 0) {
      if (!this.dev.freezeGiant) this.bossLeft -= dt;
      if (!this.bossWarned && this.bossLeft <= 10) {
        this.bossWarned = true;
        this.emit({ kind: 'bossWarn', seconds: 10 });
      }
      if (this.bossLeft <= 0) {
        // damage banked in eco mode lands before time runs out, so it never costs a fight
        for (const sh of this.shooters()) if (this.ecoBank[sh.index] > 0) this.ecoShot(sh.index, sh.bolts, this.weakAligned || this.weakBy[sh.index] || this.dev.alwaysWeak);
        if (!this.asteroid || !this.inBoss()) return;
        this.s.bossFailed = true;
        this.s.kills = 0;
        // close when the fleet's pace through this fight would have finished it in a moment more
        const a = this.asteroid;
        const pace = a ? (a.maxHp - a.hp) / Math.max(1, this.bossTotal) : 0;
        this.emit({ kind: 'bossFail', close: !!a && a.hp <= pace * BALANCE.closeCallSeconds });
        this.asteroid = null;
        this.respawnIn = BALANCE.bossEscapeSeconds;
        return;
      }
    }

    const pace = this.blitz ? (BALANCE.respawnSeconds + BALANCE.openFireSeconds) / BLITZ.cycle : 1;
    if (!this.asteroid) {
      this.respawnIn -= dt * pace;
      if (this.respawnIn <= 0) this.spawn(this.shouldStartBoss());
      return;
    }

    if (this.arriveLeft > 0) {
      this.arriveLeft -= dt * pace;
      // Every ship opens fire as soon as the asteroid is on screen, while it is still drifting in.
      if (this.tooFar()) return;
    }

    // a giant's weak spot moves once it loses a share of its health, or after moveSeconds if it
    // hasn't by then; either way both start over from that moment
    if (this.asteroid.boss) this.weakMoveIn -= dt;
    if ((this.weakMoveAt > 0 && this.asteroid.hp <= this.weakMoveAt) || this.weakMoveIn <= 0) {
      const hold = this.weakHold();
      this.asteroid.weakAngle = randomWeakAngle(this.asteroid.weakAngle);
      this.weakMoveAt = this.asteroid.hp - this.asteroid.maxHp * WEAK_SPOT.moveEvery * hold;
      this.weakMoveIn = WEAK_SPOT.moveSeconds * hold;
      this.weakSpan = { hp: this.asteroid.maxHp * WEAK_SPOT.moveEvery * hold, sec: this.weakMoveIn };
    }
    const weakOf = (i: number) => this.weakAligned || this.weakBy[i] || this.dev.alwaysWeak;

    const guns: Shooter[] = [];
    for (const sh of this.shooters()) {
      if (!this.asteroid) break;
      if (sh.method === 'laser') {
        // A beam hits in small, fast ticks instead of separate shots.
        // Holding boosts every Eon Laser in the fleet; letting go of a real hold pauses them all briefly.
        const held = this.laserHeld;
        if (this.laserPause > 0) {
          this.beamIn[sh.index] = 0;
          continue;
        }
        this.beamIn[sh.index] -= dt;
        const ticks = this.laserTicks();
        const tick = 1 / ticks;
        const perSecond = sh.boltDamage * sh.rate + (held ? sh.boltDamage * LASER_HOLD.boostPerSecond : 0);
        const dmg = perSecond / ticks;
        while (this.beamIn[sh.index] <= 0 && this.asteroid) {
          this.beamIn[sh.index] += tick;
          const weak = weakOf(sh.index);
          const mult = this.hitMult(sh.fx, weak, sh.index);
          const d = held && sh.index === 0 ? (sh.boltDamage * sh.rate + sh.boltDamage * LASER_HOLD.boostPerSecond * (sh.fx.tap ?? 1)) / ticks : dmg;
          this.emit({ kind: 'beam', shooter: sh.index, damage: d * mult, weak, tap: held });
          this.afterHit(sh, sh.rate / ticks);
          this.damageAsteroid(d * mult);
        }
        continue;
      }
      const i = sh.index;
      const weak = weakOf(i);
      // A normal shot pays for the gap after it; an eco shot pays for the time before it. When
      // eco mode turns on, the gap the last normal shot already paid for is taken off the bank,
      // and when it turns off the next normal shot goes at once, so switching never gains or loses.
      if (this.s.settings.eco !== this.wasEco) {
        if (this.s.settings.eco) this.ecoBank[i] -= Math.max(0, this.fireIn[i]) * sh.boltDamage * sh.bolts * sh.rate * this.hitMult(sh.fx, weak, i, true);
        else this.fireIn[i] = 0;
      }
      if (this.s.settings.eco) {
        // eco mode: the gun earns its damage every frame at its real rate and a slow, steady shot
        // delivers what it has earned, so the slow pace never hits harder or sooner
        this.ecoBank[i] += sh.boltDamage * sh.bolts * sh.rate * dt * this.hitMult(sh.fx, weak, i, true);
      }
      this.fireIn[i] -= dt;
      guns.push(sh);
    }
    // Shots due this frame go in the order they fell due; when guns are due together, the one
    // that waited longest fires first, so a fleet that breaks asteroids in one shot takes turns
    // and every gun is seen firing.
    const eco = this.s.settings.eco;
    for (;;) {
      if (!this.asteroid) break;
      let next: Shooter | null = null;
      for (const sh of guns) {
        const f = this.fireIn[sh.index];
        if (f > 0) continue;
        if (!next || f < this.fireIn[next.index] - 1e-6 || (Math.abs(f - this.fireIn[next.index]) <= 1e-6 && this.firedAt[sh.index] < this.firedAt[next.index])) next = sh;
      }
      if (!next) break;
      const i = next.index;
      this.firedAt[i] = ++this.shotCount;
      if (eco) {
        this.fireIn[i] = Math.max(0, this.fireIn[i]) + 1 / Math.min(next.rate, ECO.shotsPerSecond);
        if (this.ecoShot(i, next.bolts, weakOf(i))) this.afterHit(next, next.rate / Math.min(next.rate, ECO.shotsPerSecond));
        continue;
      }
      // anything earned in eco mode rides on the next normal shot
      this.fireIn[i] += 1 / next.rate;
      const weak = weakOf(i);
      const mult = this.hitMult(next.fx, weak, i);
      const total = next.boltDamage * next.bolts * mult + this.ecoBank[i];
      this.ecoBank[i] = 0;
      this.emit({ kind: 'shot', shooter: i, tap: false, damage: total / next.bolts, bolts: next.bolts, weak, split: this.crit && next.fx.split });
      this.afterHit(next, 1);
      this.damageAsteroid(total);
    }
    this.wasEco = this.s.settings.eco;
    if (!this.asteroid) {
      this.fireIn = this.fireIn.map((f) => Math.max(f, 0));
      this.beamIn = this.beamIn.map((f) => Math.max(f, 0));
      this.ecoBank = [0, 0, 0];
    }
  }

  // An eco mode shot: delivers what the gun has banked. False when there was nothing to fire.
  private ecoShot(i: number, bolts: number, weak: boolean): boolean {
    const d = this.ecoBank[i];
    // a bank still paying back an earlier normal shot waits until it's earned something
    if (d <= 0 || !this.asteroid) return false;
    this.ecoBank[i] = 0;
    this.emit({ kind: 'shot', shooter: i, tap: false, damage: d / bolts, bolts, weak });
    this.damageAsteroid(d);
    return true;
  }

  tap(now: number): boolean {
    if (this.tapsOpen() && now >= this.nextTapAt) return this.fireTap(now);
    if (this.queuedTaps >= BALANCE.tapQueue) return false;
    this.queuedTaps++;
    return true;
  }

  // Whether the asteroid is still too far out for the fleet to open fire on.
  private tooFar(): boolean {
    return this.arriveLeft > 0 && BALANCE.arriveSeconds - this.arriveLeft < BALANCE.openFireSeconds;
  }

  private tapsOpen(): boolean {
    return !!this.asteroid && !this.tooFar();
  }

  // fires the next waiting tap once its turn comes
  private releaseTap() {
    if (!this.queuedTaps || !this.tapsOpen()) return;
    const now = performance.now();
    if (now < this.nextTapAt) return;
    this.queuedTaps--;
    this.fireTap(now);
  }

  private fireTap(now: number): boolean {
    this.nextTapAt = Math.max(now, this.nextTapAt) + 1000 / BALANCE.maxTapsPerSecond;
    // A tap fires one extra volley the way the ship's skin fires, from every barrel.
    const ship = this.shooters().find((x) => x.index === 0);
    const weak = (this.weakAligned || this.dev.alwaysWeak) && this.arriveLeft <= 0;
    if (!ship) {
      const dmg = BALANCE.shipBaseDamage * (weak ? WEAK_SPOT.damageMult : 1);
      this.emit({ kind: 'shot', shooter: 0, tap: true, damage: dmg, bolts: 1, weak });
      this.damageAsteroid(dmg);
      return true;
    }
    // The Eon Laser is held instead (see setLaserHold).
    if (ship.method === 'laser') return false;
    const per = ship.boltDamage * this.hitMult(ship.fx, weak, 0) * (ship.fx.tap ?? 1);
    this.emit({ kind: 'shot', shooter: 0, tap: true, damage: per, bolts: ship.bolts, weak, split: this.crit && ship.fx.split });
    this.afterHit(ship, 1);
    this.damageAsteroid(per * ship.bolts);
    return true;
  }

  shipFiresLaser(): boolean {
    return this.shipSkinDef().method === 'laser' && this.s.slots[0] !== null;
  }

  // How many times a second an Eon Laser hits. A running fire rate boost makes it hit that much
  // more often; each hit stays the size it is without the boost.
  laserTicks(): number {
    return LASER_TICKS_PER_SECOND * this.boost('rate');
  }

  // What the Eon Laser sound should be doing right now: silent unless a beam is firing.
  // `heard` says whose lasers may be heard: the ship's (Ship sounds) and the drones' (Drone sounds).
  laserSoundState(heard = { ship: true, drone: true }): 'off' | 'passive' | 'held' {
    const audible = this.shooters().some((x) => x.method === 'laser' && (x.index === 0 ? heard.ship : heard.drone));
    if (!this.asteroid || !audible) return 'off';
    if (this.tooFar()) return 'off';
    // The short pause after letting go doesn't silence the hum; it just eases back to passive.
    return this.laserHeld ? 'held' : 'passive';
  }

  fleetHasLaser(): boolean {
    return this.shooters().some((x) => x.method === 'laser');
  }

  setLaserHold(on: boolean) {
    if (on === this.laserHeld) return;
    this.laserHeld = on;
    // pressing again ends a pause, and a quick tap doesn't start one, so tapping never stops the beams
    this.laserPause = !on && this.heldFor >= LASER_HOLD.pauseSeconds ? LASER_HOLD.pauseSeconds : 0;
    this.heldFor = 0;
  }

  // Calls the giant back at once. Offered only after it has got away, until it is fought again.
  challengeBoss() {
    if (!this.canChallenge()) return;
    this.spawn(true);
  }

  canChallenge(): boolean {
    return !this.inBoss() && this.s.bossFailed;
  }

  // The ship and drone skins given for breaking the final giant, the first time.
  private grantFinishSkins() {
    const names: string[] = [];
    for (const [kind, list] of [['ship', SHIP_SKINS], ['drone', DRONE_SKINS]] as const) {
      for (const k of list) {
        if (k.price.finish && !HIDDEN_SKINS.has(k.id) && !this.s.owned[kind].includes(k.id)) {
          this.s.owned[kind].push(k.id);
          names.push(k.name);
        }
      }
    }
    if (names.length) this.emit({ kind: 'finishSkins', names });
  }

  // Journey Stars a New Journey would give right now (0 before JOURNEY.minSector).
  journeyStarsNow(): number {
    return journeyStars(this.s.bestSector, this.s.finished);
  }

  // Start again from sector 1 for Journey Stars. Credits, upgrade levels, sectors and crate prices
  // start over; everything else stays.
  newJourney(): boolean {
    if (!JOURNEY.on) return false;
    const stars = this.journeyStarsNow();
    if (stars <= 0) return false;
    const s = this.s;
    s.stars += stars;
    s.credits = 0;
    s.levels = { power: 0, rate: 0, cargo: 0 };
    s.sector = 1;
    s.bestSector = 1;
    s.kills = 0;
    s.bossFailed = false;
    s.finished = false;
    s.cratesBought = 0;
    this.overkill = 0;
    this.asteroid = null;
    this.respawnIn = 0.5;
    this.emit({ kind: 'journey', stars, total: s.stars });
    return true;
  }

  // The last sector's giant is broken and nothing lies beyond.
  isFinished(): boolean {
    return this.s.finished && this.s.sector >= BALANCE.finalSector;
  }

  private shouldStartBoss(): boolean {
    if (this.s.kills < BALANCE.asteroidsPerSector || this.isFinished()) return false;
    return !this.s.bossFailed || this.s.settings.autoBoss;
  }

  // Health of an asteroid in this sector before its rarity is counted. The final sector's are
  // never under BALANCE.finalVolleys volleys of the fleet as it flies now.
  private sectorHp(boss: boolean, boosted = true): number {
    const hp = asteroidHp(this.s.sector, boss);
    if (this.s.sector < BALANCE.finalSector) return hp;
    const volley = this.shooters({}, boosted).reduce((sum, sh) => sum + sh.boltDamage * Math.max(1, sh.bolts), 0);
    return Math.max(hp, volley * BALANCE.finalVolleys * (boss ? BALANCE.bossHpMult : 1));
  }

  private spawn(boss: boolean) {
    let tier = boss ? 0 : rollTier(this.s.sector, undefined, this.perks().lode);
    if (tier === 3) {
      const now = Date.now();
      if (this.legendaryReady(now)) this.s.legendaryAt = now;
      else tier = 2;
    }
    if (!boss && this.dev.nextTier !== null) {
      tier = this.dev.nextTier;
      this.dev.nextTier = null;
    }
    const sector = this.s.sector;
    const mark = boss ? landmarkAt(sector) : null;
    const golden = boss && !mark && ((sector >= GOLDEN.from && Math.random() < GOLDEN.chance && this.crystalRoom() >= GOLDEN.crystals) || this.dev.nextGolden);
    if (boss) this.dev.nextGolden = false;
    const maxHp = Math.ceil(this.sectorHp(boss) * TIERS[tier].hpMult);
    // Nova Cannon: damage past the last break lands on this one (never breaking it outright)
    const carried = Math.min(this.overkill, maxHp * NOVA.carryMax);
    this.overkill = 0;
    this.asteroid = {
      hp: maxHp - carried,
      maxHp,
      boss,
      type: typeForSector(this.s.sector),
      tier,
      seed: Math.floor(Math.random() * 1e9),
      weakAngle: randomWeakAngle(0),
      landmark: mark?.index,
      golden: golden || undefined,
    };
    this.blitz = this.dps({}, true, boss) * BLITZ.seconds >= maxHp;
    const hold = this.weakHold();
    this.weakMoveAt = boss ? maxHp - carried - maxHp * WEAK_SPOT.moveEvery * hold : -1;
    this.weakMoveIn = boss ? WEAK_SPOT.moveSeconds * hold : Infinity;
    this.weakSpan = { hp: maxHp * WEAK_SPOT.moveEvery * hold, sec: WEAK_SPOT.moveSeconds * hold };
    this.surge = [0, 0, 0];
    this.sparks = [0, 0, 0];
    this.arriveLeft = BALANCE.arriveSeconds;
    this.beamIn = [0, 0, 0];
    this.ecoBank = [0, 0, 0];
    if (boss) {
      const secs = BALANCE.bossSeconds + this.perks().bossTime;
      this.bossLeft = secs;
      this.bossTotal = secs;
      this.bossWarned = false;
      this.emit({ kind: 'bossStart', seconds: secs });
    }
    this.emit({ kind: 'spawn', boss, tier, landmark: mark?.name, golden });
  }

  private damageAsteroid(damage: number) {
    const a = this.asteroid;
    if (!a) return;
    a.hp -= damage;
    if (this.dev.invincible && a.hp < a.maxHp * 0.05) a.hp = a.maxHp;
    if (a.hp > 0) return;

    const t = TIERS[a.tier];
    const perks = this.perks();
    // Nova Cannon: what's left carries on, and what the next asteroid couldn't take pays coins
    let spill = 0;
    if (perks.overkill) {
      this.overkill = -a.hp;
      spill = Math.min(NOVA.cap * perks.overkill, NOVA.perAsteroid * Math.max(0, -a.hp / a.maxHp - NOVA.carryMax));
    }
    const extra = a.golden ? GOLDEN.pay : 1;
    const reward = asteroidReward(this.s.sector, a.boss) * this.creditMult() * t.rewardMult * this.boost('credits') * this.weaponCoins() * extra * (1 + spill);
    this.addCredits(reward);
    if (t.crystals) this.grantFree(t.crystals);
    const crystals = t.crystals;
    this.asteroid = null;
    this.respawnIn = BALANCE.respawnSeconds;
    const close = a.boss && this.bossLeft <= BALANCE.closeCallSeconds;
    this.emit({ kind: 'break', reward, boss: a.boss, type: a.type, tier: a.tier, crystals, close, golden: a.golden });

    if (a.golden) {
      this.grantFree(GOLDEN.crystals);
      this.addPart('legendary', GOLDEN.legendary, 'golden');
      this.emit({ kind: 'golden', parts: GOLDEN.legendary, crystals: GOLDEN.crystals });
    }
    if (a.landmark !== undefined) {
      const final = this.s.sector >= BALANCE.finalSector;
      const r = final ? LANDMARKS.final : LANDMARKS.reward;
      const crystals = this.landmarkFirst() ? r.crystals : 0;
      this.s.crystals += crystals;
      this.addPart('legendary', r.legendary, 'landmark');
      this.emit({ kind: 'landmark', name: LANDMARKS.list[a.landmark].name, crystals, parts: r.legendary, final });
    }
    if (a.boss && this.s.sector >= BALANCE.finalSector) {
      this.s.finishes++;
      this.grantFinishSkins();
      this.s.finished = true;
      this.s.kills = 0;
      this.s.bossFailed = false;
      this.emit({ kind: 'finished' });
      return;
    }
    if (a.boss) {
      const oldType = typeForSector(this.s.sector);
      this.s.sector++;
      this.s.bestSector = Math.max(this.s.bestSector, this.s.sector);
      this.s.maxSector = Math.max(this.s.maxSector, this.s.sector);
      this.s.kills = 0;
      this.s.bossFailed = false;
      const typeIndex = typeForSector(this.s.sector);
      this.emit({ kind: 'sector', sector: this.s.sector, newType: typeIndex !== oldType, typeIndex });
      return;
    }
    if (this.s.kills < BALANCE.asteroidsPerSector) {
      this.s.kills++;
    } else if (this.isFinished()) {
      this.s.kills = 0;
    } else if (this.s.bossFailed && this.s.settings.autoBoss) {
      // After a failed boss, auto mode farms another full sector before retrying.
      this.s.kills = 0;
      this.s.bossFailed = false;
    }
    const drop = this.dropFor(t.id, perks.parts);
    // Refined Salvage: each part may come one rarity better
    let better = 0;
    const up = this.upOne(t.id);
    if (up) for (let k = 0; k < drop; k++) if (Math.random() < perks.partUp) better++;
    if (drop - better) this.addPart(t.id, drop - better, 'drop');
    if (better && up) this.addPart(up, better, 'drop');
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

  // ---- weapons
  cratePrice(): number {
    const pays = asteroidReward(this.s.bestSector, false) * this.priceMult() * CRATES.rewardsPerCrate;
    const base = Math.max(pays, this.incomePerSecond(false) * (this.priceMult() / this.creditMult()) * CRATES.crateSeconds);
    return stepPrice(base * Math.pow(CRATES.priceGrowth, this.s.cratesBought));
  }

  // The best weapon owned on any ship, in storage or equipped (-1 when there are none).
  bestWeaponTier(): number {
    return Math.max(-1, ...this.ownedWeapons().map(wTier));
  }

  // ---- parts and crafting
  // The rarity your progress has reached: your sector's, but no rarer than you can build.
  partRarity(up = 0): Rarity {
    const order = Object.keys(RARITY) as Rarity[];
    const bySector = order.indexOf(tierRarity(Math.min(MAX_WEAPON_TIER, Math.floor((this.s.bestSector - 1) / CRATES.sectorsPerTier))));
    let open = 0;
    while (open < order.length - 1 && this.rarityOpen(order[open + 1])) open++;
    return order[Math.min(bySector + up, open)];
  }

  // One ship's weapons (0 the ship, 1 and 2 the drones): its storage and what it has on.
  hullWeapons(hull: number): number[] {
    const out = Object.entries(this.s.stored[hull] ?? {}).filter(([, n]) => n > 0).map(([c]) => Number(c));
    const on = this.s.slots[hull];
    if (on !== null && on !== undefined) out.push(on);
    return out;
  }

  // Every weapon owned on every ship, in storage or equipped.
  ownedWeapons(): number[] {
    return [0, 1, 2].flatMap((h) => this.hullWeapons(h));
  }

  // The weapon of this type a ship owns (its code), or null. Each ship builds and upgrades its own.
  ownedOf(type: number, hull: number): number | null {
    return this.hullWeapons(hull).find((c) => wType(c) === type) ?? null;
  }

  // Whether any ship in the fleet has built this weapon.
  builtAnywhere(type: number): boolean {
    return this.ownedWeapons().some((c) => wType(c) === type);
  }

  // How many of a rarity's weapons the fleet has built, and how many unlock the next rarity.
  rarityProgress(r: Rarity): { have: number; need: number; of: number } {
    const types = typesOf(r);
    const have = types.filter((t) => this.builtAnywhere(t)).length;
    return { have, need: Math.ceil(types.length * UNLOCK_SHARE), of: types.length };
  }

  // A rarity can be built once half the rarity below is built (or you already own one of it).
  rarityOpen(r: Rarity): boolean {
    const order = Object.keys(RARITY) as Rarity[];
    const i = order.indexOf(r);
    if (i <= 0) return true;
    if (typesOf(r).some((t) => this.builtAnywhere(t))) return true;
    const p = this.rarityProgress(order[i - 1]);
    return p.have >= p.need;
  }

  // ---- weapon upgrades
  // What raising a weapon one mark costs, or null at Mk X.
  weaponUpgradePrice(code: number): number | null {
    const mark = wTier(code) % MARKS;
    if (mark >= MARKS - 1) return null;
    const pay = asteroidReward(this.s.bestSector, false) * this.priceMult();
    return stepPrice(pay * WEAPON_UPGRADE.asteroids[WEAPON_TYPES[wType(code)].rarity] * Math.pow(WEAPON_UPGRADE.markGrowth, mark));
  }

  // The same upgrade paid in parts of the weapon's rarity, at the coin price's worth (PART_WORTH),
  // rounded to a tidy number (roundParts).
  weaponUpgradeParts(code: number): { id: Rarity; n: number } | null {
    const mark = wTier(code) % MARKS;
    if (mark >= MARKS - 1) return null;
    const id = WEAPON_TYPES[wType(code)].rarity;
    return { id, n: roundParts((WEAPON_UPGRADE.asteroids[id] * Math.pow(WEAPON_UPGRADE.markGrowth, mark)) / PART_WORTH) };
  }

  // Raises one ship's weapon (stored or equipped) one mark, paid in coins or in parts. Returns the
  // new code.
  upgradeWeapon(code: number, hull: number, pay: 'coins' | 'parts' = 'coins'): number | null {
    const price = this.weaponUpgradePrice(code);
    const parts = this.weaponUpgradeParts(code);
    if (price === null || parts === null) return null;
    if (pay === 'coins' ? this.s.credits < price : (this.s.parts[parts.id] ?? 0) < parts.n) return null;
    const on = this.s.slots[hull] === code;
    if (!on && (this.s.stored[hull][code] ?? 0) < 1) return null;
    if (pay === 'coins') this.s.credits -= price;
    else this.s.parts[parts.id] -= parts.n;
    if (on) this.s.slots[hull] = code + 1;
    else {
      this.take(hull, code, 1);
      this.s.stored[hull][code + 1] = 1;
    }
    this.emit({ kind: 'wupgrade', tier: code + 1, price: pay === 'coins' ? price : 0, parts: pay === 'parts' ? parts.n : 0 });
    // with Auto-Equip on, a stored weapon upgraded past the equipped one goes on
    this.tidy();
    return code + 1;
  }

  // whether parts of this rarity can turn up by chance yet (PARTS.findFrom)
  canFind(r: Rarity): boolean {
    return this.s.bestSector >= PARTS.findFrom[r];
  }

  // The rarest rarity at or below r that can turn up yet.
  findable(r: Rarity): Rarity {
    const order = Object.keys(RARITY) as Rarity[];
    let i = order.indexOf(r);
    while (i > 0 && !this.canFind(order[i])) i--;
    return order[i];
  }

  // One part from a supply crate, rolled on CRATES.odds.
  rollPart(): string {
    let roll = Math.random() * 100;
    const order = Object.keys(RARITY) as Rarity[];
    let r = order[0];
    for (const k of order) {
      roll -= CRATES.odds[k];
      if (roll < 0) { r = k; break; }
    }
    return this.luckyUp(this.findable(r));
  }

  // The pilot's parts luck plus the region's.
  partLuck(): number {
    return pilotLuck(this.pilotDef()) + regionLuck(this.s.region);
  }

  // How much longer a giant's weak spot holds still: Gravity Lock.
  // How close a giant's weak spot is to moving, 0 (just placed) to 1 (about to move): whichever
  // of its health share or its seconds is further spent. Always 0 on a spot that never moves.
  weakSpent(): number {
    const a = this.asteroid;
    if (!a?.boss || this.weakMoveAt < 0) return 0;
    const byHp = this.weakSpan.hp > 0 ? 1 - (a.hp - this.weakMoveAt) / this.weakSpan.hp : 0;
    const bySec = this.weakSpan.sec > 0 ? 1 - this.weakMoveIn / this.weakSpan.sec : 0;
    return Math.max(0, Math.min(1, Math.max(byHp, bySec)));
  }

  private weakHold(): number {
    return 1 + this.perks().lock * LOCK.per;
  }

  // The next rarity up from `r`, if it can be found yet.
  upOne(r: Rarity): Rarity | null {
    const order = Object.keys(RARITY) as Rarity[];
    const next = order[order.indexOf(r) + 1];
    return next && this.canFind(next) ? next : null;
  }

  // A part has the pilot's parts luck as its chance to come one rarity better.
  luckyUp(r: Rarity): Rarity {
    const order = Object.keys(RARITY) as Rarity[];
    const i = order.indexOf(r);
    return i < order.length - 1 && this.canFind(order[i + 1]) && Math.random() * 100 < this.partLuck() ? order[i + 1] : r;
  }

  // How many parts a broken asteroid drops, always of its own rarity. Rare, Epic and Legendary
  // asteroids drop one every time, with luck as the chance of a second; Common ones drop one 1 in
  // PARTS.commonDropOneIn, luck making that more likely. Part perks (Salvage Ray) multiply the count.
  dropFor(r: Rarity, perk = 1): number {
    const luck = this.partLuck() / 100;
    const n = r === 'common'
      ? (Math.random() * PARTS.commonDropOneIn < 1 + luck ? 1 : 0)
      : 1 + (Math.random() < luck ? 1 : 0);
    return n * perk;
  }

  addPart(id: string, n: number, source: PartSource) {
    this.s.parts[id] = (this.s.parts[id] ?? 0) + n;
    this.emit({ kind: 'part', id, n, source });
  }

  parts(id: string): number {
    return this.s.parts[id] ?? 0;
  }

  // What crafting an item takes: parts of its rarity. Weapons get dearer along their rarity's list
  // (WEAPON_PART_COST); drone skins take half a ship skin's parts.
  weaponRecipe(type: number): { id: string; n: number } {
    return { id: WEAPON_TYPES[type].rarity, n: weaponPartCost(type) };
  }

  skinRecipe(kind: 'ship' | 'drone', rarity: Rarity): { id: string; n: number } {
    return { id: rarity, n: (kind === 'ship' ? SHIP_PART_COST : DRONE_PART_COST)[rarity] };
  }

  // A crafted weapon comes out at Mk I, for the ship it's built on. Null when that ship has it
  // already, the ship isn't unlocked, or its rarity is locked.
  craftTier(type: number, hull: number): number | null {
    const r = WEAPON_TYPES[type].rarity;
    if (hull > this.s.drones || this.ownedOf(type, hull) !== null || !this.rarityOpen(r)) return null;
    return wCode(type, rarityStart(r));
  }

  craftWeapon(type: number, hull: number): number | null {
    const code = this.craftTier(type, hull);
    const r = this.weaponRecipe(type);
    if (code === null || this.parts(r.id) < r.n) return null;
    this.s.parts[r.id] -= r.n;
    this.addWeapon(code, 'craft', hull);
    return code;
  }

  craftSkin(kind: 'ship' | 'drone', id: string, rarity: Rarity): boolean {
    const r = this.skinRecipe(kind, rarity);
    if (this.s.owned[kind].includes(id) || this.parts(r.id) < r.n) return false;
    this.s.parts[r.id] -= r.n;
    this.s.owned[kind].push(id);
    return true;
  }

  // ---- the Depot scout
  dayOf(t: number): number {
    return Math.floor((t - new Date(t).getTimezoneOffset() * 60e3) / 86400e3);
  }

  scoutReadyIn(now = Date.now()): number {
    // a claim time ahead of the clock (it was set wrong) never makes the wait longer than usual
    return Math.max(0, Math.min(this.s.scout.claimedAt, now) + PARTS.scoutHours * 3600e3 - now);
  }

  // The streak the next claim would count: one more if you claimed yesterday (or already today).
  nextStreak(now = Date.now()): number {
    const sc = this.s.scout;
    const day = this.dayOf(now);
    if (sc.day === day) return sc.streak;
    if (sc.day === day - 1) return sc.streak + 1;
    return 1;
  }

  // The scout's odds for the next claim, after the streak's shift.
  scoutOdds(now = Date.now()): Record<Rarity, number> {
    const bonus = Math.min(PARTS.streakMaxDays, this.nextStreak(now)) - 1;
    const out = {} as Record<Rarity, number>;
    for (const r of Object.keys(PARTS.scoutOdds) as Rarity[]) out[r] = PARTS.scoutOdds[r] + PARTS.streakShift[r] * bonus;
    return out;
  }

  // The part Kip is holding once he's back, rolled on the streak's odds the first time it's asked
  // for and kept until claimed. Null while he's still out.
  scoutFind(now = Date.now()): Rarity | null {
    if (!this.colonyOpen() || this.scoutReadyIn(now) > 0) return null;
    if (this.s.scout.found) return this.s.scout.found;
    const odds = this.scoutOdds(now);
    let roll = Math.random() * 100;
    let pick: Rarity = 'common';
    for (const r of ['legendary', 'epic', 'rare', 'common'] as Rarity[]) {
      roll -= odds[r];
      if (roll < 0) { pick = r; break; }
    }
    this.s.scout.found = this.findable(pick);
    return this.s.scout.found;
  }

  claimScout(now = Date.now()): string | null {
    const id = this.scoutFind(now);
    if (!id) return null;
    this.s.scout = { claimedAt: now, day: this.dayOf(now), streak: this.nextStreak(now) };
    this.addPart(id, 1, 'scout');
    return id;
  }

  // A supply crate holds a few parts; returns what was inside.
  buyCrate(): { id: string; n: number }[] | null {
    const price = this.cratePrice();
    if (this.s.credits < price) return null;
    this.s.credits -= price;
    this.s.cratesBought++;
    const [lo, hi] = PARTS.perCrate;
    const n = lo + Math.floor(Math.random() * (hi - lo + 1));
    const got = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const id = this.rollPart();
      got.set(id, (got.get(id) ?? 0) + 1);
    }
    for (const [id, k] of got) this.addPart(id, k, 'crate');
    return [...got].map(([id, k]) => ({ id, n: k }));
  }

  // Each ship owns each weapon once. A weapon that isn't built for a particular ship goes to the
  // first unlocked one without it (the ship, then the drones), or else to the one whose copy is
  // the lowest mark. A ship that has it already keeps the higher mark of the two, and the other
  // copy comes back as the parts that build it.
  addWeapon(tier: number, source: 'crate' | 'drop' | 'craft' | 'shop', hull?: number) {
    const type = wType(tier);
    const ships = [0, 1, 2].filter((h) => h <= this.s.drones);
    const h = hull ?? ships.find((x) => this.ownedOf(type, x) === null)
      ?? ships.reduce((a, b) => (wTier(this.ownedOf(type, b)!) < wTier(this.ownedOf(type, a)!) ? b : a));
    const have = this.ownedOf(type, h);
    if (have !== null) {
      const keep = Math.max(have, tier);
      if (keep !== have) {
        if (this.s.slots[h] === have) this.s.slots[h] = keep;
        else {
          this.take(h, have, 1);
          this.s.stored[h][keep] = 1;
        }
      }
      const r = this.weaponRecipe(type);
      this.s.parts[r.id] = (this.s.parts[r.id] ?? 0) + r.n;
    } else this.s.stored[h][tier] = 1;
    this.emit({ kind: 'weapon', tier, source });
    this.tidy();
  }

  // Applies the auto-equip switch.
  tidy() {
    if (this.s.settings.autoEquip) this.equipBest(true);
    this.emit({ kind: 'loadout' });
  }

  storageCount(): number {
    return this.s.stored.reduce((sum, st) => sum + Object.values(st).reduce((a, b) => a + b, 0), 0);
  }

  private take(hull: number, tier: number, n: number) {
    const st = this.s.stored[hull];
    st[tier] -= n;
    if (st[tier] <= 0) delete st[tier];
  }

  // Puts one of a ship's own weapons on it; whatever was there goes back to its storage.
  equip(slot: number, tier: number | null): boolean {
    if (slot > this.s.drones) return false;
    const st = this.s.stored[slot];
    if (tier !== null && (st[tier] ?? 0) < 1) return false;
    const old = this.s.slots[slot];
    if (old !== null) st[old] = (st[old] ?? 0) + 1;
    if (tier !== null) this.take(slot, tier, 1);
    this.s.slots[slot] = tier;
    this.emit({ kind: 'loadout' });
    return true;
  }

  // Each ship puts on the strongest of its own weapons; among equals, what it has on stays.
  equipBest(quiet = false) {
    for (let i = 0; i <= this.s.drones; i++) {
      const on = this.s.slots[i];
      const best = this.bestInStorage(i);
      if (best !== null && (on === null || wTier(best) > wTier(on))) this.equip(i, best);
    }
    if (!quiet) this.emit({ kind: 'loadout' });
  }

  // ---- drones
  nextDroneCost(): number | null {
    return this.s.drones < DRONE_SLOT_COSTS.length ? DRONE_SLOT_COSTS[this.s.drones] : null;
  }

  unlockDrone(): boolean {
    const cost = this.nextDroneCost();
    if (cost === null || this.s.credits < cost) return false;
    this.s.credits -= cost;
    this.s.drones++;
    // Every new drone arrives with a starter weapon of its own so it helps straight away.
    const st = this.s.stored[this.s.drones];
    st[wCode(0, 0)] = Math.max(1, st[wCode(0, 0)] ?? 0);
    if (this.s.slots[this.s.drones] === null) this.equip(this.s.drones, this.bestInStorage(this.s.drones));
    this.emit({ kind: 'loadout' });
    return true;
  }

  bestInStorage(hull: number): number | null {
    const codes = Object.keys(this.s.stored[hull]).map(Number).sort((a, b) => wTier(b) - wTier(a));
    return codes.length ? codes[0] : null;
  }

  // ---- skins and pilots
  canAfford(p: Price): boolean {
    return !p.finish && (p.credits ?? 0) <= this.s.credits && (p.crystals ?? 0) <= this.s.crystals;
  }

  buySkin(kind: SkinKind, id: string, price: Price): boolean {
    if (this.s.owned[kind].includes(id) || !this.canAfford(price)) return false;
    this.s.credits -= price.credits ?? 0;
    this.s.crystals -= price.crystals ?? 0;
    this.s.owned[kind].push(id);
    return true;
  }

  equipSkin(kind: SkinKind, id: string) {
    if (!this.s.owned[kind].includes(id)) return false;
    if (kind === 'ship') this.s.shipSkin = id;
    else if (kind === 'pilot') this.s.pilot = id;
    else this.s.droneSkin = id;
    this.emit({ kind: 'loadout' });
    return true;
  }

  // ---- offline
  // How long the fleet keeps earning while the app is closed: the free allowance, or the
  // longer storage bought in the shop.
  // whether No Ads has been bought
  noAds(): boolean {
    return (this.s.purchases.no_ads ?? 0) > 0;
  }

  offlineHours(): number {
    return Math.max(BALANCE.offlineMaxHours, this.s.offlineHours);
  }

  offlineEarnings(seconds: number): { credits: number; seconds: number } {
    const capped = Math.min(seconds, this.offlineHours() * 3600);
    if (capped < BALANCE.offlineMinSeconds) return { credits: 0, seconds: 0 };
    return { credits: this.incomePerSecond(false) * this.perks().offline * capped, seconds: capped };
  }

  // ---- drone names
  // a drone's name: up to 16 letters, digits, spaces, underscores or apostrophes
  static readonly DRONE_NAME = /^[A-Za-z0-9_' ]{0,16}$/;

  droneName(i: number): string {
    return this.s.droneNames[i - 1]?.trim() || `Drone ${i}`;
  }

  // Names a drone and gives the name back; an empty name gives it its number again. A name with
  // other characters ('chars') or a rude word ('rude') is refused and nothing changes.
  renameDrone(i: number, name: string): { name: string } | { refused: 'chars' | 'rude' } {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!Game.DRONE_NAME.test(clean)) return { refused: 'chars' };
    if (rudeName(clean)) return { refused: 'rude' };
    this.s.droneNames[i - 1] = clean;
    return { name: this.droneName(i) };
  }

  // ---- colony
  colonyOpen(): boolean {
    return this.s.maxSector >= COLONY.unlockSector;
  }

  // ---- the Command Center, the forcefield and raids
  // Signals have come in but the Command Center isn't built yet.
  commandWaiting(): boolean {
    return this.s.cc.stage === 0 && this.s.maxSector >= COMMAND.fromSector;
  }

  // What an ordinary asteroid paid at the furthest sector reached, which colony prices follow.
  bigPay(): number {
    return asteroidReward(this.s.maxSector, false) * this.priceMult();
  }

  stagePrice(): number | null {
    const next = COMMAND.stages[this.s.cc.stage];
    return this.s.cc.stage >= 1 && next ? stepPrice(next.pays * this.bigPay()) : null;
  }

  buildStage(): boolean {
    const price = this.stagePrice();
    if (price === null || price > this.s.credits) return false;
    this.s.credits -= price;
    this.s.cc.stage++;
    return true;
  }

  // How much of the Greenhouse and Civilization buffs raids have knocked off right now (0 to
  // SHIELD.dayCap): each hit fades evenly to nothing over SHIELD.healHours.
  shieldDent(now = Date.now()): number {
    const span = SHIELD.healHours * 3600e3;
    let sum = 0;
    for (const at of this.s.cc.hits) sum += SHIELD.hit * Math.max(0, 1 - (now - at) / span);
    return Math.min(SHIELD.dayCap, sum);
  }

  // A track's buff as a multiplier, 1 with no levels. Fortitude never takes a dent.
  trackBuff(k: ShieldTrack, now = Date.now()): number {
    const full = SHIELD.perLevel * this.s.cc.tracks[k];
    return 1 + (k === 'fort' ? full : full * (1 - this.shieldDent(now)));
  }

  trackPrice(k: ShieldTrack): number | null {
    const lv = this.s.cc.tracks[k];
    return lv >= SHIELD.maxLevel ? null : stepPrice(SHIELD.basePays * Math.pow(SHIELD.growth, lv) * this.bigPay());
  }

  buyTrack(k: ShieldTrack): boolean {
    const price = this.trackPrice(k);
    if (this.s.cc.stage < 1 || price === null || price > this.s.credits) return false;
    this.s.credits -= price;
    this.s.cc.tracks[k]++;
    return true;
  }

  repairPrice(now = Date.now()): number | null {
    return this.shieldDent(now) > 0 ? stepPrice(SHIELD.repairPays * this.bigPay()) : null;
  }

  repairShield(): boolean {
    const price = this.repairPrice();
    if (price === null || price > this.s.credits) return false;
    this.s.credits -= price;
    this.s.cc.hits = [];
    return true;
  }

  // The Eon Crystals launching a raid costs, and paying them. Practice fights and dreadnought
  // strikes are free.
  raidCost(now = Date.now()): number {
    return raidCondition(now).launch ?? RAID.launchCrystals;
  }
  payRaid(): boolean {
    const price = this.raidCost();
    if (price > this.s.crystals) return false;
    this.s.crystals -= price;
    return true;
  }

  // A lost raid lands: the buffs take a dent and the raid goes in the log.
  raided(note: RaidNote) {
    const span = SHIELD.healHours * 3600e3;
    this.s.cc.hits = [...this.s.cc.hits.filter((at) => note.at - at < span), note.at];
    this.s.cc.log = [note, ...this.s.cc.log].slice(0, 10);
    this.s.cc.stolen += Math.max(0, note.took ?? 0);
  }

  // What raiders take out of an offline pay-out of `credits`: what they are owed, never more
  // than DUEL.stealCap of it. The debt is settled either way.
  payRaiders(credits: number): number {
    const took = Math.min(this.s.cc.stolen, credits * DUEL.stealCap);
    this.s.cc.stolen = 0;
    return took > 0 ? took : 0;
  }

  // Fleet Power: 100 for every tenfold of the fleet's damage a second, boosts left out.
  fleetPower(): number {
    return Math.round(100 * Math.log10(1 + this.dps({}, false)));
  }

  // The fleet as other colonies meet it.
  fleetLook(): FleetLook {
    const sh = this.shooters({}, false);
    return {
      skin: this.s.shipSkin, pilot: this.s.pilot, drone: this.s.droneSkin,
      drones: sh.filter((x) => x.index > 0).length,
      methods: sh.map((x) => x.method),
    };
  }

  // A fleet's health in a duel and the share of damage it shrugs off, from its colony's
  // Fortitude and Command Center stage.
  duelBody(fort: number, stage: number): { hp: number; resist: number } {
    const st = COMMAND.stages[Math.max(1, Math.min(COMMAND.stages.length, stage)) - 1];
    return { hp: DUEL.hp * (1 + DUEL.fortHp * fort) * st.shield, resist: Math.min(DUEL.resistCap, DUEL.fortResist * fort) };
  }

  // What the raider brings home of a haul the server reports (`haul`, in coins), or of a
  // drifting outpost's (`seed` picks where between the two drifterHaul figures it falls).
  haulFor(haul: number | null, seed = 0): number {
    const one = this.bigPay();
    if (haul === null) {
      const k = Math.abs(Math.sin(seed * 12.9898) * 43758.5453) % 1;
      return tidyPrice((DUEL.drifterHaul[0] + (DUEL.drifterHaul[1] - DUEL.drifterHaul[0]) * k) * one);
    }
    return tidyPrice(Math.max(DUEL.haulMin * one, Math.min(DUEL.haulMax * one, haul)));
  }

  // When raiders may next attack: RAID.protectHours after the last lost defence (0 if never raided).
  safeUntil(): number {
    const last = this.s.cc.log[0]?.at ?? 0;
    return last ? last + RAID.protectHours * 3600e3 : 0;
  }

  // The forcefield is down for RAID.protectHours after a lost raid.
  shieldDown(now = Date.now()): boolean {
    const last = this.s.cc.log[0]?.at ?? 0;
    return this.s.cc.hits.length > 0 && now - last < RAID.protectHours * 3600e3;
  }

  // ---- daily orders
  // Today's three orders, drawn afresh each local day: one from each group of ORDERS.pool.
  orders(now = Date.now()): { def: OrderDef; done: number; claimed: boolean }[] {
    const day = this.dayOf(now);
    const o = this.s.cc.orders;
    if (o.day !== day || o.ids.length !== 3) {
      const pick = (group: OrderDef['group'], salt: number) => {
        const of = ORDERS.pool.filter((d) => d.group === group);
        return of[(day * 7 + salt) % of.length].id;
      };
      this.s.cc.orders = { day, ids: [pick('fleet', 0), pick('colony', 3), pick('command', 1)], done: [0, 0, 0], claimed: [false, false, false], bonus: false };
    }
    const cur = this.s.cc.orders;
    return cur.ids.map((id, i) => ({ def: ORDERS.pool.find((d) => d.id === id) ?? ORDERS.pool[0], done: cur.done[i] ?? 0, claimed: !!cur.claimed[i] }));
  }

  // Counts a game event towards today's orders. Returns the orders it has just finished.
  orderNote(key: string, data: Record<string, unknown> = {}, now = Date.now()): OrderDef[] {
    if (this.s.cc.stage < 1) return [];
    const out: OrderDef[] = [];
    this.orders(now).forEach((o, i) => {
      if (o.def.key !== key || o.done >= o.def.need || (o.def.when && !data[o.def.when])) return;
      const by = o.def.field ? Math.max(0, Number(data[o.def.field]) || 0) : 1;
      this.s.cc.orders.done[i] = Math.min(o.def.need, o.done + by);
      if (this.s.cc.orders.done[i] >= o.def.need) out.push(o.def);
    });
    return out;
  }

  orderPay(): number {
    return tidyPrice(ORDERS.pays * this.bigPay());
  }

  claimOrder(i: number, now = Date.now()): number {
    const o = this.orders(now)[i];
    if (!o || o.claimed || o.done < o.def.need) return 0;
    this.s.cc.orders.claimed[i] = true;
    const pay = this.orderPay();
    this.addCredits(pay);
    return pay;
  }

  // The bonus for finishing and claiming all three.
  ordersBonusReady(now = Date.now()): boolean {
    return !this.s.cc.orders.bonus && this.orders(now).every((o) => o.claimed);
  }

  claimOrdersBonus(now = Date.now()): { crystals: number; part: Rarity } | null {
    if (!this.ordersBonusReady(now)) return null;
    this.s.cc.orders.bonus = true;
    const crystals = Math.min(ORDERS.bonusCrystals, this.crystalRoom(now));
    if (crystals) this.grantFree(crystals, now);
    const part = this.partRarity();
    this.addPart(part, ORDERS.bonusParts, 'daily');
    return { crystals, part };
  }

  // How a fight with a rival should go, worked out as the duel does with Fleet Power, Fortitude
  // and stage on both sides: `lead` is how many times faster this fleet would strip the rival's
  // health than the rival strips its own, `kind` the fight it makes and `rate` its pay rate.
  raidOdds(foe: { power: number; fort: number; stage: number }): { lead: number; kind: FightKind; rate: number } {
    const gap = this.fleetPower() - foe.power;
    const me = this.duelBody(this.s.cc.tracks.fort, Math.max(1, this.s.cc.stage));
    const them = this.duelBody(foe.fort, foe.stage);
    const lead = (me.hp / (duelEdge(-gap) * (1 - me.resist))) / (them.hp / (duelEdge(gap) * (1 - them.resist)));
    const kind: FightKind = lead >= DUEL.evenBand ? 'easy' : lead <= 1 / DUEL.evenBand ? 'hard' : 'even';
    return { lead, kind, rate: Math.max(RAID.rateMin, Math.min(RAID.rateMax, 1 / lead)) };
  }

  // What winning a fight of `odds` pays: coins (before the haul), Eon Crystals while today's
  // free crystal limit has room, and crafting parts.
  raidLoot(odds: { kind: FightKind; rate: number }, now = Date.now()): { coins: number; crystals: number; parts: number; part: Rarity } {
    const loot = COMMAND.stages[this.s.cc.stage - 1]?.loot ?? 1;
    const k = RAID.kinds[odds.kind];
    const cls = classBonus(raidClass(this.fleetPower()).n);
    return {
      coins: tidyPrice(RAID.winPays * this.bigPay() * (loot + cls.coins) * odds.rate),
      crystals: Math.min(k.crystals, this.crystalRoom(now)),
      parts: k.parts + cls.parts,
      part: this.partRarity(k.up),
    };
  }

  // Milliseconds until the colony's name can be changed again, 0 when it can be now.
  renameWait(now = Date.now()): number {
    return Math.max(0, this.s.cc.renamedAt + COMMAND.rename.days * 864e5 - now);
  }

  // A won raid: the pay, the rovers' `haul` (already at the fight's pay rate) and crafting
  // parts for the Hangar. Each medal adds RAID.medalPays to the coins (`bonus`). An easy win
  // stays off the Raids Won count.
  raidWon(haul: number, odds: { kind: FightKind; rate: number }, medals: Medal[] = [], now = Date.now()): { coins: number; haul: number; bonus: number; crystals: number; parts: number; part: Rarity } {
    const loot = this.raidLoot(odds, now);
    const bonus = medals.length ? tidyPrice((loot.coins + haul) * RAID.medalPays * medals.length) : 0;
    this.addCredits(loot.coins + haul + bonus);
    if (loot.crystals) this.grantFree(loot.crystals, now);
    this.addPart(loot.part, loot.parts, 'raid');
    if (odds.kind !== 'easy') this.s.cc.won++;
    for (const m of medals) this.s.cc.medals[m]++;
    return { ...loot, haul, bonus };
  }

  // The three sealed crates a won raid offers, in a shuffled order: coins, crafting parts, and
  // a third that holds Eon Crystals while today's free crystal limit has room, or crops once
  // the colony grows any, or else a bigger sum of coins. They are kept with the save until one
  // is taken.
  raidCrates(odds: { rate: number }, now = Date.now()): CratePrize[] {
    const k = RAID.crates;
    const coins = k.coins * this.bigPay() * odds.rate;
    const crops = this.colonyOpen() ? CROPS.filter((c) => this.s.maxSector >= c.fromSector) : [];
    const crop = crops[Math.floor(Math.random() * crops.length)];
    const third: CratePrize[] = [];
    if (this.crystalRoom(now) >= k.crystals) third.push({ kind: 'crystals', n: k.crystals });
    if (crop) third.push({ kind: 'crops', n: k.crops, crop: crop.id, name: crop.plural });
    const list: CratePrize[] = [
      { kind: 'coins', n: tidyPrice(coins) },
      { kind: 'parts', n: k.parts, part: this.partRarity() },
      third[Math.floor(Math.random() * third.length)] ?? { kind: 'coins', n: tidyPrice(coins * 2) },
    ];
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    this.s.cc.crates = list;
    return list;
  }

  takeCrate(z: CratePrize, now = Date.now()): void {
    this.s.cc.crates = [];
    if (z.kind === 'coins') this.addCredits(z.n);
    else if (z.kind === 'parts') this.addPart(z.part!, z.n, 'raid');
    else if (z.kind === 'crystals') this.grantFree(Math.min(z.n, this.crystalRoom(now)), now);
    else if (z.crop) this.s.home.crops[z.crop] = (this.s.home.crops[z.crop] ?? 0) + z.n;
  }

  // Pays a dreadnought strike for the Hull Damage it scored.
  dreadPay(damage: number): number {
    const pay = tidyPrice((DREAD.strikePays * this.bigPay() * damage) / 100);
    this.addCredits(pay);
    return pay;
  }

  // What a felled dreadnought's bounty holds for this colony right now.
  dreadLoot(now = Date.now()): { coins: number; crystals: number; parts: number; part: Rarity } {
    const b = DREAD.bounty;
    return { coins: tidyPrice(b.coins * this.bigPay()), crystals: Math.min(b.crystals, this.crystalRoom(now)), parts: b.parts, part: this.partRarity(b.up) };
  }

  // Pays the bounty for the dreadnought felled in `week`, and notes the week as paid.
  dreadBounty(week: string, now = Date.now()): { coins: number; crystals: number; parts: number; part: Rarity } {
    const loot = this.dreadLoot(now);
    this.s.cc.bounties = [...this.s.cc.bounties, week].slice(-8);
    this.addCredits(loot.coins);
    if (loot.crystals) this.grantFree(loot.crystals, now);
    this.addPart(loot.part, loot.parts, 'raid');
    return loot;
  }

  // ---- regions
  regionOpen(i: number): boolean {
    return i >= 0 && i < REGIONS.length && this.s.maxSector >= regionUnlockSector(i);
  }

  // How many regions are open, counting the Belt.
  regionsOpen(): number {
    return REGIONS.filter((_, i) => this.regionOpen(i)).length;
  }

  travelTo(i: number): boolean {
    if (!this.regionOpen(i) || i === this.s.region) return false;
    this.s.region = i;
    return true;
  }

  // ---- daily supplies
  // only a later day counts, so turning the clock back and forth can't claim twice
  dailyReady(now = Date.now()): boolean {
    return this.s.daily.day < this.dayOf(now);
  }

  // A whole day went by without a claim: the calendar starts over at day 1.
  dailyMissed(now = Date.now()): boolean {
    return this.s.daily.claimed > 0 && this.s.daily.day < this.dayOf(now) - 1;
  }

  // Which calendar day (0 to 6) the next claim is.
  dailyIndex(now = Date.now()): number {
    return this.dailyMissed(now) ? 0 : this.s.daily.claimed % DAILY.length;
  }

  // What a daily reward is worth right now, in plain terms.
  dailyValue(r: DailyReward): { credits?: number; crystals?: number; part?: Rarity; crop?: string; n?: number } {
    if (r.kind === 'credits') return { credits: Math.ceil(r.pays * asteroidReward(this.s.bestSector, false) * this.creditMult()) };
    if (r.kind === 'crystals') return { crystals: r.n };
    if (r.kind === 'parts') {
      const order = Object.keys(RARITY) as Rarity[];
      const base = order.indexOf(this.partRarity());
      return { part: order[Math.min(order.length - 1, base + r.up)], n: r.n };
    }
    if (r.kind === 'crop') return { crop: r.crop, n: r.n };
    return {};
  }

  claimDaily(now = Date.now()): DailyReward | null {
    if (!this.dailyReady(now)) return null;
    const r = DAILY[this.dailyIndex(now)];
    const v = this.dailyValue(r);
    if (v.credits) this.addCredits(v.credits);
    if (v.crystals) this.s.crystals += v.crystals;
    if (v.part) this.addPart(v.part, v.n!, 'daily');
    if (v.crop) this.s.home.crops[v.crop] = (this.s.home.crops[v.crop] ?? 0) + v.n!;
    if (r.kind === 'boost') {
      const b = this.s.home.boosts;
      const start = this.mealStart(r.boost, now);
      b[r.boost] = Math.max(b[r.boost], Math.min(start + HOMESTEAD.boostMaxMinutes * 60e3, Math.max(start, b[r.boost]) + r.minutes * 60e3));
    }
    this.s.daily = { day: this.dayOf(now), claimed: (this.dailyMissed(now) ? 0 : this.s.daily.claimed) + 1 };
    return r;
  }

  rationReadyIn(now = Date.now()): number {
    return Math.max(0, Math.min(this.s.rationClaimedAt, now) + COLONY.rationHours * 3600e3 - now);
  }

  claimRation(now = Date.now()): boolean {
    if (!this.colonyOpen() || this.rationReadyIn(now) > 0) return false;
    this.s.rationClaimedAt = now;
    this.s.crystals += COLONY.rationCrystals;
    return true;
  }

  // Whether the landmark at this sector has never been broken (its crystals pay only then).
  landmarkFirst(): boolean {
    return this.s.sector >= BALANCE.finalSector ? this.s.finishes === 0 : this.s.maxSector <= this.s.sector;
  }

  // ---- the day's free crystals (CRYSTAL_DAY)
  private crystalDay(now = Date.now()) {
    const day = this.dayOf(now);
    if (this.s.freeCrystals.day !== day) this.s.freeCrystals = { day, got: 0 };
    return this.s.freeCrystals;
  }

  // How many more crystals today's flying can still pay. The most Daily Supplies and two of
  // Ondra's rations can pay in a day is kept back, so the day's whole total never passes the cap.
  crystalRoom(now = Date.now()): number {
    const claims = Math.max(...DAILY.map((r) => (r.kind === 'crystals' ? r.n : 0))) + 2 * COLONY.rationCrystals;
    return Math.max(0, CRYSTAL_DAY.cap - claims - this.crystalDay(now).got);
  }

  grantFree(n: number, now = Date.now()) {
    this.crystalDay(now).got += n;
    this.s.crystals += n;
  }

  // Counts a comet's crystals as soon as it appears, so a caught comet always fits. Returns
  // false when there's no room today (no comet comes).
  reserveComet(n: number): boolean {
    if (this.crystalRoom() < n) return false;
    this.crystalDay().got += n;
    return true;
  }

  // A missed comet gives its place back.
  releaseComet(n: number) {
    const d = this.crystalDay();
    d.got = Math.max(0, d.got - n);
  }

  // Whether a Legendary asteroid may appear now: far enough after the last one, with room for
  // its crystals today.
  legendaryReady(now = Date.now()): boolean {
    const gap = 86400e3 / (CRYSTAL_DAY.legendaryPerDay / TIERS[3].crystals);
    return now - Math.min(this.s.legendaryAt, now) >= gap && this.crystalRoom(now) >= TIERS[3].crystals;
  }


  // ---- developer helpers
  // Starts a brand-new game in place (the page keeps running, so nothing can save the old one back).
  resetAll() {
    // the leaderboard name belongs to the player, not the run
    const board = this.s.board;
    this.s = freshSave();
    this.s.board = board;
    this.asteroid = null;
    this.respawnIn = 0;
    this.bossLeft = 0;
    this.fireIn = [...FIRE_STAGGER];
    this.ecoBank = [0, 0, 0];
    this.beamIn = [0, 0, 0];
    this.emit({ kind: 'loadout' });
    this.emit({ kind: 'newSave' });
  }

  // Swaps in another save and starts it: one pasted into the developer panel (a new run), or
  // the run another open copy of the game has moved on to (`fresh` false, keeping its name).
  loadSave(s: SaveData, fresh = true) {
    this.s = s;
    if (fresh) s.run = newRun();
    this.spawnNow(false);
    this.emit({ kind: 'newSave' });
  }

  breakNow() {
    if (this.asteroid) {
      const keep = this.dev.invincible;
      this.dev.invincible = false;
      this.damageAsteroid(this.asteroid.hp + 1);
      this.dev.invincible = keep;
    }
  }

  spawnNow(boss: boolean) {
    if (boss) this.s.kills = BALANCE.asteroidsPerSector;
    this.asteroid = null;
    this.respawnIn = 0;
    this.spawn(boss);
  }

  // Credits stop at the largest number the game can hold instead of turning infinite.
  addCredits(n: number) {
    this.s.credits = Math.min(Number.MAX_VALUE, this.s.credits + n);
    this.s.totalEarned = Math.min(Number.MAX_VALUE, this.s.totalEarned + n);
  }
}

// A new weak spot angle, on a random side, away from where it was.
function randomWeakAngle(previous: number): number {
  const span = WEAK_SPOT.maxAngle - WEAK_SPOT.minAngle;
  for (let i = 0; i < 6; i++) {
    const a = (WEAK_SPOT.minAngle + Math.random() * span) * (Math.random() < 0.5 ? -1 : 1);
    if (Math.abs(a - previous) > WEAK_SPOT.minShift) return a;
  }
  return -previous || WEAK_SPOT.minAngle;
}

// Older saves kept a skin per drone; carry over the better of the two.
function bestOf(ids?: string[]): string | undefined {
  if (!ids?.length) return undefined;
  return ids.reduce((a, b) => (DRONE_SKINS.findIndex((k) => k.id === b) > DRONE_SKINS.findIndex((k) => k.id === a) ? b : a));
}
