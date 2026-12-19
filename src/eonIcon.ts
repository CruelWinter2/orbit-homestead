// The always-on crystal counters draw their Eon Crystal from stacked layers, one per moving part,
// so the glow, flare, wisp and twinkles animate on the graphics chip. Moving parts inside a single
// SVG make the browser redo the whole page's style and layout every frame.
// Other copies of the icon (in menus) keep using the #i-crystal symbol as it is.

const NS = 'http://www.w3.org/2000/svg';
const LAYERS = [
  ['eon-l-glow', '<circle cx="16" cy="16" r="16" fill="url(#eonx-glow)"/>'],
  ['eon-l-flare', '<path d="M16 -4 Q16.8 15.2 36 16 Q16.8 16.8 16 36 Q15.2 16.8 -4 16 Q15.2 15.2 16 -4 Z" fill="#eafaff"/>'],
  ['', '<use href="#i-crystal-body" width="32" height="32"/>'],
  ['eon-l-core', '<circle cx="16" cy="14" r="5" fill="url(#eonx-core)"/>'],
  ['eon-l-spin', '<path d="M16 9.5 Q19.5 12 16 14 Q12.5 16 16 18.5" fill="none" stroke="#ffffff" stroke-width="1.3" stroke-linecap="round" opacity=".9"/>'],
  ['eon-l-spark', '<path d="M26 2.5 Q26 5 28.5 5 Q26 5 26 7.5 Q26 5 23.5 5 Q26 5 26 2.5 Z" fill="#fff"/>'],
  ['eon-l-spark2', '<path d="M5 23 Q5 24.6 6.6 24.6 Q5 24.6 5 26.2 Q5 24.6 3.4 24.6 Q5 24.6 5 23 Z" fill="#fff"/>'],
];

// Swaps each counter's crystal icon under `root` for the layered one.
export function liveCrystals(root: ParentNode = document) {
  root.querySelectorAll<SVGSVGElement>('.wallet .pill > svg, #lit-wallet .pill > svg').forEach((svg) => {
    if (!svg.querySelector(':scope > use[href="#i-crystal"]')) return;
    const box = document.createElement('span');
    box.className = 'eon-live';
    box.setAttribute('aria-hidden', 'true');
    for (const [cls, inner] of LAYERS) {
      const layer = document.createElementNS(NS, 'svg');
      layer.setAttribute('viewBox', '0 0 32 32');
      if (cls) layer.setAttribute('class', cls);
      layer.innerHTML = inner;
      box.append(layer);
    }
    svg.replaceWith(box);
  });
}
