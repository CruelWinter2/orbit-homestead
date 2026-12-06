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

// Coin and crystal amounts: compact (1.24M) or, with the "Exact amounts" setting, the full
// number with commas (1,240,512). Past EXACT_DIGITS_BELOW, where every digit no longer fits,
// the setting shows the exponent form with EXACT_PRECISION significant digits (1.2345678e45).
const EXACT_DIGITS_BELOW = 1e21;
const EXACT_PRECISION = 8;
let exactMoney = false;
export function setExactMoney(on: boolean) {
  exactMoney = on;
}
const precise = (n: number) => n.toExponential(EXACT_PRECISION - 1).replace(/\.?0+e/, 'e').replace('+', '');
const exact = (n: number) => {
  if (!exactMoney || !isFinite(n)) return null;
  return n < EXACT_DIGITS_BELOW ? Math.floor(n).toLocaleString('en-US') : precise(n);
};
export function money(n: number): string {
  return exact(n) ?? fmt(n);
}
export function sayMoney(n: number): string {
  if (exactMoney && isFinite(n) && n >= EXACT_DIGITS_BELOW) return precise(n).replace('e', ' times ten to the ');
  return exact(n) ?? say(n);
}
