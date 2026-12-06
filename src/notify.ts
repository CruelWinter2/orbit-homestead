// Reminders on the phone while the game is closed: crops ripe, Ondra's shuttle landed, Kip
// back with a part, offline storage full, and daily supplies. They are scheduled on the device
// when the game goes into the background and cleared when it comes back, so nothing needs a
// server. Only the phone apps send them; the browser version never asks.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { COLONY } from './balance';
import type { Game } from './game';
import type { Homestead } from './homestead';
import { crop } from './homestead';

const IDS = { crops: 1, shuttle: 2, scout: 3, storage: 4, daily: 5 };
// Nothing goes off between 10pm and 8am; those wait until 8am.
const QUIET_FROM = 22;
const QUIET_TO = 8;

function polite(at: number): number {
  const d = new Date(at);
  const h = d.getHours();
  if (h >= QUIET_FROM) {
    d.setDate(d.getDate() + 1);
    d.setHours(QUIET_TO, 0, 0, 0);
  } else if (h < QUIET_TO) d.setHours(QUIET_TO, 0, 0, 0);
  return d.getTime();
}

function hourToday(now: number, hour: number, addDays = 0): number {
  const d = new Date(now);
  d.setDate(d.getDate() + addDays);
  d.setHours(hour, 0, 0, 0);
  return d.getTime();
}

export function initNotify(game: Game, home: Homestead) {
  const native = Capacitor.isNativePlatform();

  // What to send and when, from the save as it is right now.
  function plan(now = Date.now()) {
    const out: { id: number; at: number; title: string; body: string }[] = [];
    const add = (id: number, at: number, title: string, body: string) => {
      if (at > now + 60e3) out.push({ id, at: polite(at), title, body });
    };
    const growing = game.s.home.plots.filter((p) => p.crop && home.msLeft(p, now) > 0);
    if (growing.length) {
      const names = [...new Set(growing.map((p) => crop(p.crop!).plural))];
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
      add(IDS.crops, now + Math.max(...growing.map((p) => home.msLeft(p, now))), 'Harvest Time', `Your ${list} are ripe in the greenhouse.`);
    }
    if (game.colonyOpen()) {
      const r = game.rationReadyIn(now);
      if (r > 0) add(IDS.shuttle, now + r, 'Shipment Landed', `Ondra's supply shuttle is at the docks with ${COLONY.rationCrystals} Eon Crystals.`);
      const k = game.scoutReadyIn(now);
      if (k > 0) add(IDS.scout, now + k, 'Kip Is Back', 'Kip found a crafting part for you at the Supply Depot.');
    }
    add(IDS.storage, now + game.offlineHours() * 3600e3, 'Storage Full', 'Your fleet has filled its offline storage. Come collect your credits!');
    // daily supplies: tomorrow morning if today's are claimed, otherwise this evening
    const evening = hourToday(now, 18);
    const daily = game.dailyReady(now) && evening > now ? evening : hourToday(now, 10, 1);
    add(IDS.daily, daily, 'Daily Supplies', 'A new day of supplies is waiting for you.');
    return out;
  }

  async function clear() {
    await LocalNotifications.cancel({ notifications: Object.values(IDS).map((id) => ({ id })) });
  }

  async function schedule() {
    if (!native) return;
    try {
      await clear();
      if (!game.s.settings.notifications) return;
      const perm = await LocalNotifications.checkPermissions();
      if (perm.display !== 'granted') return;
      const list = plan();
      if (!list.length) return;
      await LocalNotifications.schedule({
        notifications: list.map((n) => ({ id: n.id, title: n.title, body: n.body, schedule: { at: new Date(n.at) } })),
      });
    } catch {
      // A phone that refuses reminders still plays normally.
    }
  }

  return {
    native,
    // Called when the game goes into the background.
    schedule: () => void schedule(),
    // Called when it comes back: reminders are only for while it's closed.
    clear: () => {
      if (native) void clear().catch(() => {});
    },
    // Asks for permission the first time it matters (after a gesture), never again after a no.
    askOnce: async () => {
      if (!native || !game.s.settings.notifications) return;
      try {
        const perm = await LocalNotifications.checkPermissions();
        if (perm.display === 'prompt' || perm.display === 'prompt-with-rationale') await LocalNotifications.requestPermissions();
      } catch {
        // ignore
      }
    },
    plan,
  };
}
