// The songs of the orbit soundtrack. The first SONGS_AT_START play from the start; every other
// region unlocks its own songs when it opens (`region` is the region's id in REGIONS). Kept in
// unlock order, grouped by region. Saves remember songs by id, so songs can be added anywhere.
// Files live in public/music (made from music/orbit by scripts/encode-music.py).
import { REGIONS } from './balance';

export interface Track { id: string; title: string; artist: string; region: string }

export const SONGS_AT_START = 4;

export const TRACKS: Track[] = [
  { id: 'adrift', title: 'Adrift', artist: 'Hanna Lindgren', region: 'belt' },
  { id: 'deja-vu', title: 'Deja Vu', artist: 'Auxjack', region: 'belt' },
  { id: 'yesterday', title: 'Yesterday', artist: 'Aventure', region: 'belt' },
  { id: 'moonlit-reverie', title: 'Moonlit Reverie', artist: 'Nick Petrov', region: 'belt' },
  { id: 'letting-go-of-the-day', title: 'Letting Go of the Day', artist: 'Hanna Lindgren', region: 'ember' },
  { id: 'orbit', title: 'Orbit', artist: 'Van Sandano', region: 'ember' },
  { id: 'unbreakable-resolve', title: 'Unbreakable Resolve', artist: 'Lunar Years', region: 'ember' },
  { id: 'inner-calm', title: 'Inner Calm', artist: 'Resonant Circuits', region: 'frost' },
  { id: 'pink-lotus', title: 'Pink Lotus', artist: 'Resonant Circuits', region: 'frost' },
  { id: 'echoes-from-the-mountain', title: 'Echoes From The Mountain', artist: 'Sound EGO', region: 'frost' },
  { id: 'soft-pine', title: 'Soft Pine', artist: 'Jobii', region: 'verdant' },
  { id: 'low-orbit', title: 'Low Orbit', artist: 'Jobii', region: 'verdant' },
  { id: 'silent-waves', title: 'Silent Waves', artist: 'Nick Petrov', region: 'verdant' },
  { id: 'sloth', title: 'Sloth', artist: 'Auxjack', region: 'sunforge' },
  { id: 'nostalgia', title: 'Nostalgia', artist: 'Aiyo', region: 'sunforge' },
  { id: 'sunlit-depths', title: 'Sunlit Depths', artist: 'Sound EGO', region: 'sunforge' },
  { id: 'sensai-masopi-sky', title: 'Sensai Masopi Sky', artist: 'DEX 1200', region: 'rift' },
  { id: 'empyrean', title: 'Empyrean', artist: 'Boone River', region: 'rift' },
  { id: 'embracing-the-sky', title: 'Embracing The Sky', artist: 'Nick Petrov', region: 'rift' },
  { id: 'breathing-room', title: 'Breathing Room', artist: 'Dylan Sitts', region: 'eon' },
  { id: 'cyberline', title: 'Cyberline', artist: 'Ben Elson', region: 'eon' },
  { id: 'against-all-odds', title: 'Against All Odds', artist: 'Nick Petrov', region: 'eon' },
];

// Saves that kept the soundtrack as numbers (the last song's position and a count of songs
// heard) counted along this list.
export const NUMBERED_SONGS = ['adrift', 'deja-vu', 'letting-go-of-the-day', 'orbit', 'inner-calm', 'pink-lotus', 'soft-pine', 'low-orbit', 'sloth', 'nostalgia', 'sensai-masopi-sky', 'empyrean', 'breathing-room', 'cyberline'];

// How many songs are unlocked, given which regions are open.
export const songsUnlocked = (open: (region: number) => boolean) =>
  TRACKS.filter((t) => open(REGIONS.findIndex((r) => r.id === t.region))).length;

export const trackUrl = (t: Track) => `music/${t.id}.m4a`;
