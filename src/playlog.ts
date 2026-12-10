// Prototype play log. When the game runs as a published test page, it saves what happens
// in each session (progress, purchases, boss results, how players use steering and menus)
// to the page's own database so the balance can be tuned from real play.
// Outside that page (and in the store builds) it does nothing.
import type { Game } from './game';

type Db = {
  collection(path: string): { doc(id: string): { set(data: Record<string, unknown>): Promise<void> } };
};

interface LogEvent { t: number; k: string; [key: string]: unknown }

// Bumped with each published change so log entries can be matched to the rules they ran under.
const BUILD = '2026-12-09.131';
const FLUSH_SECONDS = 60;
const MAX_EVENTS = 150;

export class PlayLog {
  private db: Db | null = null;
  private session = `${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}-${Math.random().toString(36).slice(2, 6)}`;
  private started = performance.now();
  private seq = 0;
  private events: LogEvent[] = [];
  private counts: Record<string, number> = {};
  private dirty = false;

  constructor(private game: Game) {
    const claude = (window as unknown as { claude?: { use(name: string): Promise<unknown> } }).claude;
    if (!claude?.use) return;
    claude.use('db').then((db) => {
      this.db = (db as Db) ?? null;
      if (this.db) this.event('session-start', { ua: navigator.userAgent.slice(0, 120), w: innerWidth, h: innerHeight });
    }).catch(() => {});
    setInterval(() => this.flush(), FLUSH_SECONDS * 1000);
  }

  private now() {
    return Math.round((performance.now() - this.started) / 100) / 10;
  }

  event(k: string, data: Record<string, unknown> = {}) {
    this.events.push({ t: this.now(), k, ...data });
    if (this.events.length > MAX_EVENTS) this.events.shift();
    this.dirty = true;
  }

  count(name: string, n = 1) {
    this.counts[name] = (this.counts[name] ?? 0) + n;
    this.dirty = true;
  }

  status(): string {
    if (!this.db) return 'Not recording here. The log only records on the published game page.';
    return `Recording. Session ${this.session}, ${this.seq} part${this.seq === 1 ? '' : 's'} sent, ${this.events.length} events waiting.`;
  }

  private snapshot() {
    const g = this.game;
    const s = g.s;
    return {
      sector: s.sector,
      bestSector: s.bestSector,
      maxSector: s.maxSector,
      region: s.region,
      kills: s.kills,
      levels: { ...s.levels },
      credits: Math.round(s.credits),
      crystals: s.crystals,
      totalEarned: Math.round(s.totalEarned),
      incomePerSec: Math.round(g.incomePerSecond() * 100) / 100,
      dps: Math.round(g.dps() * 100) / 100,
      slots: [...s.slots],
      drones: s.drones,
      storage: g.storageCount(),
      shipSkin: s.shipSkin,
      droneSkin: s.droneSkin,
      pilot: s.pilot,
      settings: { ...s.settings },
    };
  }

  flush() {
    if (!this.db || !this.dirty) return;
    for (const k of Object.keys(this.counts)) this.counts[k] = Math.round(this.counts[k] * 10) / 10;
    const doc = {
      build: BUILD,
      session: this.session,
      part: this.seq,
      at: new Date().toISOString(),
      secondsIn: this.now(),
      snapshot: this.snapshot(),
      counts: this.counts,
      events: this.events,
    };
    const id = `${this.session}-${String(this.seq).padStart(3, '0')}`;
    this.seq++;
    this.events = [];
    this.counts = {};
    this.dirty = false;
    this.db.collection('playlog').doc(id).set(doc).catch(() => {
      // A refused write (not the owner, offline) just drops this batch.
    });
  }
}
