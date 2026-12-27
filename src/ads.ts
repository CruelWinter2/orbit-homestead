import { Capacitor } from '@capacitor/core';
import { AdMob, BannerAdPluginEvents, BannerAdPosition, BannerAdSize, RewardAdPluginEvents, AdmobConsentStatus } from '@capacitor-community/admob';

// Ads come from Google AdMob in the Android and iPhone apps (LIVE). In a web browser, where
// AdMob can't run, a short stand-in plays for rewarded ads and a plain "Test Ad" strip stands
// in for the banner, so both can still be tried.
export const LIVE = Capacitor.isNativePlatform();
// While TESTING, the apps play Google's sample ads (always available, never paid, safe to tap)
// in place of the game's own ad units. Set it to false for the store release.
export const TESTING = true;
// The game's AdMob ids, per platform.
export const ADMOB = {
  ios: { app: 'ca-app-pub-5595860396871535~3696347517', rewarded: 'ca-app-pub-5595860396871535/3050635209', banner: 'ca-app-pub-5595860396871535/5091968472' },
  android: { app: 'ca-app-pub-5595860396871535~7560725855', rewarded: 'ca-app-pub-5595860396871535/3485749476', banner: 'ca-app-pub-5595860396871535/2308399175' },
};
// how long the stand-in runs, in seconds
const STAND_IN_SECONDS = 3;
// the wait between an ad closing and its reward, while the game's sound fades back in, in ms
const AD_SETTLE_MS = 400;

const ids = () => (Capacitor.getPlatform() === 'ios' ? ADMOB.ios : ADMOB.android);

// Starts AdMob once, asking for ad consent first where the law needs it (Google's own form,
// set up in the AdMob console under Privacy & messaging).
let ready: Promise<boolean> | null = null;
function startAdMob(): Promise<boolean> {
  ready ??= (async () => {
    try {
      await AdMob.initialize();
      try {
        const info = await AdMob.requestConsentInfo();
        if (info.status === AdmobConsentStatus.REQUIRED && info.isConsentFormAvailable) await AdMob.showConsentForm();
      } catch {
        // no consent form set up: ads still load where none is needed
      }
      return true;
    } catch {
      return false;
    }
  })();
  return ready;
}

// One rewarded ad at a time, loaded ahead so it plays straight away when asked for.
let rewardLoad: Promise<boolean> | null = null;
function loadRewarded(): Promise<boolean> {
  rewardLoad ??= startAdMob().then((ok) => ok && AdMob.prepareRewardVideoAd({ adId: ids().rewarded, isTesting: TESTING }).then(() => true, () => false));
  return rewardLoad;
}

async function playRewarded(quiet: (on: boolean) => void): Promise<AdResult> {
  if (!(await loadRewarded())) {
    rewardLoad = null;
    return 'failed';
  }
  rewardLoad = null;
  let earned = false;
  const handles = await Promise.all([
    AdMob.addListener(RewardAdPluginEvents.Rewarded, () => { earned = true; }),
  ]);
  return new Promise<AdResult>((done) => {
    let over = false;
    const finish = (r: AdResult) => {
      if (over) return;
      over = true;
      handles.forEach((h) => h.remove());
      gone.then((h) => h.remove());
      failed.then((h) => h.remove());
      void loadRewarded();
      quiet(false);
      // the game's sound fades back in first, so what the ad earned is heard being collected
      window.setTimeout(() => done(r), AD_SETTLE_MS);
    };
    const gone = AdMob.addListener(RewardAdPluginEvents.Dismissed, () => finish(earned ? 'watched' : 'closed'));
    const failed = AdMob.addListener(RewardAdPluginEvents.FailedToShow, () => finish('failed'));
    quiet(true);
    AdMob.showRewardVideoAd().then(() => { earned = true; }, () => finish('failed'));
  });
}

