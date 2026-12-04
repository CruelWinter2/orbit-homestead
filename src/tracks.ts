// The songs of the orbit soundtrack, in the order they unlock: the first SONGS_AT_START play from
// the start, then each region opened adds the next one. Files live in public/music (made from
// music/orbit by scripts/encode-music.sh).
export interface Track { id: string; title: string; artist: string }

export const SONGS_AT_START = 3;

export const TRACKS: Track[] = [
  { id: 'letting-go-of-the-day', title: 'Letting Go of the Day', artist: 'Hanna Lindgren' },
  { id: 'adrift', title: 'Adrift', artist: 'Hanna Lindgren' },
  { id: 'ambient-movements', title: 'Ambient Movements', artist: 'Elm Lake' },
  { id: 'empyrean', title: 'Empyrean', artist: 'Boone River' },
  { id: 'inner-calm', title: 'Inner Calm', artist: 'Resonant Circuits' },
  { id: 'sensai-masopi-sky', title: 'Sensai Masopi Sky', artist: 'DEX 1200' },
  { id: 'low-orbit', title: 'Low Orbit', artist: 'Jobii' },
  { id: 'nostalgia', title: 'Nostalgia', artist: 'Aiyo' },
  { id: 'orbit', title: 'Orbit', artist: 'Van Sandano' },
  { id: 'pink-lotus', title: 'Pink Lotus', artist: 'Resonant Circuits' },
  { id: 'soft-pine', title: 'Soft Pine', artist: 'Jobii' },
  { id: 'sloth', title: 'Sloth', artist: 'Auxjack' },
];

// How many songs are unlocked with this many regions open (the Belt counts as one).
export const songsUnlocked = (regionsOpen: number) => Math.min(TRACKS.length, SONGS_AT_START + Math.max(0, regionsOpen - 1));

export const trackUrl = (t: Track) => `music/${t.id}.m4a`;
