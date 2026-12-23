// The lag sweeper. It times every frame and, every SWEEP.every seconds of play, sweeps: each
// part of the game that piles things up (effects, pictures kept for reuse) tidies itself, then
// the frames since the last sweep are checked against the target. Over it, the game steps down
// one load level (fewer effects) once that happens SWEEP.downAfter sweeps running;
// comfortably under it for SWEEP.upAfter sweeps running, it steps back up. Nothing is shown or said; the developer overlay shows the counts.
//
// Levels: 0 everything at full; 1 fewer passing effects; 2 fewer still; 3 also fewer drifting
// background details. The picture is drawn at full sharpness at every level. The player's Eco setting is separate and untouched.

export const SWEEP = {
  every: 8, // seconds of play between sweeps
  soon: 3, // seconds to the next sweep after a level change, to see if it helped
  aim: 0.6, // target: 9 in 10 frames' work fits in this share of a frame
  ease: 0.3, // under this share sweep after sweep earns a step back up
  late: 0.05, // share of frames allowed to arrive late (over 1.7 frames apart)
  upAfter: 3, // sweeps in a row with headroom before stepping back up
  downAfter: 2, // sweeps in a row over the target before stepping down (one slow moment isn't enough)
  severe: 1, // work over this share of a frame steps down at once
  maxLevel: 3,
  settle: 2, // seconds after a level change before frames count again
  window: 600, // most recent frames kept for the check
};

type Cleaner = (level: number) => number;
const cleaners: Cleaner[] = [];
const listeners: ((level: number) => void)[] = [];

const work = new Float32Array(SWEEP.window);
const gaps = new Float32Array(SWEEP.window);
let n = 0;
let at = 0;
let played = 0;
let next = SWEEP.every;
let ignore = 0;
let calm = 0;
let slow = 0;
let lastNow = 0;
let level = 0;
let refreshMs = 1000 / 60;
// a level held by the developer panel; the sweeps still tidy and measure but leave the level alone
let pinned: number | null = null;

// what the overlay shows: sweeps run, items tidied in all, and the last check
export const sweepStats = { sweeps: 0, freed: 0, level: 0, p90: 0, budget: 0, late: 0 };

const KEY = 'orbit.loadLevel';
try {
  // a phone that needed a lower level last time starts one step under it and works back
  level = Math.max(0, Math.min(SWEEP.maxLevel, Number(localStorage.getItem(KEY)) || 0) - 1);
} catch {
  level = 0;
}
sweepStats.level = level;

export const loadLevel = () => level;

// A part of the game that tidies itself on each sweep, given the level; returns how many
// things it let go.
export function addCleaner(f: Cleaner) {
  cleaners.push(f);
}

// Called with the level now and on every change.
export function onLoadLevel(f: (level: number) => void) {
  listeners.push(f);
  f(level);
}

function setLevel(to: number) {
  if (to === level) return;
  level = to;
  sweepStats.level = to;
  ignore = SWEEP.settle;
  next = SWEEP.soon;
  n = 0;
  at = 0;
  try {
    if (pinned === null) localStorage.setItem(KEY, String(to));
  } catch {
    // private browsing: the level just isn't remembered
  }
  for (const f of listeners) f(to);
}

// One frame: when it started, how long the game's own work took and whether the frame rate is
// held at 30 (Eco, or a pop-up over the scene).
export function sweepFrame(now: number, workMs: number, capped: boolean) {
  const gap = lastNow ? now - lastNow : 0;
  lastNow = now;
  // a gap this long is the game coming back from a pause, not a slow frame
  if (!gap || gap > 250) return;
  played += gap / 1000;
  // the screen's own frame time, learned from the quickest frames
  if (gap < refreshMs * 0.9 && gap > 4) refreshMs = refreshMs * 0.9 + gap * 0.1;
  else refreshMs += (Math.min(gap, 1000 / 30) - refreshMs) * 0.002;
  if (ignore > 0) {
    ignore -= gap / 1000;
    return;
  }
  const frame = capped ? Math.max(refreshMs, 1000 / 30) : refreshMs;
  work[at] = workMs / frame;
  gaps[at] = gap / frame;
  at = (at + 1) % SWEEP.window;
  n = Math.min(SWEEP.window, n + 1);
  if (played >= next) {
    played = 0;
    next = SWEEP.every;
    sweep();
  }
}

// The game was paused or hidden: the next frame starts a fresh count.
export function sweepPause() {
  lastNow = 0;
}

// Holds the load level at `to` (0 to SWEEP.maxLevel), or hands it back to the sweeps with null.
export function pinLoadLevel(to: number | null) {
  pinned = to === null ? null : Math.max(0, Math.min(SWEEP.maxLevel, Math.round(to)));
  slow = 0;
  calm = 0;
  if (pinned !== null) setLevel(pinned);
}
export const pinnedLevel = () => pinned;
// Runs every cleaner straight away; returns how many things they let go.
export function sweepNow(): number {
  sweepStats.sweeps++;
  return tidy();
}
function tidy(): number {
  let freed = 0;
  for (const f of cleaners) {
    try {
      freed += f(level) || 0;
    } catch {
      // a cleaner that fails is skipped; the rest still run
    }
  }
  sweepStats.freed += freed;
  return freed;
}

function sweep() {
  sweepStats.sweeps++;
  // tidying waits for a quiet moment so it never lands in the middle of a busy frame
  if ('requestIdleCallback' in window) window.requestIdleCallback(tidy, { timeout: 500 });
  else setTimeout(tidy, 0);
  if (n < 60) return;
  const w = Array.from(work.subarray(0, n)).sort((a, b) => a - b);
  const p90 = w[Math.floor(n * 0.9)];
  let late = 0;
  for (let i = 0; i < n; i++) if (gaps[i] > 1.7) late++;
  const lateShare = late / n;
  sweepStats.p90 = Math.round(p90 * refreshMs * 10) / 10;
  sweepStats.budget = Math.round(SWEEP.aim * refreshMs * 10) / 10;
  sweepStats.late = Math.round(lateShare * 100);
  n = 0;
  at = 0;
  if (pinned !== null) return;
  if (p90 > SWEEP.aim || lateShare > SWEEP.late) {
    calm = 0;
    if ((++slow >= SWEEP.downAfter || p90 > SWEEP.severe) && level < SWEEP.maxLevel) {
      slow = 0;
      setLevel(level + 1);
    }
  } else if (p90 < SWEEP.ease && lateShare < SWEEP.late / 2) {
    if (++calm >= SWEEP.upAfter && level > 0) {
      calm = 0;
      setLevel(level - 1);
    }
    slow = 0;
  } else {
    calm = 0;
    slow = 0;
  }
}

// Keeps at most `cap` of the newest items in a list of passing effects; returns how many went.
export function trimOldest<T>(list: T[], cap: number) {
  const over = list.length - Math.max(0, Math.floor(cap));
  if (over <= 0) return 0;
  list.splice(0, over);
  return over;
}
