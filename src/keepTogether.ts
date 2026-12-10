// Tidies how text wraps, on the whole page and on text written later:
// - a short bracketed phrase like "(2 so far)" stays on one line (its spaces become no-break spaces);
//   phrases longer than MAX_CHARS are left alone so they can still wrap on a narrow phone
// - a sentence's first word is never left alone at the end of a line
// - text never ends on one lone word
// - left-aligned lists and longer text fill each line from the left; centered text and short labels keep even lines
const MAX_CHARS = 28;
const BRACKETED = new RegExp(`\\([^()\\n]{1,${MAX_CHARS}}\\)`, 'g');

// A new sentence's first word (and a short word after it, like "Tap a") is tied to what follows,
// so a line never ends on the lone first word of the next sentence.
const SENTENCE_START = /([.!?:]) (\S{1,10}) (?:(\S{1,3}) )?(?=\S)/g;

// The last two words of a longer text stay together when they are short enough to share a narrow
// column. Shorter labels keep even lines, which already avoids a lone last word.
const LAST_TWO = /(\S+) (\S+\s*)$/;
const LAST_TWO_MAX = 14;
// text that fills its lines sits in a wide box, so a longer last pair fits
const FILLED_LAST_TWO_MAX = 20;

// Left-aligned list items and text this long fill each line; shorter labels keep even lines.
const LONG_TEXT = 60;

const NBSP = '\u00a0';

// text that is code, not words on screen
const SKIP = new Set(['STYLE', 'SCRIPT', 'TEXTAREA']);

function fix(node: Text) {
  if (SKIP.has(node.parentNode?.nodeName ?? '')) return;
  const el = node.parentElement;
  const t = node.data;
  if (t.includes(' ')) {
    const filled = el?.dataset.fill !== undefined;
    const tie = (a: string, b: string) => (a + b.trim()).length < (filled ? FILLED_LAST_TWO_MAX : LAST_TWO_MAX) && (filled || t.length >= LONG_TEXT);
    const next = t
      .replace(BRACKETED, (m) => m.replace(/ /g, NBSP))
      .replace(SENTENCE_START, (_m, end, first, short) => `${end} ${first}${NBSP}${short ? short + NBSP : ''}`)
      .replace(LAST_TWO, (m, a, b) => (tie(a, b) ? `${a}${NBSP}${b}` : m));
    if (next !== t) node.data = next;
  }
  if (t.trim() && fillIfLeft(el)) fix(node);
}

const decided = new WeakSet<Element>();

// Marks left-aligned lists and long text to fill each line; true when it was just marked.
function fillIfLeft(el: HTMLElement | null) {
  if (!el || !el.isConnected || decided.has(el)) return false;
  const own = [...el.childNodes].reduce((n, c) => n + (c.nodeType === Node.TEXT_NODE ? (c as Text).data.trim().length : 0), 0);
  if (el.tagName !== 'LI' && own < LONG_TEXT) return false;
  decided.add(el);
  if (!/^(left|start|justify)$/.test(getComputedStyle(el).textAlign)) return false;
  el.dataset.fill = '';
  return true;
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    fix(root as Text);
    return;
  }
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) fix(n as Text);
}

export function tidyWrapping() {
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') fix(m.target as Text);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
