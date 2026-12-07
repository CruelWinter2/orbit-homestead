// On a computer the game is scaled up to fill the window's height, so it keeps a phone's
// proportions instead of spreading phone-sized pieces down a tall column. It works like the
// browser's own zoom: the page gets CSS zoom, and the game is told the sizes it would see at
// that zoom (window size, element boxes and pointer positions in its own pixels, a pixel
// density raised by the zoom so canvases stay sharp). Phones, tablets and the app are left
// alone, as are browsers without the standard zoom behaviour (they show the game unscaled).
import { Capacitor } from '@capacitor/core';

// the height, in the game's pixels, a computer window is scaled to show (about a phone's)
const VIEW_HEIGHT = 860;
// never scaled so far that the game would be narrower than this, in the game's pixels
const MIN_WIDTH = 480;
// smaller gains than this are left at 1
const MIN_ZOOM = 1.05;

let zoom = 1;

const desktop = () =>
  !Capacitor.isNativePlatform()
  && 'currentCSSZoom' in Element.prototype
  && matchMedia('(pointer: fine)').matches
  && matchMedia('(hover: hover)').matches;

if (desktop()) {
  const win = Object.getOwnPropertyDescriptors(window);
  const realW = () => (win.innerWidth.get as () => number).call(window);
  const realH = () => (win.innerHeight.get as () => number).call(window);
  const realDpr = () => (win.devicePixelRatio.get as () => number).call(window);

  const fit = () => {
    const z = Math.min(realH() / VIEW_HEIGHT, realW() / MIN_WIDTH);
    zoom = z >= MIN_ZOOM ? z : 1;
    document.documentElement.style.setProperty('zoom', zoom === 1 ? '' : String(zoom));
    document.documentElement.classList.add('desk');
    // the window's size in the game's pixels, for CSS that would otherwise use vw and vh
    document.documentElement.style.setProperty('--view-w', `${realW() / zoom}px`);
    document.documentElement.style.setProperty('--view-h', `${realH() / zoom}px`);
  };
  fit();
  // first in line, so every other resize handler already sees the new zoom
  window.addEventListener('resize', fit);

  Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => realW() / zoom });
  Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => realH() / zoom });
  Object.defineProperty(window, 'devicePixelRatio', { configurable: true, get: () => realDpr() * zoom });

  const scaleRect = (r: DOMRect) => (zoom === 1 ? r : new DOMRect(r.x / zoom, r.y / zoom, r.width / zoom, r.height / zoom));
  for (const proto of [Element.prototype, Range.prototype]) {
    const rect = proto.getBoundingClientRect;
    proto.getBoundingClientRect = function (this: Element & Range) {
      return scaleRect(rect.call(this));
    };
    const rects = proto.getClientRects;
    proto.getClientRects = function (this: Element & Range) {
      const list = rects.call(this);
      if (zoom === 1) return list;
      const out = [...list].map(scaleRect);
      return Object.assign(out, { item: (i: number) => out[i] ?? null }) as unknown as DOMRectList;
    };
  }
  for (const key of ['clientX', 'clientY'] as const) {
    const real = Object.getOwnPropertyDescriptor(MouseEvent.prototype, key)!.get!;
    Object.defineProperty(MouseEvent.prototype, key, {
      configurable: true,
      get(this: MouseEvent) {
        return real.call(this) / zoom;
      },
    });
  }
}

export const uiZoom = () => zoom;
