// The orbit soundtrack: the unlocked songs play one after another in orbit, and go quiet in the
// colony (which has its own music) and while the app is away. Songs never overlap: one fades
// out, a moment of quiet follows, then the next fades in.
// A small player sits under the gear and Eco button: a disc, a pause/play button and a skip button.
// When a song starts, or the disc is tapped, a card with its title and artist rolls out of the
// player and back.
import { audioRunning, FADE_OUT_MS, graph } from './audio';
import { SONGS_AT_START, TRACKS, Track, trackUrl } from './tracks';
import { pressedIn } from './press';

// loudness of the songs against the game's sounds at full Music volume
const LEVEL = 0.38;
// between songs, in seconds: the end of a song fades over its last END_FADE, then GAP of quiet,
// then the next fades in over its own fadeIn (tracks.ts). Skipping fades out over SKIP_FADE with a SKIP_GAP.
const END_FADE = 3;
const GAP = 1.5;
const SKIP_FADE = 0.8;
const SKIP_GAP = 0.4;
const PAUSE_FADE = 0.4;
const RESUME_FADE = 1.2;
// how long the title card stays out before rolling back, in ms
const CARD_MS = 5000;
// how long the card waits before trying to roll back again while a finger is down on the player
const PRESS_WAIT_MS = 500;

export interface JukeboxHost {
  // how many songs are unlocked now
  unlocked: () => number;
  // what's kept in the save: the id of the last song started, the ids of songs played at least
  // once, and whether the player paused the music
  state: () => { song: string; songsHeard: string[]; songPaused: boolean };
  save: () => void;
  say: (text: string) => void;
}

interface Channel { el: HTMLAudioElement; gain: GainNode | null; track: number }

export class Jukebox {
  private ch: Channel[] = [];
  private cur = -1;
  private wired = false;
  private inOrbit = true;
  private musicOn = true;
  private visible = true;
  private playing = false;
  // set while one song fades out and the quiet before the next passes
  private advancing = false;
  private gapTimer = 0;
  reduceMotion = false;
  eco = false;
  private cardTimer = 0;
  private root = document.getElementById('np')!;
  private info = this.root.querySelector<HTMLElement>('.np-info')!;
  private foldTimer = 0;
  // the open card's long lines panning across, and how long one pass there and back takes
  private pans: Animation[] = [];
  private panMs = 0;
  private rollAnim: Animation | null = null;
  private disc = this.root.querySelector<HTMLElement>('.np-disc')!;
  private toggleBtn = document.getElementById('np-toggle') as HTMLButtonElement;
  private nextBtn = document.getElementById('np-next') as HTMLButtonElement;

  constructor(private host: JukeboxHost) {
    for (let i = 0; i < 2; i++) {
      const el = new Audio();
      el.preload = 'auto';
      el.setAttribute('playsinline', '');
      this.ch.push({ el, gain: null, track: -1 });
    }
    this.toggleBtn.addEventListener('click', () => this.setPaused(!this.host.state().songPaused));
    this.nextBtn.addEventListener('click', () => this.next());
    // the phone's own media controls (lock screen, notification shade) work the same buttons
    const ms = 'mediaSession' in navigator ? navigator.mediaSession : null;
    if (ms) {
      const on = (a: MediaSessionAction, fn: MediaSessionActionHandler | null) => {
        try {
          ms.setActionHandler(a, fn);
        } catch {
          // a browser that doesn't know this action simply doesn't show it
        }
      };
      on('play', () => this.setPaused(false));
      on('pause', () => this.setPaused(true));
      on('stop', () => this.setPaused(true));
      on('nexttrack', () => this.next());
    }
    // tapping the disc shows what's playing
    this.disc.addEventListener('click', () => {
      const c = this.ch[this.cur];
      if (c && c.track >= 0) this.showCard(TRACKS[c.track], false, true);
    });
    window.setInterval(() => this.tick(), 250);
    this.refresh();
  }

  private next() {
    const st = this.host.state();
    if (st.songPaused) {
      st.songPaused = false;
      this.host.save();
    }
    this.advance(SKIP_FADE, SKIP_GAP);
  }

  setOrbit(on: boolean) {
    this.inOrbit = on;
    this.refresh();
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    this.refresh();
  }

  // The Music volume setting, 0 to 1. The playing song follows it straight away.
  private volume = 1;
  setVolume(v: number) {
    if (v === this.volume) return;
    this.volume = v;
    const c = this.ch[this.cur];
    if (c && this.playing) this.fade(c, this.level(), 0.15);
  }
  private level() {
    return LEVEL * this.volume;
  }