// Plays a rewarded ad. Resolves 'watched' when it ran to the end (the reward is earned),
// 'closed' when the player shut it early and 'failed' when none could load.
export type AdResult = 'watched' | 'closed' | 'failed';
// `quiet` hushes the game's sound while an ad covers it, since an iPhone doesn't always tell the
// game it has been covered.
export function showRewarded(say: (text: string) => void, quiet: (on: boolean) => void): Promise<AdResult> {
  if (LIVE) return playRewarded(quiet);
  const dlg = document.getElementById('video-stand-in') as HTMLDialogElement;
  const left = dlg.querySelector('.video-left') as HTMLElement;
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
// open, and is gone for good once No Ads is bought. In the apps it is AdMob's own banner, as wide
// as the screen, drawn over the reserved strip (its height until the banner reports its own); in a browser a plain "Test Ad" strip stands in.
export const BANNER = { height: 50 };

// AdMob's banner: put up the first time it's wanted, then hidden and brought back. A hidden banner
// keeps loading new ads, and on iPhone each new ad adds to the screen's layout work, so once a
// banner has been up BANNER_RENEW_MS it is taken down for good the next time it steps aside
// (a menu opening) and a fresh one goes up when it's wanted again.
const BANNER_RENEW_MS = 5 * 60 * 1000;
let bannerState: 'none' | 'loading' | 'shown' | 'hidden' = 'none';
let bannerWant = false;
let bannerSince = 0;
// set once No Ads is bought: no banner ever again this run
let adsOff = false;
function showLive(show: boolean) {
  bannerWant = show && !adsOff;
  if (bannerState === 'loading') return;
  if (bannerWant && bannerState === 'none') {
    bannerState = 'loading';
    startAdMob()
      .then((ok) => ok && AdMob.showBanner({ adId: ids().banner, isTesting: TESTING, adSize: BannerAdSize.ADAPTIVE_BANNER, position: BannerAdPosition.BOTTOM_CENTER, margin: 0 }).then(() => true))
      .then((ok) => {
        bannerState = ok ? 'shown' : 'none';
        bannerSince = performance.now();
        if (ok && !bannerWant) showLive(false);
      }, () => { bannerState = 'none'; });
  } else if (bannerWant && bannerState === 'hidden') {
    bannerState = 'shown';
    void AdMob.resumeBanner();
  } else if (!bannerWant && bannerState === 'shown') {
    if (adsOff || performance.now() - bannerSince > BANNER_RENEW_MS) {
      bannerState = 'none';
      void AdMob.removeBanner().catch(() => undefined);
    } else {
      bannerState = 'hidden';
      void AdMob.hideBanner();
    }
  } else if (adsOff && bannerState === 'hidden') {
    bannerState = 'none';
    void AdMob.removeBanner().catch(() => undefined);
  }
}

// No Ads bought: takes the banner down completely (not just hidden, which keeps it loading ads
// out of sight). Resolves once it's gone.
export async function endAds(): Promise<void> {
  adsOff = true;
  if (!LIVE) return;
  // one still loading is removed as soon as it lands (showLive runs again then)
  if (bannerState === 'loading') bannerWant = false;
  if (bannerState === 'shown' || bannerState === 'hidden') {
    bannerState = 'none';
    await AdMob.removeBanner().catch(() => undefined);
  }
}

export function startBanner(wanted: () => boolean) {
  if (LIVE) {
    void loadRewarded();
    // The banner spans the screen's width, and its height depends on that width: the strip kept
    // for it takes the height it really has (0 means it was taken down, so the strip stays).
    // Each new ad reports its size again; only a real change re-lays the screen out.
    let barH = 0;
    void AdMob.addListener(BannerAdPluginEvents.SizeChanged, ({ height }) => {
      const h = Math.round(height);
      if (h < 1 || h === barH) return;
      barH = h;
      document.documentElement.style.setProperty('--ad-bar', `${h}px`);
      window.dispatchEvent(new Event('resize'));
    });
  }
  const bar = document.createElement('div');
  bar.id = 'bottom-strip';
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
    if (document.body.classList.contains('strip-room') !== reserve) {
      document.body.classList.toggle('strip-room', reserve);
      window.dispatchEvent(new Event('resize'));
    }
    if (LIVE) showLive(show);
    else bar.hidden = !show;
  };
  const watch = new MutationObserver(update);
  watch.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
  watch.observe(app, { attributes: true, attributeFilter: ['class'] });
  if (start) watch.observe(start, { attributes: true, attributeFilter: ['hidden'] });
  return update;
}
