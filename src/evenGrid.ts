// Even rows for tile grids. A grid with the `even-grid` class and a --col-min width gets the column
// count that fills its rows equally: 15 tiles go 5, 5, 5 or 3 per row, never 4, 4, 4, 3. When no
// count up to what fits splits them evenly (within a quarter of the most that fit), rows differ by
// one at most and the last is centred. Fewer tiles than fit in a row keep a full row's tile size,
// centred, unless the grid also has `even-fill` (button rows), when they share the whole row.
// A --cols value fixes how many go across at every screen size (the weapon tiles: always 5).

function columnsFor(n: number, fit: number): number {
  if (n <= fit) return n;
  for (let c = fit; c >= Math.ceil(fit * 0.75); c--) if (n % c === 0) return c;
  return Math.ceil(n / Math.ceil(n / fit));
}

function layout(grid: HTMLElement) {
  const n = grid.children.length;
  const w = grid.clientWidth;
  if (!n || !w) return;
  const cs = getComputedStyle(grid);
  const min = parseFloat(cs.getPropertyValue('--col-min')) || 60;
  const gap = parseFloat(cs.columnGap) || 0;
  const fixed = parseInt(cs.getPropertyValue('--cols'), 10);
  const fit = fixed > 0 ? fixed : Math.max(1, Math.floor((w + gap) / (min + gap)));
  const cols = columnsFor(n, fit);
  // tiles are always the size they'd be in a row of `fit` (or `cols`, when that's more)
  const size = (w - gap * (Math.max(fit, cols) - 1)) / Math.max(fit, cols);
  const tile = n < fit && !grid.classList.contains('even-fill') ? size : (w - gap * (cols - 1)) / cols;
  const key = `${cols}/${tile.toFixed(1)}`;
  if (grid.dataset.even === key) return;
  grid.dataset.even = key;
  grid.style.gridTemplateColumns = `repeat(${cols}, ${tile.toFixed(2)}px)`;
  grid.style.justifyContent = 'center';
}

const sized = new ResizeObserver((list) => list.forEach((e) => layout(e.target as HTMLElement)));
const tracked = new WeakSet<Element>();

function track(root: ParentNode) {
  const found = root instanceof HTMLElement && root.matches('.even-grid') ? [root] : [];
  root.querySelectorAll?.<HTMLElement>('.even-grid').forEach((g) => found.push(g));
  for (const g of found) {
    if (!tracked.has(g)) {
      tracked.add(g);
      sized.observe(g);
    }
    layout(g);
  }
}

export function evenGrids() {
  track(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      m.addedNodes.forEach((n) => n instanceof HTMLElement && track(n));
      // a grid that gains or loses tiles lays out again
      if (m.target instanceof HTMLElement && m.target.matches('.even-grid')) layout(m.target);
    }
  }).observe(document.body, { childList: true, subtree: true });
}
