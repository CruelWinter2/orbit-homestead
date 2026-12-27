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
  // three crystals riding a curling wave
  tide: {
    ground: '#14486b', glow: 'rgba(120,235,255,.7)',
    art: svg('<path d="M15 31 L10.5 20 L15 13 L19.5 20 Z" fill="#b99bff"/><path d="M33.5 31 L29 18.5 L33.5 11 L38 18.5 Z" fill="#b99bff"/><path d="M24 33 L17.5 16 L24 5 L30.5 16 Z" fill="#7fe3ff"/><path d="M24 5 L24 33 L17.5 16 Z" fill="#d9f8ff" stroke="none"/><path d="M24 33 L17.5 16 L24 5 L30.5 16 Z M17.5 16 L24 18.5 L30.5 16" fill="none" stroke-width="2"/>'
      + '<path d="M5 33 Q10 26.5 16 30.5 Q21 34 26 30 Q32 25.5 38 29.5 Q41 31.5 43 30 V36 Q38 44 24 44 Q10 44 5 36 Z" fill="#2fb7c9"/><path d="M9.5 36 Q14 32.5 19 35.5 Q24.5 38.5 30 34.8 Q34 32.4 38 34.5" fill="none" stroke="#c9fbff" stroke-width="2.4"/>'),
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

// The weekly dreadnought: an armoured blade of a warship seen from above, nose up, its main gun
// glowing, with swept red wings, four long guns and two engines. Each copy names its own shadings,
// so one that is hidden never takes them from another.
let daggers = 0;
export function dreadLogo(): string {
  const n = ++daggers;
  const u = (k: string) => `url(#dn${n}${k})`;
  const lin = (k: string, x1: number, y1: number, x2: number, y2: number, ...s: [number, string][]) => `<linearGradient id="dn${n}${k}" gradientUnits="userSpaceOnUse" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}">${s.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  const rad = (k: string, x: number, y: number, r: number, ...s: [number, string][]) => `<radialGradient id="dn${n}${k}" gradientUnits="userSpaceOnUse" cx="${x}" cy="${y}" r="${r}">${s.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</radialGradient>`;
  const defs = lin('l', 15, 6, 24, 38, [0, '#eee6ff'], [0.35, '#c3b2f2'], [1, '#8b76cc']) + lin('r', 24, 8, 33, 40, [0, '#a893e2'], [0.45, '#7c67ba'], [1, '#453478'])
    + lin('w', 5, 22, 16, 40, [0, '#ff9fa6'], [0.4, '#e0506a'], [1, '#86223f']) + lin('v', 43, 22, 32, 40, [0, '#f27284'], [0.4, '#bb3853'], [1, '#651832'])
    + lin('g', 0, 15, 0, 31, [0, '#ffffff'], [0.45, '#ccd4ec'], [1, '#7f88b0']) + lin('f', 0, 41.6, 0, 50, [0, '#ffe9b0'], [0.35, '#ff7a2a'], [0.75, '#e3203f'], [1, '#7d0b2c'])
    + lin('g2', 16, 0, 21.2, 0, [0, '#8d95b8'], [0.35, '#eef1fb'], [0.65, '#7c84a8'], [1, '#3f4566'])
    + lin('b', 20, 26, 28, 37, [0, '#9c88da'], [0.5, '#5f4c9c'], [1, '#33255f']) + rad('c', 24, 19.6, 3.4, [0, '#fff6e0'], [0.32, '#ffb39c'], [0.65, '#ff4f55'], [1, '#a31c36']);
  const both = (b: string) => b + `<g transform="matrix(-1 0 0 1 48 0)">${b}</g>`;
  const wing = (x: (v: number) => number) => `M${x(17)} 37 L${x(4.6)} 40.4 L${x(3.6)} 34.4 L${x(8.2)} 25.6 L${x(17)} 21 Z`;
  const left = (x: number) => x, right = (x: number) => 48 - x;
  const hull = 'M24 3.8 L30.4 15 L33 27 L31.8 37.6 L28.6 40 L24 38.2 L19.4 40 L16.2 37.6 L15 27 L17.6 15 Z';
  return `<svg viewBox="2.5 2.5 43 43" xmlns="http://www.w3.org/2000/svg"><defs>${defs}</defs><g stroke="${INK}" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round" fill="none"><g transform="translate(24 24) scale(0.9) translate(-24 -26.6)">`
    // engines, then the wing guns, then the wings over them
    + both(`<path d="M19.9 41.6 C21.4 43 21.5 44.8 20.9 46.2 C20.7 45.4 20.3 45 19.9 44.8 C19.9 46.6 19.6 48.2 18.6 50 C17.8 48.2 17.4 46.6 17.3 44.9 C16.9 45.1 16.5 45.6 16.2 46.4 C15.6 44.8 15.9 43 17.3 41.6 Z" fill="${u('f')}" stroke-width="1.5"/>`
      + `<path d="M17.3 37 H19.9 Q20.2 39.6 21.2 42 H16 Q17 39.6 17.3 37 Z" fill="${u('g2')}" stroke-width="1.5"/>`)
    + `<path d="${wing(left)}" fill="${u('w')}"/><path d="${wing(right)}" fill="${u('v')}"/>`
    + '<path d="M15.4 23.6 L9.6 26.8 L5.6 34.4" stroke="#ffd9db" stroke-width="1.1" stroke-opacity="0.85"/><path d="M32.6 23.6 L38.4 26.8 L42.4 34.4" stroke="#ffb0b6" stroke-width="1" stroke-opacity="0.55"/>'
    + '<path d="M5 37.6 L16 33.4 M43 37.6 L32 33.4" stroke-width="1" stroke-opacity="0.45"/>'
    + both(`<path d="M8 19.6 V30 M12.6 15.6 V26" stroke-width="3.8"/><path d="M8 20 V29.4 M12.6 16 V25.4" stroke="${u('g')}" stroke-width="1.5"/>`)
    + `<path d="M24 3.8 L17.6 15 L15 27 L16.2 37.6 L19.4 40 L24 38.2 Z" fill="${u('l')}" stroke="none"/><path d="M24 3.8 L30.4 15 L33 27 L31.8 37.6 L28.6 40 L24 38.2 Z" fill="${u('r')}" stroke="none"/><path d="${hull}"/>`
    // light along the left edge, a soft one inside the right
    + '<path d="M22.7 8 L18.9 15.4 L16.5 27 L17.3 35.6" stroke="#fff" stroke-width="0.9" stroke-opacity="0.75"/><path d="M31.4 27.4 L30.5 36.6" stroke="#c9b8f5" stroke-width="0.8" stroke-opacity="0.5"/>'
    // armour seams
    + '<path d="M15.5 24.2 L19.6 22.6 M32.5 24.2 L28.4 22.6 M18.2 14.6 L20.6 15.8 M29.8 14.6 L27.4 15.8" stroke-width="1.3" stroke-opacity="0.85"/>'
    + '<path d="M24 7.6 V12.4" stroke="#ff5a5f" stroke-width="1.8"/><path d="M24 7.8 V9.6" stroke="#ffc2b8" stroke-width="0.9"/>'
    + `<circle cx="24" cy="19.6" r="4.7" fill="#2a1d4e" stroke-width="1.7"/><circle cx="24" cy="19.6" r="3.2" fill="${u('c')}" stroke="none"/><path d="M22.2 18.6 Q22.7 17.4 24 17.2" stroke="#fff" stroke-width="0.8" stroke-opacity="0.9"/>`
    + `<path d="M24 26.6 L27.3 29.2 V34 L24 36.6 L20.7 34 V29.2 Z" fill="${u('b')}" stroke-width="1.6"/><path d="M24 29.8 V33.2" stroke="#ffd166" stroke-width="1.9"/><path d="M24 29.9 V31" stroke="#fff3cf" stroke-width="0.9"/></g></g></svg>`;
}
