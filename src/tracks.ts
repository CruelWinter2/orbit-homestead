// The songs of the orbit soundtrack. The first SONGS_AT_START play from the start; every other
// region unlocks its own songs when it opens (`region` is the region's id in REGIONS). Kept in
// unlock order, grouped by region. Saves remember songs by id, so songs can be added anywhere.
// Files live in public/music (made from music/orbit by scripts/encode-music.py).
import { REGIONS } from './balance';

// fadeIn: seconds the game takes to bring the song up from silence when it starts. Songs whose
// recording already rises in (Letting Go of the Day, Nostalgia, Sensai Masopi Sky, Empyrean)
// get a short one, so the whole rise heard stays between 1 and 7 seconds.
export interface Track { id: string; title: string; artist: string; region: string; fadeIn: number }

export const SONGS_AT_START = 4;

export const TRACKS: Track[] = [
  // the main theme: first in the list, so it's the first song a new player hears
  { id: 'moonlit-reverie', title: 'Moonlit Reverie', artist: 'Nick Petrov', region: 'belt', fadeIn: 2.5 },
  { id: 'adrift', title: 'Adrift', artist: 'Hanna Lindgren', region: 'belt', fadeIn: 2 },
  { id: 'deja-vu', title: 'Deja Vu', artist: 'Auxjack', region: 'belt', fadeIn: 1.5 },
  { id: 'yesterday', title: 'Yesterday', artist: 'Aventure', region: 'belt', fadeIn: 2 },
  { id: 'letting-go-of-the-day', title: 'Letting Go of the Day', artist: 'Hanna Lindgren', region: 'ember', fadeIn: 1 },
  { id: 'orbit', title: 'Orbit', artist: 'Van Sandano', region: 'ember', fadeIn: 1.5 },
  { id: 'unbreakable-resolve', title: 'Unbreakable Resolve', artist: 'Lunar Years', region: 'ember', fadeIn: 1 },
  { id: 'inner-calm', title: 'Inner Calm', artist: 'Resonant Circuits', region: 'frost', fadeIn: 2.5 },
  { id: 'pink-lotus', title: 'Pink Lotus', artist: 'Resonant Circuits', region: 'frost', fadeIn: 2 },
  { id: 'echoes-from-the-mountain', title: 'Echoes From The Mountain', artist: 'Sound EGO', region: 'frost', fadeIn: 2.5 },
  { id: 'soft-pine', title: 'Soft Pine', artist: 'Jobii', region: 'verdant', fadeIn: 2 },
  { id: 'low-orbit', title: 'Low Orbit', artist: 'Jobii', region: 'verdant', fadeIn: 1.5 },
  { id: 'silent-waves', title: 'Silent Waves', artist: 'Nick Petrov', region: 'verdant', fadeIn: 2 },
  { id: 'sloth', title: 'Sloth', artist: 'Auxjack', region: 'sunforge', fadeIn: 1.5 },
  { id: 'nostalgia', title: 'Nostalgia', artist: 'Aiyo', region: 'sunforge', fadeIn: 1 },
  { id: 'sunlit-depths', title: 'Sunlit Depths', artist: 'Sound EGO', region: 'sunforge', fadeIn: 2 },
  { id: 'sensai-masopi-sky', title: 'Sensai Masopi Sky', artist: 'DEX 1200', region: 'rift', fadeIn: 1 },
  { id: 'empyrean', title: 'Empyrean', artist: 'Boone River', region: 'rift', fadeIn: 1 },
  { id: 'embracing-the-sky', title: 'Embracing The Sky', artist: 'Nick Petrov', region: 'rift', fadeIn: 1.5 },
  { id: 'breathing-room', title: 'Breathing Room', artist: 'Dylan Sitts', region: 'eon', fadeIn: 1.5 },
  { id: 'cyberline', title: 'Cyberline', artist: 'Ben Elson', region: 'eon', fadeIn: 1 },
  { id: 'against-all-odds', title: 'Against All Odds', artist: 'Nick Petrov', region: 'eon', fadeIn: 1 },
];

// Saves that kept the soundtrack as numbers (the last song's position and a count of songs
// heard) counted along this list.
export const NUMBERED_SONGS = ['adrift', 'deja-vu', 'letting-go-of-the-day', 'orbit', 'inner-calm', 'pink-lotus', 'soft-pine', 'low-orbit', 'sloth', 'nostalgia', 'sensai-masopi-sky', 'empyrean', 'breathing-room', 'cyberline'];

// How many songs are unlocked, given which regions are open.
export const songsUnlocked = (open: (region: number) => boolean) =>
  TRACKS.filter((t) => open(REGIONS.findIndex((r) => r.id === t.region))).length;

export const trackUrl = (t: Track) => `music/${t.id}.m4a`;
