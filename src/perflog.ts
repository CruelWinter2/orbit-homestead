// Performance reports. Off unless switched on in the Developer panel (remembered on the
// device). While on, the game sums up how it ran every PERF.sample seconds and sends the
// summaries to the game's server every PERF.send seconds, so slowdowns on a real phone can be
// read back later. Each summary holds frame timings, a fixed speed test (the same sum every
// time, so a phone slowing itself down shows as that test taking longer), memory, how much the
// game is keeping around, and the slow frames the browser reported with what ran in them. In
// the Android app each summary also carries the phone's own readings (DeviceLoadPlugin.java):
// how hot it is, whether it is holding its processor back, each core's clock speed, and the
// processor time the app's own process used.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { call } from './leaderboard';

export const PERF = {
  sample: 30, // seconds of play in one summary
  send: 60, // seconds between sends
  keep: 20, // summaries held while a send can't get through
  frames: 4000, // most frames timed in one summary
  slow: 3, // slow scripts named in one summary
};

declare const __APP_VERSION__: string;

const KEY = 'orbit.perfReports';
const ID_KEY = 'orbit.perfId';
let on = false;
try {
  on = localStorage.getItem(KEY) === '1';
} catch {
  on = false;
}
export const perfOn = () => on;

// The phone's own load readings, in the Android app.
interface DeviceLoad { thermal?: number; headroom?: number; battery?: number; cpuMs?: number; cores?: number[] }
const deviceLoad = Capacitor.getPlatform() === 'android' ? registerPlugin<{ read(): Promise<DeviceLoad> }>('DeviceLoad') : null;
let lastCpuMs = -1;
let lastCpuAt = 0;
// The readings as they go in a summary: `cpu` is the app process's processor use since the last
// reading, as a share of one core (the page's drawing runs in a separate process the phone does
// not let an app measure); `clock` is the cores' speeds now against their top speeds.
async function deviceNow(): Promise<Record<string, unknown> | null> {
  if (!deviceLoad) return null;
  try {
    const d = await deviceLoad.read();
    const now = performance.now();
    const out: Record<string, unknown> = { thermal: d.thermal, headroom: d.headroom, battery: d.battery, clock: d.cores };
    if (d.cpuMs !== undefined) {
      if (lastCpuMs >= 0 && now > lastCpuAt) out.cpu = Math.round(((d.cpuMs - lastCpuMs) / (now - lastCpuAt)) * 100) / 100;
      lastCpuMs = d.cpuMs;
      lastCpuAt = now;
    }
    return out;
  } catch {
    return null;
  }
}

type Extra = () => Record<string, number | string>;
let extra: Extra = () => ({});
// what the game adds to each summary: the screen it is on and the sizes of its own lists
export function perfSource(f: Extra) {
  extra = f;
}

const gaps = new Float32Array(PERF.frames);
const works = new Float32Array(PERF.frames);
let n = 0;
let lastNow = 0;
let since = 0;
let startedAt = 0;
let pauses = 0;
let waiting: Record<string, unknown>[] = [];
let sendTimer = 0;
let sent = 0;
let failed = 0;

// slow frames as the browser reports them, with the scripts that ran in them
const slow = { n: 0, ms: 0, worst: 0, layout: 0, by: new Map<string, number>() };
let watcher: PerformanceObserver | null = null;
interface SlowScript { sourceFunctionName?: string; invoker?: string; duration: number; forcedStyleAndLayoutDuration?: number }
interface SlowFrame extends PerformanceEntry { blockingDuration?: number; renderStart?: number; styleAndLayoutStart?: number; scripts?: SlowScript[] }
function watch() {
  if (watcher || typeof PerformanceObserver === 'undefined') return;
  const kinds = PerformanceObserver.supportedEntryTypes ?? [];
  const kind = kinds.includes('long-animation-frame') ? 'long-animation-frame' : kinds.includes('longtask') ? 'longtask' : '';
  if (!kind) return;
  watcher = new PerformanceObserver((list) => {
    for (const e of list.getEntries() as SlowFrame[]) {
      slow.n++;
      slow.ms += e.duration;
      slow.worst = Math.max(slow.worst, e.duration);
      if (e.styleAndLayoutStart) slow.layout += Math.max(0, e.startTime + e.duration - e.styleAndLayoutStart);
      for (const s of e.scripts ?? []) {
        const name = (s.sourceFunctionName || s.invoker || '?').slice(0, 40);
        slow.by.set(name, (slow.by.get(name) ?? 0) + s.duration);
      }
    }
  });
  try {
    watcher.observe({ type: kind, buffered: false });
  } catch {
    watcher = null;
  }
}

// The same sum every time. On a cool phone it takes the same few milliseconds; a phone that
// has slowed its processor down takes longer.
function speedTest() {
  const t0 = performance.now();
  let x = 0;
  for (let i = 0; i < 400000; i++) x = (x + Math.sqrt(i ^ (x & 1023))) % 65536;
  return performance.now() - t0 + (x < 0 ? 1 : 0);
}

const r1 = (v: number) => Math.round(v * 10) / 10;

