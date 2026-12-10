// Keeps a short bracketed phrase like "(2 so far)" on one line: the spaces inside it become
// no-break spaces, so a line wraps before the "(" instead of in the middle. Watches the whole page,
// so every menu, pop-up and toast gets it, including text written later.
// Phrases longer than MAX_CHARS are left alone, so they can still wrap on a narrow phone.
const MAX_CHARS = 28;
const BRACKETED = new RegExp(`\\([^()\\n]{1,${MAX_CHARS}}\\)`, 'g');

// text that is code, not words on screen
const SKIP = new Set(['STYLE', 'SCRIPT', 'TEXTAREA']);

function fix(node: Text) {
  if (SKIP.has(node.parentNode?.nodeName ?? '')) return;
  const t = node.data;
  if (!t.includes('(') || !t.includes(' ')) return;
  const next = t.replace(BRACKETED, (m) => m.replace(/ /g, ' '));
  if (next !== t) node.data = next;
}

function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    fix(root as Text);
    return;
  }
  const it = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) fix(n as Text);
}

export function keepBracketsTogether() {
  walk(document.body);
  new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') fix(m.target as Text);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true });
}