  // Leaving the app or the screen turning off stops the song as soon as the sound engine's own
  // quick fade out is over; coming back carries on where it stopped, rising from silence.
  private stopTimer = 0;
  setVisible(on: boolean) {
    this.visible = on;
    if (!on) {
      window.clearTimeout(this.gapTimer);
      this.advancing = false;
      window.clearTimeout(this.stopTimer);
      this.stopTimer = window.setTimeout(() => {
        if (!this.visible) for (const c of this.ch) c.el.pause();
      }, FADE_OUT_MS);
      this.playing = false;
      this.refresh();
      return;
    }
    this.tick();
  }

  // Pauses or resumes at the player's request; remembered in the save.
  setPaused(paused: boolean) {
    this.host.state().songPaused = paused;
    this.host.save();
    this.refresh();
    this.tick();
  }

  // Phones only let a sound start from a tap the first time, so the first taps start each player
  // once (silently, through the game's sound) and stop it again.
  private primed = false;
  prime() {
    if (this.primed || !this.wire()) return;
    this.primed = true;
    this.ch.forEach((c, k) => {
      if (!c.el.src) c.el.src = trackUrl(TRACKS[0]);
      c.el
        .play()
        .then(() => {
          if (!(this.playing && k === this.cur)) c.el.pause();
        })
        .catch(() => {
          this.primed = false;
        });
    });
  }

  private wanted() {
    return this.musicOn && this.inOrbit && this.visible && !this.host.state().songPaused;
  }

  // Sends both players through the game's sound so the volume slider and sound switch apply.
  private wire(): boolean {
    if (this.wired) return true;
    const a = graph();
    if (!a) return false;
    for (const c of this.ch) {
      const src = a.ctx.createMediaElementSource(c.el);
      c.gain = a.ctx.createGain();
      c.gain.gain.value = 0;
      src.connect(c.gain).connect(a.master);
    }
    this.wired = true;
    return true;
  }

  // A song starting from silence rises on an eased curve (gain follows the square of time), which
  // sounds like an even swell rather than a jump up followed by a crawl.
  private fadeIn(c: Channel, to: number, secs: number) {
    const a = graph();
    if (!a || !c.gain) return;
    const t = a.ctx.currentTime;
    c.gain.gain.cancelScheduledValues(t);
    c.gain.gain.setValueAtTime(0, t);
    // short straight steps (rather than one curve) so a pause or skip mid-rise can cancel them
    for (let k = 1; k <= 16; k++) c.gain.gain.linearRampToValueAtTime(to * (k / 16) ** 2, t + (secs * k) / 16);
  }

  private fade(c: Channel, to: number, secs: number) {
    const a = graph();
    if (!a || !c.gain) return;
    const t = a.ctx.currentTime;
    c.gain.gain.cancelScheduledValues(t);
    c.gain.gain.setValueAtTime(c.gain.gain.value, t);
    c.gain.gain.linearRampToValueAtTime(to, t + secs);
  }

  // The song to play after the current one: an unlocked song nobody has heard yet comes first,
  // otherwise the next unlocked song in order.
  private nextTrack(): { i: number; fresh: boolean } {
    const st = this.host.state();
    const n = Math.max(1, Math.min(TRACKS.length, this.host.unlocked()));
    const unheard = TRACKS.slice(0, n).findIndex((t) => !st.songsHeard.includes(t.id));
    if (unheard >= 0) return { i: unheard, fresh: unheard >= SONGS_AT_START };
    return { i: (TRACKS.findIndex((t) => t.id === st.song) + 1) % n, fresh: false };
  }

  // The save changed under the player (a new game or a loaded save). A song that save hasn't
  // unlocked gives way at once, with a quick fade, to one it has.
  resync() {
    const c = this.ch[this.cur];
    if (!c || c.track < 0) return;
    const n = Math.max(1, Math.min(TRACKS.length, this.host.unlocked()));
    if (c.track < n) return;
    if (this.advancing || !c.el.paused) {
      this.advance(SKIP_FADE, SKIP_GAP);
      return;
    }
    // stopped (paused, away or in the colony): forget it, and the next song is an unlocked one
    c.track = -1;
    this.playing = false;
    this.refresh();
  }

  // Fades the current song out over `fadeOut` seconds, waits `gap` seconds, then starts the next.
  private advance(fadeOut: number, gap: number) {
    if (!this.wire()) return;
    window.clearTimeout(this.gapTimer);
    const old = this.ch[this.cur];
    const sounding = old && old.track >= 0 && !old.el.paused;
    if (!sounding) {
      this.startNext();
      return;
    }
    this.advancing = true;
    this.fade(old, 0, fadeOut);
    this.gapTimer = window.setTimeout(() => {
      old.el.pause();
      this.startNext();
    }, (fadeOut + gap) * 1000);
  }