function summary() {
  const g = Array.from(gaps.subarray(0, n)).sort((a, b) => a - b);
  const w = Array.from(works.subarray(0, n)).sort((a, b) => a - b);
  const at = (list: number[], f: number) => r1(list[Math.min(list.length - 1, Math.floor(list.length * f))] ?? 0);
  const mid = at(g, 0.5) || 16.7;
  let late = 0;
  for (const v of g) if (v > mid * 1.7) late++;
  const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
  const top = [...slow.by.entries()].sort((a, b) => b[1] - a[1]).slice(0, PERF.slow).map(([k, v]) => `${k} ${Math.round(v)}`);
  const s = {
    t: Math.round((performance.now() - startedAt) / 1000),
    frames: n,
    fps: r1(n / Math.max(1, since)),
    gap: [at(g, 0.5), at(g, 0.9), at(g, 0.99), r1(g[g.length - 1] ?? 0)],
    work: [at(w, 0.5), at(w, 0.9), at(w, 0.99), r1(w[w.length - 1] ?? 0)],
    late,
    // frames whose own work overran, and the worst one split into [bookkeeping, drawing] ms
    heavy,
    worst: [r1(worstUpdate), r1(worstWork - worstUpdate)],
    // share of the time the game's own code kept the page busy, in percent
    busy: r1((w.reduce((a, v) => a + v, 0) / Math.max(1, since * 1000)) * 100),
    pauses,
    test: r1(Math.min(speedTest(), speedTest())),
    heap: mem ? r1(mem.usedJSHeapSize / 1e6) : 0,
    nodes: document.getElementsByTagName('*').length,
    slow: [slow.n, Math.round(slow.ms), Math.round(slow.worst), Math.round(slow.layout)],
    slowBy: top,
    ...extra(),
  };
  n = 0;
  since = 0;
  pauses = 0;
  slow.n = slow.ms = slow.worst = slow.layout = 0;
  worstWork = worstUpdate = heavy = 0;
  slow.by.clear();
  return s;
}

function device() {
  let id = '';
  try {
    id = localStorage.getItem(ID_KEY) ?? '';
    if (!/^[0-9a-f]{8}$/.test(id)) {
      id = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, '0')).join('');
      localStorage.setItem(ID_KEY, id);
    }
  } catch {
    id = '00000000';
  }
  return id;
}

function send() {
  if (!waiting.length) return;
  const batch = waiting;
  waiting = [];
  call('perf', {
    body: {
      id: device(), v: __APP_VERSION__, ua: navigator.userAgent.slice(0, 160),
      screen: [innerWidth, innerHeight, Math.round((window.devicePixelRatio || 1) * 100) / 100],
      cores: navigator.hardwareConcurrency || 0,
      samples: batch,
    },
  }, true).then((r) => {
    if (r.status === 200) sent += batch.length;
    else failed++;
  }).catch(() => {
    failed++;
    waiting = [...batch, ...waiting].slice(-PERF.keep);
  });
}

// One frame: when it started and how long the game's own work in it took.
// the slowest frame of the sample so far: its whole work, and how much of that was the game's
// own bookkeeping (the rest is drawing)
let worstWork = 0;
let worstUpdate = 0;
// frames whose work alone took longer than a 60-a-second frame lasts
let heavy = 0;

// `updateMs` is the part of `workMs` spent moving the game on, before any drawing.
export function perfFrame(now: number, workMs: number, updateMs = 0) {
  if (!on) return;
  if (workMs > worstWork) {
    worstWork = workMs;
    worstUpdate = updateMs;
  }
  if (workMs > 16.7) heavy++;
  const gap = lastNow ? now - lastNow : 0;
  lastNow = now;
  if (!gap) return;
  // a long gap is the game coming back from being put away, not a slow frame
  if (gap > 1000) {
    pauses++;
    return;
  }
  since += gap / 1000;
  if (n < PERF.frames) {
    gaps[n] = gap;
    works[n] = workMs;
    n++;
  }
  if (since >= PERF.sample) {
    const s: Record<string, unknown> = summary();
    waiting.push(s);
    if (waiting.length > PERF.keep) waiting.shift();
    // the phone's readings arrive a moment later and join the same summary
    void deviceNow().then((d) => {
      if (d) s.phone = d;
    });
  }
}

// The game was paused or hidden: what is waiting goes out, and the next frame starts fresh.
export function perfPause() {
  lastNow = 0;
  if (on) send();
}

export function setPerf(to: boolean) {
  on = to;
  try {
    if (to) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    // private browsing: the switch lasts until the game closes
  }
  start();
}

function start() {
  window.clearInterval(sendTimer);
  if (!on) {
    watcher?.disconnect();
    watcher = null;
    waiting = [];
    return;
  }
  startedAt = performance.now();
  // a first reading, so the first summary has processor use to compare against
  void deviceNow();
  n = 0;
  since = 0;
  lastNow = 0;
  watch();
  sendTimer = window.setInterval(send, PERF.send * 1000);
}
start();

// For the Developer panel: whether reports are on and how many have gone out.
export function perfStatus() {
  if (!on) return 'Off.';
  return `On. This device is ${device()}. Reports sent: ${sent}${failed ? `, sends that failed: ${failed}` : ''}${waiting.length ? `, waiting to go: ${waiting.length}` : ''}.`;
}
