// A row of colourful fact tiles that explain a menu at a glance: a round icon badge, a bold
// keyword and a few words each. `steps` numbers the tiles for things done in order.

export type Tone = 'gold' | 'green' | 'blue' | 'purple' | 'pink' | 'red' | 'bronze' | 'silver';
export interface Fact { icon: string; tone: Tone; title: string; text: string }

export function facts(items: Fact[], opts: { steps?: boolean; label?: string } = {}): HTMLElement {
  const ul = document.createElement(opts.steps ? 'ol' : 'ul');
  ul.className = 'facts' + (opts.steps ? ' steps' : '');
  if (opts.label) ul.setAttribute('aria-label', opts.label);
  items.forEach((f, i) => {
    const li = document.createElement('li');
    li.className = `fact tone-${f.tone}`;
    const badge = document.createElement('span');
    badge.className = 'fact-badge';
    badge.innerHTML = `<svg aria-hidden="true"><use href="#${f.icon}"/></svg>`;
    if (opts.steps) {
      const n = document.createElement('span');
      n.className = 'fact-n';
      n.setAttribute('aria-hidden', 'true');
      n.textContent = String(i + 1);
      li.append(n);
    }
    const t = document.createElement('b');
    t.textContent = f.title;
    const p = document.createElement('span');
    p.className = 'fact-text';
    p.textContent = f.text;
    li.append(badge, t, p);
    ul.append(li);
  });
  return ul;
}
