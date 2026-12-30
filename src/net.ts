// Features that need the internet (ads, purchases, the Profile's account and leaderboards) check
// for a connection first and explain any failure in one small pop-up: an icon, a title, a line
// of plain words and an OK button (with Try Again when retrying makes sense). The words are
// also spoken. Going offline or coming back mid-game shows a short toast.

export type NetProblem = 'offline' | 'ad-failed' | 'ad-closed' | 'buy-failed' | 'restore-failed';

// The pop-up's title, its line, and whether it offers Try Again, for each problem; `what` names
// the feature that needed the connection.
const WORDS: Record<NetProblem, (what: string) => [string, string, boolean]> = {
  offline: (what) => ['You’re Offline', `${what} needs an internet connection. Connect to Wi-Fi or mobile data and try again.`, true],
  'ad-failed': () => ['No Ad Right Now', 'There isn’t an ad ready to play. Try again in a little while.', true],
  'ad-closed': () => ['Ad Closed Early', 'The ad didn’t finish, so there’s no reward this time. You can watch another.', false],
  'buy-failed': () => ['Purchase Didn’t Go Through', 'You weren’t charged. Check your connection and try again.', true],
  'restore-failed': () => ['Couldn’t Reach the Store', 'Your purchases couldn’t be checked right now. Check your connection and try again.', true],
};

export const isOnline = () => navigator.onLine !== false;

let speak: (t: string) => void = () => {};
let toast: (t: string) => void = () => {};

export function initNet(o: { speak: (t: string) => void; toast: (t: string) => void }) {
  speak = o.speak;
  toast = o.toast;
  const dlg = document.getElementById('net-note') as HTMLDialogElement;
  dlg.querySelector('.net-ok')!.addEventListener('click', () => dlg.close('ok'));
  dlg.querySelector('.net-retry')!.addEventListener('click', () => dlg.close('retry'));
  addEventListener('offline', () => {
    toast('You’re offline');
    speak('You’re offline. Ads, purchases and leaderboards need a connection; everything else keeps working.');
  });
  addEventListener('online', () => {
    toast('Back online');
    speak('Back online.');
  });
}

// Shows the pop-up for a problem; resolves true if the player chose Try Again.
export function netNote(problem: NetProblem, what = 'This'): Promise<boolean> {
  const dlg = document.getElementById('net-note') as HTMLDialogElement;
  const [title, line, retry] = WORDS[problem](what);
  dlg.querySelector('.net-title')!.textContent = title;
  dlg.querySelector('.net-line')!.textContent = line;
  (dlg.querySelector('.net-retry') as HTMLElement).hidden = !retry;
  dlg.returnValue = '';
  speak(`${title}. ${line}`);
  return new Promise((done) => {
    // a note already up is closed and opened again: its closing is heard once the new one is up
    const heard = () => {
      if (dlg.open) return;
      dlg.removeEventListener('close', heard);
      done(dlg.returnValue === 'retry');
    };
    dlg.addEventListener('close', heard);
    if (dlg.open) dlg.close();
    dlg.showModal();
    (dlg.querySelector(retry ? '.net-retry' : '.net-ok') as HTMLElement).focus();
  });
}

// Runs `go` if there's a connection; otherwise explains, and runs it after Try Again once the
// connection is back. `what` names the feature for the message.
export async function needsNet(what: string, go: () => void | Promise<void>) {
  while (!isOnline()) {
    if (!(await netNote('offline', what))) return;
  }
  await go();
}