  private startNext() {
    const { i, fresh } = this.nextTrack();
    const st = this.host.state();
    this.cur = this.cur === 0 ? 1 : 0;
    const nc = this.ch[this.cur];
    nc.track = i;
    nc.el.src = trackUrl(TRACKS[i]);
    nc.el.currentTime = 0;
    this.advancing = false;
    this.playing = false;
    if (this.wanted()) {
      nc.el.play().catch(() => (this.playing = false));
      this.fadeIn(nc, this.level(), TRACKS[i].fadeIn);
      this.playing = true;
    }
    st.song = TRACKS[i].id;
    if (!st.songsHeard.includes(st.song)) st.songsHeard.push(st.song);
    this.host.save();
    this.showCard(TRACKS[i], fresh);
    this.refresh();
  }

  private tick() {
    if (document.hidden) return;
    const want = this.wanted();
    const c = this.ch[this.cur];
    if (want) {
      // nothing starts before the first tap has woken the game's sound
      if (!audioRunning()) return;
      if (this.advancing) return;
      if (!c || c.track < 0) {
        this.startNext();
        return;
      }
      if (!this.playing) {
        if (!this.wire()) return;
        const stopped = c.el.paused;
        c.el.play().catch(() => (this.playing = false));
        if (stopped) this.fadeIn(c, this.level(), RESUME_FADE);
        else this.fade(c, this.level(), RESUME_FADE);
        this.playing = true;
        this.refresh();
      }
      // a song nearing its end fades out over what's left of it, then the next one follows
      const left = c.el.duration - c.el.currentTime;
      if (isFinite(left) && (left < END_FADE || c.el.ended)) this.advance(Math.max(0.1, left), GAP);
    } else if (this.playing && c) {
      this.playing = false;
      this.fade(c, 0, PAUSE_FADE);
      const el = c.el;
      window.setTimeout(() => {
        if (!this.wanted()) el.pause();
      }, PAUSE_FADE * 1000 + 50);
      this.refresh();
    }
  }

  // Rolls the title card out of the player, holds it, then rolls it back in.
  // `asked` is a tap on the disc: the card shows even while paused.
  private showCard(t: Track, fresh: boolean, asked = false) {
    const title = this.root.querySelector('.np-title')!, artist = this.root.querySelector('.np-artist')!;
    const same = title.textContent === t.title && artist.textContent === t.artist && this.root.classList.contains('fresh') === fresh;
    this.root.classList.toggle('fresh', fresh);
    title.textContent = t.title;
    artist.textContent = t.artist;
    this.root.setAttribute('aria-label', `Music: ${t.title} by ${t.artist}`);
    this.nextBtn.setAttribute('aria-label', 'Next song');
    if (!this.wanted() && !asked) return;
    this.host.say(`${fresh ? 'New song unlocked' : 'Now playing'}: ${t.title} by ${t.artist}`);
    window.clearTimeout(this.cardTimer);
    if (same && asked && this.root.classList.contains('open')) {
      // already showing: keep the card still, give the disc one more turn and restart the wait
      this.spinDisc(true, this.reduceMotion ? 900 : 650, 'cubic-bezier(0.22, 1, 0.36, 1)');
      this.holdCard(CARD_MS);
    } else this.roll(true);
  }

  // Keeps the card out for at least `ms`, and always long enough for a long line to pan across
  // and back once.
  private holdCard(ms: number) {
    window.clearTimeout(this.cardTimer);
    this.cardTimer = window.setTimeout(() => {
      // the card stays out while a finger is down on the player, so its buttons do not slide away
      if (pressedIn(this.root)) this.holdCard(PRESS_WAIT_MS);
      else this.roll(false);
    }, Math.max(ms, this.panMs + 400));
  }

