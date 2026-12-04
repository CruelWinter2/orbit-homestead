// The songs of the orbit soundtrack. The first SONGS_AT_START play from the start; each other song
// unlocks when its region opens (`region` is the region's id in REGIONS). Kept in unlock order.
// Files live in public/music (made from music/orbit by scripts/encode-music.sh).
import { REGIONS } from './balance';

export interface Track { id: string; title: string; artist: string; region: string }

export const SONGS_AT_START = 3;

export const TRACKS: Track[] = [
  { id: 'adrift', title: 'Adrift', artist: 'Hanna Lindgren', region: 'belt' },
  { id: 'ambient-movements', title: 'Ambient Movements', artist: 'Elm Lake', region: 'belt' },
  { id: 'low-orbit', title: 'Low Orbit', artist: 'Jobii', region: 'belt' },
  { id: 'letting-go-of-the-day', title: 'Letting Go of the Day', artist: 'Hanna Lindgren', region: 'ember' },
  { id: 'inner-calm', title: 'Inner Calm', artist: 'Resonant Circuits', region: 'frost' },
  { id: 'pink-lotus', title: 'Pink Lotus', artist: 'Resonant Circuits', region: 'coral' },
  { id: 'soft-pine', title: 'Soft Pine', artist: 'Jobii', region: 'verdant' },
  { id: 'sloth', title: 'Sloth', artist: 'Auxjack', region: 'sunforge' },
  { id: 'sensai-masopi-sky', title: 'Sensai Masopi Sky', artist: 'DEX 1200', region: 'rift' },
  { id: 'orbit', title: 'Orbit', artist: 'Van Sandano', region: 'prism' },
  { id: 'empyrean', title: 'Empyrean', artist: 'Boone River', region: 'storm' },
  { id: 'nostalgia', title: 'Nostalgia', artist: 'Aiyo', region: 'eon' },
];

// How many songs are unlocked, given which regions are open.
export const songsUnlocked = (open: (region: number) => boolean) =>
  TRACKS.filter((t) => open(REGIONS.findIndex((r) => r.id === t.region))).length;

export const trackUrl = (t: Track) => `music/${t.id}.m4a`;
