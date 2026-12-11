// Rewarded ads: the player chooses to watch one for a reward. The ad network (Google AdMob) is
// not connected yet: until it is, LIVE is false and a short stand-in plays instead, so the
// rewards can be tried. Connecting it means filling in the LIVE branch of showRewarded().
export const LIVE = false;
// The game's AdMob ids, per platform. Test builds use Google's sample ad units instead, so the
// game's own ads are never tapped during testing.
export const ADMOB = {
  ios: { app: 'ca-app-pub-5595860396871535~3696347517', rewarded: 'ca-app-pub-5595860396871535/3050635209', banner: 'ca-app-pub-5595860396871535/5091968472' },
  android: { app: 'ca-app-pub-5595860396871535~7560725855', rewarded: 'ca-app-pub-5595860396871535/3485749476', banner: 'ca-app-pub-5595860396871535/2308399175' },
};
// how long the stand-in runs, in seconds
const STAND_IN_SECONDS = 3;

// Plays a rewarded ad. Resolves 'watched' when it ran to the end (the reward is earned),
// 'closed' when the player shut it early and 'failed' when none could load.
export type AdResult = 'watched' | 'closed' | 'failed';
export function showRewarded(say: (text: string) => void): Promise<AdResult> {
  if (LIVE) return Promise.resolve('failed');
  const dlg = document.getElementById('ad-stand-in') as HTMLDialogElement;
  const left = dlg.querySelector('.ad-left') as HTMLElement;
  return new Promise((done) => {
    let n = STAND_IN_SECONDS;
    left.textContent = String(n);
    dlg.showModal();
    say(`Test ad playing, ${n} seconds.`);
    const t = window.setInterval(() => {
      n--;
      left.textContent = String(n);
      if (n > 0) return;
      window.clearInterval(t);
      dlg.close();
      done('watched');
    }, 1000);
  });
}

// Banner: a strip along the bottom of the orbit screen. The play screen is shortened by its height
// (the --ad-h CSS variable) so nothing sits under it. It steps aside while a menu or the Colony is
// open, and is gone for good once No Ads is bought. Until LIVE, a plain "Test Ad" strip stands in.
export const BANNER = { height: 50 };

export function startBanner(wanted: () => boolean) {
  const bar = document.createElement('div');
  bar.id = 'ad-banner';
  bar.setAttribute('role', 'note');
  bar.setAttribute('aria-label', 'Advertisement');
  bar.textContent = 'Test Ad';
  bar.hidden = true;
  document.body.append(bar);
  document.documentElement.style.setProperty('--ad-bar', `${BANNER.height}px`);
  const app = document.getElementById('app')!;
  const start = document.getElementById('start-screen');
  const update = () => {
    const room = wanted();
    // the space stays reserved behind a menu, so the play screen doesn't jump when it closes
    const show = room && !document.querySelector('dialog[open]') && !app.classList.contains('in-colony') && !!start?.hidden;
    const reserve = room && !app.classList.contains('in-colony');
    if (document.body.classList.contains('ad-on') !== reserve) {
      document.body.classList.toggle('ad-on', reserve);
      window.dispatchEvent(new Event('resize'));
    }
    bar.hidden = !show;
  };
  const watch = new MutationObserver(update);
  watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  watch.observe(app, { attributes: true, attributeFilter: ['class'] });
  if (start) watch.observe(start, { attributes: true, attributeFilter: ['hidden'] });
  return update;
  update();
}
