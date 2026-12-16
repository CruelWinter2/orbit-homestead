const SHORT = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
const LONG = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion',
  'sextillion', 'septillion', 'octillion', 'nonillion', 'decillion'];

function split(n: number): { value: number; tier: number } {
  let tier = 0;
  while (Math.abs(n) >= 1000 && tier < SHORT.length - 1) {
    n /= 1000;
    tier++;
  }
  return { value: n, tier };
}

function trim(v: number): string {
  if (v >= 100) return Math.floor(v).toString();
  if (v >= 10) return (Math.floor(v * 10) / 10).toString();
  return (Math.floor(v * 100) / 100).toString();
}

// Compact form for the screen: 1.24M
export function fmt(n: number): string {
  if (!isFinite(n)) return '∞';
  if (n < 1000) return n < 10 && n % 1 !== 0 ? (Math.floor(n * 10) / 10).toString() : Math.floor(n).toString();
  if (n >= 1e36) return n.toExponential(2).replace('+', '');
  const { value, tier } = split(n);
  return trim(value) + SHORT[tier];
}

// Spoken form for screen readers: 1.24 million
export function say(n: number): string {
  if (!isFinite(n)) return 'infinite';
  if (n < 1000) return n < 10 && n % 1 !== 0 ? (Math.floor(n * 10) / 10).toString() : Math.floor(n).toString();
  if (n >= 1e36) return n.toExponential(2).replace('e+', ' times ten to the ');
  const { value, tier } = split(n);
  return `${trim(value)} ${LONG[tier]}`;
}

export function sayDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (h) parts.push(`${h} hour${h === 1 ? '' : 's'}`);
  if (m || !h) parts.push(`${m} minute${m === 1 ? '' : 's'}`);
  return parts.join(' ');
}

// A span of time, short for the screen (1d 4h, 3h 20m, 45m) or long for screen readers
// (1 day 4 hours). Days show from 24 hours up; minutes only below a day.
function spanParts(seconds: number) {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = d ? 0 : Math.floor((seconds % 3600) / 60);
  return { d, h, m: !d && !h ? Math.max(m, 1) : m };
}
export function shortSpan(seconds: number): string {
  const { d, h, m } = spanParts(seconds);
  return [d && `${d}d`, h && `${h}h`, m && `${m}m`].filter(Boolean).join(' ');
}
export function saySpan(seconds: number): string {
  const { d, h, m } = spanParts(seconds);
  const unit = (n: number, w: string) => n && `${n} ${w}${n === 1 ? '' : 's'}`;
  return [unit(d, 'day'), unit(h, 'hour'), unit(m, 'minute')].filter(Boolean).join(' ');
}

// Coin and crystal amounts: compact (1.24M) or, with the "Exact amounts" setting, the full
// number with commas (1,240,512). From EXACT_DIGITS_BELOW up, too long to fit in full,
// the setting shows the exponent form with EXACT_PRECISION significant digits (1.2345678e45).
const EXACT_DIGITS_BELOW = 1e21;
const EXACT_PRECISION = 8;
let exactMoney = false;
// One shared formatter: making one for each number is slow the first time.
const GROUPED = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
// A whole number with thousands separators, such as 12,500.
export const grouped = (n: number) => GROUPED.format(n);
export function setExactMoney(on: boolean) {
  exactMoney = on;
}
const precise = (n: number) => n.toExponential(EXACT_PRECISION - 1).replace(/\.?0+e/, 'e').replace('+', '');
const exact = (n: number) => {
  if (!exactMoney || !isFinite(n)) return null;
  return n < EXACT_DIGITS_BELOW ? grouped(Math.floor(n)) : precise(n);
};
export function money(n: number): string {
  return exact(n) ?? fmt(n);
}
export function sayMoney(n: number): string {
  if (exactMoney && isFinite(n) && n >= EXACT_DIGITS_BELOW) return precise(n).replace('e', ' times ten to the ');
  return exact(n) ?? say(n);
}
