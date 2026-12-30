// Keeps a line of text on one line: while it is wider than its box its font shrinks, down to
// `min` pixels. The element must not wrap (white-space: nowrap) and must be held to its box's
// width (min-width: 0), so its overflow can be measured.
export function fitLine(e: HTMLElement, min = 6) {
  e.style.fontSize = '';
  let size = parseFloat(getComputedStyle(e).fontSize);
  for (let i = 0; i < 8 && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 0.5 && size > min; i++) {
    size = Math.max(min, Math.floor(size * (e.clientWidth / e.scrollWidth) * 4) / 4);
    e.style.fontSize = `${size}px`;
  }
}

// Fits every line matching `lines` inside `box`, now and whenever the box's width changes.
export function keepLinesFit(box: HTMLElement, lines: string, min = 6) {
  let seen = 0;
  new ResizeObserver(() => {
    const w = box.clientWidth;
    if (!w || w === seen) return;
    seen = w;
    box.querySelectorAll<HTMLElement>(lines).forEach((e) => fitLine(e, min));
  }).observe(box);
}