  private roll(open: boolean) {
    const text = this.info.firstElementChild as HTMLElement;
    this.stopPans();
    this.rollAnim?.cancel();
    // the card's open width is the title's own, capped by the room in the top bar; the lines
    // never wrap, so this is the same width the card keeps once open
    const from = this.info.getBoundingClientRect().width;
    this.info.style.width = `${from}px`;
    const to = open ? text.getBoundingClientRect().width : 0;
    this.root.classList.toggle('open', open);
    // with bigger text the open card is taller than the pill; it folds back down once rolled up
    window.clearTimeout(this.foldTimer);
    this.root.classList.toggle('closing', !open);
    // with reduced motion the card still rolls, only slower and evened out, and the words fade in
    // place instead of sliding
    const calm = this.reduceMotion;
    const ease = calm ? 'ease-in-out' : open ? 'cubic-bezier(0.22, 1, 0.36, 1)' : 'cubic-bezier(0.55, 0, 0.75, 0.3)';
    const ms = calm ? (open ? 900 : 750) : open ? 650 : 500;
    if (!open) this.foldTimer = window.setTimeout(() => this.root.classList.remove('closing'), ms);
    const roll = this.info.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: ms, easing: ease });
    this.rollAnim = roll;
    this.info.style.width = `${to}px`;
    if (open) {
      this.holdCard(CARD_MS);
      // once out, the card follows the title's width by itself and long lines start panning
      roll.onfinish = () => {
        if (this.rollAnim !== roll) return;
        this.info.style.width = 'auto';
        this.startPans();
        this.holdCard(CARD_MS - ms);
      };
    }
    // the disc rolls along as the card unrolls, and back the other way as it rolls up
    this.spinDisc(open, calm ? 900 : ms, ease);
    // the words slide in as it opens and fade out over the whole roll back, never cut short
    const shift = calm ? ['none', 'none'] : open ? ['translateX(-14px)', 'none'] : ['none', 'translateX(-10px)'];
    text.animate([{ opacity: open ? 0 : 1, transform: shift[0] }, { opacity: open ? 1 : 0, transform: shift[1] }], { duration: ms, easing: open ? ease : 'ease-in', fill: 'forwards' });
  }

  // A line wider than the card waits, pans slowly until its end shows, waits again and slides
  // back, over and over while the card is out (slower with reduced motion).
  private startPans() {
    const speed = this.reduceMotion ? 20 : 30;
    this.panMs = 0;
    for (const lane of this.info.querySelectorAll<HTMLElement>('.np-lane')) {
      const line = lane.firstElementChild as HTMLElement;
      const over = line.offsetWidth - lane.clientWidth;
      lane.classList.toggle('long', over > 1);
      if (over <= 1) continue;
      const x = over + 8;
      const wait = 1300, go = (x / speed) * 1000, stay = 1500, back = go / 2;
      const T = wait + go + stay + back;
      this.panMs = Math.max(this.panMs, T);
      this.pans.push(line.animate([
        { transform: 'none', offset: 0 },
        { transform: 'none', offset: wait / T, easing: 'ease-in-out' },
        { transform: `translateX(${-x}px)`, offset: (wait + go) / T },
        { transform: `translateX(${-x}px)`, offset: (wait + go + stay) / T, easing: 'ease-in-out' },
        { transform: 'none', offset: 1 },
      ], { duration: T, iterations: Infinity }));
    }
  }

  private stopPans() {
    this.pans.forEach((a) => a.cancel());
    this.pans = [];
    this.panMs = 0;
    this.info.querySelectorAll('.np-lane.long').forEach((l) => l.classList.remove('long'));
  }

  // One full turn of the disc, forwards or back (reduced motion passes a slower, gentler turn).
  private spinDisc(forward: boolean, ms: number, easing: string) {
    this.disc.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${forward ? 360 : -360}deg)` }], { duration: ms, easing });
  }

  // Shows the player only where the songs play, and keeps its buttons in step.
  private refresh() {
    const st = this.host.state();
    this.root.hidden = !this.musicOn || !this.inOrbit;
    const paused = st.songPaused;
    this.toggleBtn.setAttribute('aria-label', paused ? 'Play music' : 'Pause music');
    this.toggleBtn.querySelector('use')!.setAttribute('href', paused ? '#i-play' : '#i-pause');
    this.root.classList.toggle('spinning', this.playing);
    this.root.classList.toggle('calm', this.reduceMotion || this.eco);
    this.mediaInfo();
  }

  // What the phone's media player shows: the song, its artist and the game's cover (a wide
  // picture, since Android stretches it across the whole player card).
  private shownTrack = -2;
  private mediaInfo() {
    if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    const ms = navigator.mediaSession;
    ms.playbackState = this.playing ? 'playing' : 'paused';
    const k = this.ch[this.cur]?.track ?? -1;
    if (k === this.shownTrack) return;
    this.shownTrack = k;
    const t = k >= 0 ? TRACKS[k] : null;
    const cover = new URL('media-cover.jpg', document.baseURI).href;
    ms.metadata = new MediaMetadata({
      title: t ? t.title : 'Orbit Homestead',
      artist: t ? t.artist : '',
      album: 'Orbit Homestead',
      artwork: [{ src: cover, sizes: '2048x1024', type: 'image/jpeg' }],
    });
  }
}
