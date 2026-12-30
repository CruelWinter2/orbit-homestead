// Signing in with Google or Apple. The player's own browser does the signing in, and the account
// server hears from Google or Apple directly. The game gets a code back (through the
// orbithomestead:// link in the phone apps, or the page's address in the browser) and trades it,
// with a secret it kept, for the account. Only builds of the app that know that link offer this.
import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

export type Provider = 'google' | 'apple';
export const PROVIDER_NAME: Record<Provider, string> = { google: 'Google', apple: 'Apple' };
// What came back: a code to finish with, or why there isn't one.
export type Returned = { provider: Provider; code: string; secret: string } | { provider: Provider; error: string };

interface AppPlugin {
  addListener(event: 'appUrlOpen', fn: (e: { url: string }) => void): Promise<PluginListenerHandle>;
  getLaunchUrl(): Promise<{ url: string } | undefined>;
}

const KEY = 'orbit-signin';
// how long a sign-in may take, in milliseconds, the same as on the server
const LASTS = 15 * 60e3;
const WEB_HOME = 'https://cruelwinter.org/orbit/';

const native = Capacitor.isNativePlatform();
export const socialWorks = () => (native ? Capacitor.isPluginAvailable('Browser') : location.href.startsWith(WEB_HOME));

type Waiting = { provider: Provider; secret: string; at: number };
function waiting(): Waiting | null {
  try {
    const w = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Waiting | null;
    return w && Date.now() - w.at < LASTS ? w : null;
  } catch {
    return null;
  }
}

// Opens Google's or Apple's page. In the browser this leaves the game, which comes back by itself.
export async function beginSocial(provider: Provider, url: string, secret: string) {
  localStorage.setItem(KEY, JSON.stringify({ provider, secret, at: Date.now() } satisfies Waiting));
  if (native) await Browser.open({ url });
  else location.assign(url);
}

function read(params: URLSearchParams): Returned | null {
  const w = waiting();
  if (!w) return null;
  localStorage.removeItem(KEY);
  const code = params.get('code');
  return code ? { provider: w.provider, code, secret: w.secret } : { provider: w.provider, error: params.get('error') ?? 'signin_failed' };
}

// Calls `back` when the player returns from signing in, also when the game had to start again for it.
export function watchSocial(back: (r: Returned) => void) {
  if (!native) {
    if (!location.hash.startsWith('#signin')) return;
    const r = read(new URLSearchParams(location.hash.slice('#signin&'.length)));
    history.replaceState(null, '', location.pathname + location.search);
    if (r) back(r);
    return;
  }
  if (!socialWorks()) return;
  const app = registerPlugin<AppPlugin>('App');
  const take = (url?: string) => {
    if (!url?.startsWith('orbithomestead://signin')) return;
    const r = read(new URLSearchParams(url.split('?')[1] ?? ''));
    if (Capacitor.getPlatform() === 'ios') void Browser.close().catch(() => {});
    if (r) back(r);
  };
  void app.addListener('appUrlOpen', (e) => take(e.url));
  void app.getLaunchUrl().then((u) => take(u?.url)).catch(() => {});
}

const LOGO: Record<Provider, string> = {
  google: '<svg viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/></svg>',
  apple: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M17.05 12.54c-.03-2.85 2.33-4.22 2.43-4.29-1.32-1.94-3.38-2.2-4.12-2.23-1.75-.18-3.42 1.03-4.31 1.03-.89 0-2.26-1-3.71-.98-1.91.03-3.67 1.11-4.65 2.82-1.98 3.44-.51 8.53 1.42 11.32.95 1.37 2.07 2.9 3.55 2.85 1.42-.06 1.96-.92 3.68-.92 1.72 0 2.2.92 3.71.89 1.53-.03 2.5-1.39 3.44-2.77 1.08-1.59 1.53-3.13 1.55-3.21-.03-.02-2.97-1.14-2.99-4.51zM14.22 4.17c.79-.95 1.32-2.28 1.17-3.6-1.13.05-2.5.76-3.32 1.71-.73.84-1.37 2.2-1.2 3.49 1.27.1 2.56-.64 3.35-1.6z"/></svg>',
};

// A "Continue with" button in the provider's own colours.
export function socialButton(p: Provider, verb: string, go: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `social ${p}`;
  b.dataset.fk = `pf-${p}`;
  b.innerHTML = LOGO[p];
  b.append(Object.assign(document.createElement('span'), { textContent: `${verb} ${PROVIDER_NAME[p]}` }));
  b.onclick = go;
  return b;
}
