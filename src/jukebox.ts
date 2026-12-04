// The orbit soundtrack: the unlocked songs play one after another in orbit, fading into each
// other, and go quiet in the colony (which has its own music) and while the app is away.
// A small player sits under the Eco button: a disc, a pause/play button and a skip button.
// When a song starts, a card with its title and artist rolls out of the player and back.
import { audioRunning, graph } from './audio';
import { SONGS_AT_START, TRACKS, Track, trackUrl } from './tracks';

// loudness of the songs against the game's sounds at full Music volume, and fade lengths in seconds
const LEVEL = 0.3;
const CROSSFADE = 4;
const SKIP_FADE = 1.2;
const PAUSE_FADE = 0.4;
// how long the title card stays out before rolling back, in ms
const CARD_MS = 5000;

export interface JukeboxHost {
  // how many songs are unlocked now
  unlocked: () => number;
  // what's kept in the save: the last song started, how many unlocked songs have been played
  // at least once, and whether the player paused the music
  state: () => { song: number; songsHeard: number; songPaused: boolean };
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
  private advancing = false;
  reduceMotion = false;
  eco = false;
  private cardTimer = 0;
  private root = document.getElementById('np')!;
  private info = this.root.querySelector<HTMLElement>('.np-info')!;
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
    this.nextBtn.addEventListener('click', () => {
      const st = this.host.state();
      if (st.songPaused) {
        st.songPaused = false;
        this.host.save();
      }
      this.advance(SKIP_FADE);
    });
    window.setInterval(() => this.tick(), 250);
    this.refresh();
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

  setVisible(on: boolean) {
    this.visible = on;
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
    if (st.songsHeard < n) return { i: Math.max(st.songsHeard, 0), fresh: st.songsHeard >= SONGS_AT_START };
    return { i: (st.song + 1) % n, fresh: false };
  }

  private advance(fadeSecs: number) {
    if (!this.wire()) return;
    const { i, fresh } = this.nextTrack();
    const st = this.host.state();
    const old = this.ch[this.cur];
    const nc = this.ch[this.cur === 0 ? 1 : 0];
    this.cur = this.cur === 0 ? 1 : 0;
    nc.track = i;
    nc.el.src = trackUrl(TRACKS[i]);
    nc.el.currentTime = 0;
    this.advancing = false;
    if (this.wanted()) {
      nc.el.play().catch(() => (this.playing = false));
      this.fade(nc, this.level(), Math.min(2, fadeSecs));
      this.playing = true;
    }
    if (old && old.track >= 0) {
      this.fade(old, 0, fadeSecs);
      const el = old.el;
      window.setTimeout(() => {
        if (this.ch[this.cur].el !== el) el.pause();
      }, fadeSecs * 1000 + 100);
    }
    st.song = i;
    st.songsHeard = Math.max(st.songsHeard, i + 1);
    this.host.save();
    this.showCard(TRACKS[i], fresh);
    this.refresh();
  }

  private tick() {
    const want = this.wanted();
    const c = this.ch[this.cur];
    if (want) {
      // nothing starts before the first tap has woken the game's sound
      if (!audioRunning()) return;
      if (!c || c.track < 0) {
        this.advance(0.1);
        return;
      }
      if (!this.playing) {
        if (!this.wire()) return;
        c.el.play().catch(() => (this.playing = false));
        this.fade(c, this.level(), 1.2);
        this.playing = true;
        this.refresh();
      }
      // a song nearing its end fades into the next one
      const left = c.el.duration - c.el.currentTime;
      if (!this.advancing && isFinite(left) && (left < CROSSFADE || c.el.ended)) {
        this.advancing = true;
        this.advance(CROSSFADE);
      }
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
  private showCard(t: Track, fresh: boolean) {
    this.root.querySelector('.np-label')!.textContent = 'NEW';
    this.root.classList.toggle('fresh', fresh);
    this.root.querySelector('.np-title')!.textContent = t.title;
    this.root.querySelector('.np-artist')!.textContent = t.artist;
    this.root.setAttribute('aria-label', `Music: ${t.title} by ${t.artist}`);
    this.nextBtn.setAttribute('aria-label', 'Next song');
    if (!this.wanted()) return;
    this.host.say(`${fresh ? 'New song unlocked' : 'Now playing'}: ${t.title} by ${t.artist}`);
    window.clearTimeout(this.cardTimer);
    this.roll(true);
    this.cardTimer = window.setTimeout(() => this.roll(false), CARD_MS);
  }

  private roll(open: boolean) {
    const text = this.info.firstElementChild as HTMLElement;
    const to = open ? text.getBoundingClientRect().width : 0;
    const from = this.info.getBoundingClientRect().width;
    this.root.classList.toggle('open', open);
    if (this.reduceMotion) {
      this.info.style.width = `${to}px`;
      return;
    }
    const ease = open ? 'cubic-bezier(0.22, 1, 0.36, 1)' : 'cubic-bezier(0.55, 0, 0.75, 0.3)';
    const ms = open ? 650 : 500;
    this.info.animate([{ width: `${from}px` }, { width: `${to}px` }], { duration: ms, easing: ease });
    this.info.style.width = `${to}px`;
    // the disc rolls along as the card unrolls, and back the other way as it rolls up
    this.disc.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${open ? 360 : -360}deg)` }], { duration: ms, easing: ease });
    text.animate(open ? [{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }] : [{ opacity: 1 }, { opacity: 0 }], { duration: open ? ms : 220, easing: 'ease-out', fill: 'none' });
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
  }
}
