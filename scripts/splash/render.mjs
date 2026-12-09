// Not in use: the game opens with the ship show (src/launchShow.ts). Kept to paint this picture
// again if it is wanted later. Paints a launch-screen picture with the game's own art: the colony's Greenhouse District
// under its hex shield, with residents up front facing you and waving hello.
//
// Needs the built game served (npx vite preview --port 4317) and playwright-core with a Chromium
// (CHROME=path/to/chrome, defaults to the snap's). Writes scripts/splash/launch.png (1290x2796);
// then run scripts/splash/assets.py to make the app and web images from it.
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';

const GAME = process.env.GAME_URL ?? 'http://localhost:4317/';
const CHROME = process.env.CHROME ?? '/snap/chromium/current/usr/lib/chromium-browser/chrome';
const OUT = fileURLToPath(new URL('./launch.png', import.meta.url));
// a tall phone (430x932 points at 3x)
const W = 430, H = 932, DPR = 3;
// who stands where: x, feet y and size
const CAST = [
  // an M: Zib and Pip-9 stand back on the path in the gaps between the three in front
  { id: 'zib', x: 140, y: 712, s: 2.5 },
  { id: 'pip', x: 290, y: 712, s: 2.5 },
  { id: 'nim', x: 64, y: 890, s: 3 },
  { id: 'ela', x: 215, y: 900, s: 3.2 },
  { id: 'wallace', x: 366, y: 895, s: 3.1 },
];

const b = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
const p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: DPR, isMobile: true, hasTouch: true })).newPage();
await p.goto(GAME);
await p.waitForTimeout(600);
await p.evaluate(() => {
  const g = window.orbit.game;
  g.s.seen = ['intro', 'colony-open', 'colony', 'tut-welcome', 'tut-done', 'greenhouse'];
  g.s.maxSector = g.s.sector = 60;
  g.s.settings.reduceMotion = false;
  g.s.settings.eco = false;
  window.orbit.save();
});
await p.reload();
await p.waitForTimeout(1200);
await p.evaluate((DPR) => {
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  document.getElementById('start-screen')?.click();
  window.orbit.colony.scene.constructor.maxDpr = DPR;
  document.getElementById('open-colony').click();
}, DPR);
await p.waitForTimeout(2500);
await p.evaluate(() => document.querySelectorAll('dialog[open]').forEach((d) => d.close()));
// only the painted scene, none of the buttons and labels over it
await p.addStyleTag({ content: '#colony-screen > :not(canvas), #launch { visibility: hidden !important; }' });
await p.evaluate(({ DPR, CAST }) => {
  const sc = window.orbit.colony.scene;
  sc.jumpTo(1);
  sc.drawResidents = () => {};
  sc.drawOndra = () => {};
  const sharp = new Map();
  const draw = sc.draw.bind(sc);
  sc.draw = (dt) => {
    draw(dt);
    // the big figures get their own sharper sprites
    const c = sc.c, dpr = sc.dpr, parts = sc.parts;
    sc.dpr = DPR * 3;
    sc.parts = sharp;
    for (const m of CAST) {
      c.save();
      c.fillStyle = 'rgba(20,40,20,0.28)';
      c.beginPath();
      c.ellipse(m.x, m.y + 4, (34 * m.s) / 3, (8 * m.s) / 3, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
      sc.person(m.x, m.y, '#5a8fd8', 0, 0.3 + 0.9 * Math.abs(Math.sin(sc.time * 1.2 + m.x)), m.id, m.s, false, 0);
    }
    sc.dpr = dpr;
    sc.parts = parts;
  };
}, { DPR, CAST });
await p.waitForTimeout(1500);
await p.screenshot({ path: OUT });
await b.close();
console.log('wrote', OUT);
