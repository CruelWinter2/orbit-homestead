// Rewarded ads: the player chooses to watch one for a reward. The ad network (Google AdMob) is
// not connected yet: until it is, LIVE is false and a short stand-in plays instead, so the
// rewards can be tried. Connecting it means filling in the LIVE branch of showRewarded().
export const LIVE = false;
// how long the stand-in runs, in seconds
const STAND_IN_SECONDS = 3;

// Plays a rewarded ad; resolves true if it was watched to the end (the reward is earned).
export function showRewarded(say: (text: string) => void): Promise<boolean> {
  if (LIVE) return Promise.resolve(false);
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
      done(true);
    }, 1000);
  });
}
