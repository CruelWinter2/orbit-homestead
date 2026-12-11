// Opening the game with ?debug on the address shows a box of plain text over the game: the
// browser, window and drawing sizes, and every error the page has hit, newest last. It can be
// read with a screen reader and copied. Without ?debug nothing here runs.
const on = /[?&#]debug\b/.test(location.search + location.hash);

const lines: string[] = [];
let box: HTMLElement | null = null;

function show() {
  if (!on) return;
  if (!box) {
    if (!document.body) return;
    box = document.createElement('section');
    box.id = 'debug-note';
    box.setAttribute('role', 'log');
    box.setAttribute('aria-label', 'Debug report');
    box.style.cssText = 'position:fixed;left:8px;right:8px;top:8px;max-height:45vh;overflow:auto;z-index:2147483647;'
      + 'background:#fff;color:#111;border:3px solid #111;border-radius:8px;padding:8px;'
      + 'font:13px/1.35 monospace;white-space:pre-wrap;user-select:text;-webkit-user-select:text;';
    document.body.append(box);
  }
  const app = document.getElementById('app')?.getBoundingClientRect();
  const canvas = document.querySelector('#app canvas') as HTMLCanvasElement | null;
  const about = [
    `Browser: ${navigator.userAgent}`,
    `Window: ${innerWidth} x ${innerHeight}, pixel ratio ${devicePixelRatio}, zoom ${getComputedStyle(document.documentElement).zoom}`,
    `Game area: ${app ? `${Math.round(app.width)} x ${Math.round(app.height)} at ${Math.round(app.x)}, ${Math.round(app.y)}` : 'missing'}`,
    `Canvas: ${canvas ? `${canvas.width} x ${canvas.height}` : 'missing'}, launch screen ${document.getElementById('launch') ? 'still up' : 'gone'}`,
    `Errors (${lines.length}):`,
  ];
  box.textContent = [...about, ...(lines.length ? lines : ['none'])].join('\n');
}

// Records an error once (the same message again only counts up), and refreshes the box.
const seen = new Map<string, number>();
export function noteError(where: string, e: unknown) {
  if (!on) return;
  const err = e instanceof Error ? e : null;
  const msg = `${where}: ${err ? `${err.name}: ${err.message}` : String(e)}`;
  const n = (seen.get(msg) ?? 0) + 1;
  seen.set(msg, n);
  if (n === 1 && lines.length < 30) lines.push(`${msg}${err?.stack ? `\n  ${err.stack.split('\n').slice(1, 4).map((s) => s.trim()).join('\n  ')}` : ''}`);
  show();
}

if (on) {
  window.addEventListener('error', (ev) => noteError('Page', ev.error ?? ev.message));
  window.addEventListener('unhandledrejection', (ev) => noteError('Promise', ev.reason));
  window.addEventListener('DOMContentLoaded', show);
  // the sizes change as the game starts and the window is resized
  setInterval(show, 2000);
}
