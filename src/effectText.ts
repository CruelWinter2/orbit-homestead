// Effect lines (perks, drawbacks, bonuses): an icon for what the effect is about, its number set
// large, then the words. Used for weapons, Active Effects, skins, pilots and regions, so every
// bonus in the game reads the same way.

// Which icon an effect gets, from its wording. The first match wins, so the specific named
// perks come before the general words they contain ("Time Spark ... against giants" is a Time
// Spark, not a giant).
const ICONS: [RegExp, string][] = [
  [/journey stars/i, 'i-star'],
  [/^crystal comets$/i, 'i-comet'],
  [/comet/i, 'i-magnet'],
  [/refined salvage|rarity better/i, 'i-gear-up'],
  [/part drops/i, 'i-gears'],
  [/luck/i, 'i-clover'],
  [/offline/i, 'i-moon'],
  [/time spark/i, 'i-timespark'],
  [/second/i, 'i-clock'],
  [/gravity lock|holds still/i, 'i-aimlock'],
  [/weak.?spot/i, 'i-aim'],
  [/finisher/i, 'i-finisher'],
  [/triple|chance of 3x/i, 'i-x3'],
  [/double-damage|chance of 2x/i, 'i-x2'],
  [/surge|builds up/i, 'i-surge'],
  [/soulrock|leftover/i, 'i-carry'],
  [/motherlode|more often/i, 'i-motherlode'],
  [/coin/i, 'i-coin'],
  [/\btaps?\b/i, 'i-tap'],
  [/fire rate/i, 'i-rate'],
  [/rare and better|rare\+/i, 'i-rare-rock'],
  [/common asteroids|other asteroids/i, 'i-rock'],
  [/giant/i, 'i-giant'],
];

export function effectIcon(text: string): string {
  return ICONS.find(([re]) => re.test(text))?.[1] ?? 'i-burst';
}

// The part to set large and the rest: "+15% fire rate" gives "+15%" and "fire rate"; "Time Spark:
// a chance of..." gives the perk's name and what it does; "5 extra seconds against giants" gives
// "+5s". Lines with no number come back whole.
export function splitEffect(text: string): { lead: string; rest: string; named: boolean } {
  let m = text.match(/^(\d+) extra seconds (.*)$/);
  if (m) return { lead: `+${m[1]}s`, rest: m[2], named: false };
  m = text.match(/^([+−-]?\d[\d.,]*(?:%|x)?)\s+(.*)$/);
  if (m) return { lead: m[1], rest: m[2], named: false };
  m = text.match(/^(Double|Triple)\s+(.*)$/);
  if (m) return { lead: m[1] === 'Double' ? '2x' : '3x', rest: m[2], named: false };
  m = text.match(/^([^:]{2,32}):\s+(.*)$/);
  if (m) return { lead: m[1], rest: m[2], named: true };
  return { lead: '', rest: text, named: false };
}

// Orders effect lines so the ones that open with a number ("+15%", "2x", "+5s") come before the
// ones that open with words; lines of the same kind keep their order.
export function numbersFirst<T>(list: T[], text: (x: T) => string): T[] {
  const rank = (x: T) => {
    const { lead, named } = splitEffect(text(x));
    return lead && !named ? 0 : 1;
  };
  return list.map((x, i) => ({ x, i, r: rank(x) })).sort((a, b) => a.r - b.r || a.i - b.i).map((o) => o.x);
}

function span(cls: string, ...kids: (Node | string)[]) {
  const e = document.createElement('span');
  e.className = cls;
  e.append(...kids);
  return e;
}

// The icon disc, green for a perk and red for a drawback.
export function effectBadge(text: string, good: boolean) {
  const b = span(`fx-ico ${good ? 'up' : 'down'}`);
  b.setAttribute('aria-hidden', 'true');
  b.innerHTML = `<svg><use href="#${effectIcon(text)}"/></svg>`;
  return b;
}

// The words of an effect line with its number picked out. The whole text stays in the page, so
// screen readers read it as written.
export function effectWords(text: string) {
  const { lead, rest, named } = splitEffect(text);
  // a source in brackets at the end, "(Railgun)", becomes a small tag
  const src = rest.match(/^(.*) \(([^()]+)\)$/);
  const tail: (Node | string)[] = src ? [src[1], ' ', span('fx-src', `(${src[2]})`)] : [rest];
  if (!lead) return span('fx-words', ...tail);
  if (named) {
    // a named ability: its name as a tag, what it does on the line under it, starting with a
    // capital; the colon stays for screen readers only
    const said = span('sr-only', ': ');
    const desc = span('fx-desc', ...tail);
    const first = desc.firstChild;
    if (first?.nodeType === Node.TEXT_NODE) first.textContent = first.textContent!.charAt(0).toUpperCase() + first.textContent!.slice(1);
    return span('fx-words fx-named', span('fx-name', lead), said, desc);
  }
  return span('fx-words', span('fx-val', lead), ' ', ...tail);
}

// A whole effect line: badge then words, for lists.
export function effectLine(text: string, good: boolean, cls = 'fx-line') {
  return span(`${cls} ${good ? 'up' : 'down'}`, effectBadge(text, good), effectWords(text));
}
