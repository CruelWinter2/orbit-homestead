// The jump between orbit and the colony: a starfield opens out of the button that was tapped,
// the stars rush past with a short caption, the screens swap while it covers everything, and
// it closes again onto the new screen. With reduce motion it is a quick fade.
let busy = false;

// Returns false, doing nothing, while another warp is still playing.
export function warp(from: HTMLElement | null, caption: string, icon: string, reduce: boolean, swap: () => void): boolean {
  if (busy) return false;
  busy = true;
  const app = document.getElementById('app')!;
  const box = app.getBoundingClientRect();
  const r = from?.getBoundingClientRect();
  const x = r ? r.left + r.width / 2 - box.left : box.width / 2;
  const y = r ? r.top + r.height / 2 - box.top : box.height / 2;
  const el = document.createElement('div');
  el.className = 'warp' + (reduce ? ' calm' : '');
  el.setAttribute('aria-hidden', 'true');
  el.style.setProperty('--wx', `${x}px`);
  el.style.setProperty('--wy', `${y}px`);
  el.innerHTML = `<div class="warp-stars"></div><div class="warp-stars far"></div>`
    + `<p class="warp-card"><svg><use href="#${icon}"/></svg><span></span></p>`;
  el.querySelector('span')!.textContent = caption;
  app.appendChild(el);
  const cover = reduce ? 180 : 520;
  const hold = reduce ? 60 : 380;
  const open = reduce ? 180 : 480;
  requestAnimationFrame(() => el.classList.add('in'));
  setTimeout(() => {
    // the starfield always clears, even if the screen change fails
    try {
      swap();
    } catch (e) {
      console.error('Warp swap failed:', e);
    }
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => {
        el.remove();
        busy = false;
      }, open);
    }, hold);
  }, cover);
  return true;
}
