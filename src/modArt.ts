// A round logo for each of CONDITIONS, drawn to fill a badge (48 by 48), with the badge's own
// ground and glow.
const INK = '#1d1433';
const svg = (body: string) => `<svg viewBox="2.5 2.5 43 43"><g stroke="${INK}" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
// one tongue of flame, `n` of them set round the sun
const tongues = (n: number, d: string, fill: string, from = 0) => Array.from({ length: n }, (_, i) => `<path d="${d}" fill="${fill}" transform="rotate(${from + (i * 360) / n} 24 24)"/>`).join('');

export interface ModLogo { art: string; ground: string; glow: string }
export const MOD_LOGO: Record<string, ModLogo> = {
  // a sun with curling tongues of fire
  flare: {
    ground: '#7a2413', glow: 'rgba(255,150,60,.7)',
    art: svg(tongues(6, 'M18 14.5 Q19 7 27.5 3.5 Q25 9 30 14.5 Z', '#ff7a2a') + tongues(6, 'M19.5 15 Q20 9.5 26.5 6.5 Q24.8 11 29 15 Z', '#ffc53d', 30)
      + '<circle cx="24" cy="24" r="10.5" fill="#ffd76a"/><path d="M17.5 25.5 Q20 19 26 18" fill="none" stroke="#fff6d6" stroke-width="2.6"/><circle cx="28" cy="27.5" r="2" fill="#f0912a" stroke="none"/><circle cx="22.5" cy="30" r="1.3" fill="#f0912a" stroke="none"/>'),
  },
  // a cracked rock breaking apart
  debris: {
    ground: '#4a4351', glow: 'rgba(210,190,165,.55)',
    art: svg('<path d="M13 19 L20 10.5 L30 11.5 L34.5 19 L32 23.5 L35 29 L28 36 L17 35 L11.5 27.5 Z" fill="#a8927c"/><path d="M13 19 L20 10.5 L30 11.5 L24 16 L15.5 21 Z" fill="#cdb9a2" stroke="none"/><path d="M13 19 L20 10.5 L30 11.5 L34.5 19 L32 23.5 L35 29 L28 36 L17 35 L11.5 27.5 Z" fill="none"/>'
      + '<path d="M27 11.5 L24 19 L28.5 24 L23.5 29 L26 35.5" fill="none" stroke-width="2.6"/><circle cx="18" cy="26.5" r="2.3" fill="#7a6756" stroke="none"/>'
      + '<path d="M36.5 10 L42 11.5 L41.5 18 L36 16.5 Z" fill="#cdb9a2" stroke-width="2"/><path d="M37.5 27.5 L43 27 L42.5 33 L38 34 Z" fill="#a8927c" stroke-width="2"/><path d="M6.5 33.5 L12.5 34.5 L12 40.5 L7.5 40 Z" fill="#cdb9a2" stroke-width="2"/>'),
  },
  // a charged cloud with its bolt
  ion: {
    ground: '#123c78', glow: 'rgba(110,210,255,.7)',
    art: svg('<path d="M27.5 23 L17.5 35 L23.5 35 L20 44 L32.5 30.5 L26 30.5 L30.5 23 Z" fill="#ffe24a"/>'
      + '<path d="M13.5 27 Q6.5 27 7 20.5 Q7.5 15.5 13 15.5 Q14.5 7.5 22.5 7.5 Q29.5 7.5 31.5 13.5 Q40.5 12.5 41 20.5 Q41 27 34 27 Z" fill="#8fd8ff"/><path d="M12.5 19.5 Q14 19 15.5 19.5 M18.5 13.5 Q21 11.5 24 12.2" fill="none" stroke="#f1fcff" stroke-width="2.6"/>'
      + '<path d="M11.5 32 L9.5 36.5 M17 31 L14.5 36.5 M37 32 L35 36.5" fill="none" stroke="#7fe3ff" stroke-width="2.4"/>'),
  },
  // a two-armed swirl of gas round a bright heart
  mist: {
    ground: '#4b2278', glow: 'rgba(255,140,225,.65)',
    art: svg('<path d="M24 31 Q12 32 10.5 21.5 Q10.5 9.5 25 8 Q37.5 8.5 40 18 Q33 12.5 26 14.5 Q18 17 20 24 Z" fill="#ff8fd6"/><path d="M24 17 Q36 16 37.5 26.5 Q37.5 38.5 23 40 Q10.5 39.5 8 30 Q15 35.5 22 33.5 Q30 31 28 24 Z" fill="#7fd4ff"/>'
      + '<path d="M15 18.5 Q17 12.5 24 11.5" fill="none" stroke="#ffe0f4" stroke-width="2.2"/><path d="M33 29.5 Q31 35.5 24 36.5" fill="none" stroke="#e4f7ff" stroke-width="2.2"/>'
      + '<path d="M24 16 Q25.6 22.4 32 24 Q25.6 25.6 24 32 Q22.4 25.6 16 24 Q22.4 22.4 24 16 Z" fill="#fffbe8" stroke-width="1.8"/>'),
  },
  // a blazing meteor and two small ones
  meteors: {
    ground: '#3b1d52', glow: 'rgba(255,120,90,.65)',
    art: svg('<path d="M12.5 24.5 Q24 17 41 6.5 Q35.5 14 34.5 16 Q38 15 41.5 14.5 Q33 22 25.5 35 Z" fill="#ff6a3a"/><path d="M15.5 26 Q26 19.5 34 13.5 Q28.5 23 24 32 Z" fill="#ffc53d" stroke="none"/><circle cx="17.5" cy="30.5" r="8.5" fill="#c9a88c"/><circle cx="15" cy="28.5" r="2" fill="#8d6f5a" stroke="none"/><circle cx="20.5" cy="33" r="1.7" fill="#8d6f5a" stroke="none"/><circle cx="19.5" cy="27" r="1.1" fill="#8d6f5a" stroke="none"/>'
      + '<path d="M8.5 14.5 L16.5 8.5" stroke="#ff9f6a" stroke-width="3"/><circle cx="8.5" cy="14.5" r="2.6" fill="#ffd9a0" stroke-width="2"/><path d="M34.5 37 L41.5 31" stroke="#ff9f6a" stroke-width="3"/><circle cx="34.5" cy="37" r="2.6" fill="#ffd9a0" stroke-width="2"/>'),
  },
};
