import lists from '../server/orbit-api/names.json';

// The check every name a player types goes through: a username, a colony's name, a drone's name.
// The lists live in server/orbit-api/names.json, which the account server reads too (rude() in
// index.php works the same way). A name is refused when it holds a blocked word, however it is
// cased, stretched ("fuuuck"), spelled with digits ("sh1t") or split up ("f u c k").

// One letter held down, and one that may run on into the next word ("_" stands between words).
const held = (word: string) => [...word].map((c) => `${c}+`).join('');
const split = (word: string) => [...word].map((c) => `${c}+(?:_${c}+)*`).join('_?');
// A blocked entry is refused anywhere inside a word. Split over several words it is refused when
// it starts or ends on a word ("pen island"), so two plain words that only happen to meet
// ("mars explorer") pass.
const across = lists.blocked.map(split).join('|');
const PART = new RegExp(`${lists.blocked.map(held).join('|')}|(?:^|_)(?:${across})|(?:${across})(?=_|$)`);
// These are refused only as a whole word (or several that spell one), with an s or z or without.
const WORD = new RegExp(`(?:^|_)(?:${lists.words.map(split).join('|')})[sz]?(?=_|$)`);
// digits and signs read as letters; 1 can stand for i or l
const DIGITS: Record<string, string> = { 0: 'o', 2: 'z', 3: 'e', 4: 'a', 5: 's', 6: 'g', 7: 't', 8: 'b', 9: 'g' };
const SIGNS: Record<string, string> = { '@': 'a', $: 's', '!': 'i', '+': 't' };

export function rudeName(name: string): boolean {
  // a capital inside a word starts a new one: "PineGrove" is read as "pine grove"
  const key = name.normalize('NFKD').replace(/([a-z]{2})(?=[A-Z][a-z]{2})/g, '$1 ').toLowerCase().replace(/[@$!+]/g, (c) => SIGNS[c]).replace(/[^a-z0-9 _]/g, '');
  // numbers that are rude as they stand
  for (const run of key.replace(/[ _]+/g, '').match(/\d+/g) ?? []) if (lists.numbers.includes(run)) return true;
  for (const one of ['i', 'l']) {
    // four digits or more at the start or end of a word are a number ("Ryan1996"), not letters
    const words = key.split(/[ _]+/).map((w) => w.replace(/^\d{4,}|\d{4,}$/g, '').replace(/\d/g, (d) => (d === '1' ? one : DIGITS[d]))).filter(Boolean);
    // harmless words a blocked entry sits inside ("cockpit") are taken out of each word first
    const text = words.map((w) => lists.allowed.reduce((rest, ok) => rest.split(ok).join(' '), w)).join('_');
    // v can stand for u
    for (const t of [text, text.replace(/v/g, 'u')]) if (WORD.test(t) || PART.test(t)) return true;
  }
  return false;
}
