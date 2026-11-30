// Pilot and colonist faces. Drawn in an 8-unit head space and scaled to any size, from the
// tiny face in the cockpit to the big portraits in the Skins menu.
import { INK } from './sprites';

type Ctx = CanvasRenderingContext2D;

function radial(g: Ctx, light: string, mid: string, dark: string, r = 8, ox = -2.5, oy = -3) {
  const gr = g.createRadialGradient(ox, oy, 0.5, 0, 0, r * 1.15);
  gr.addColorStop(0, light);
  gr.addColorStop(0.55, mid);
  gr.addColorStop(1, dark);
  return gr;
}

function stroke(g: Ctx, w = 1.6, color = INK) {
  g.strokeStyle = color;
  g.lineWidth = w;
  g.stroke();
}

// Friendly cartoon eyes: a glossy dark oval with a big shine and a small one. The second
// colour argument is kept for callers but the eyes stay dark so faces never look uncanny.
function eye(g: Ctx, x: number, y: number, rx: number, ry: number, _iris: string, look = 0) {
  const w = rx * 0.78;
  const h = ry * 0.85;
  g.beginPath();
  g.ellipse(x + look, y, w, h, 0, 0, Math.PI * 2);
  const gr = g.createRadialGradient(x + look - w * 0.3, y - h * 0.3, 0.2, x + look, y, h);
  gr.addColorStop(0, '#4a3f6b');
  gr.addColorStop(1, INK);
  g.fillStyle = gr;
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.ellipse(x + look - w * 0.3, y - h * 0.35, w * 0.38, h * 0.32, -0.3, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.arc(x + look + w * 0.3, y + h * 0.35, w * 0.16, 0, Math.PI * 2);
  g.fill();
}

function blush(g: Ctx, x: number, y: number, color = 'rgba(255,110,140,0.45)') {
  g.fillStyle = color;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(x * s, y, 1.6, 1, 0, 0, Math.PI * 2);
    g.fill();
  }
}

function smile(g: Ctx, y: number, w = 2.6, open = false) {
  g.beginPath();
  if (open) {
    g.moveTo(-w, y);
    g.quadraticCurveTo(0, y + w * 1.3, w, y);
    g.closePath();
    g.fillStyle = '#5a1f33';
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = '#ff7a8a';
    g.beginPath();
    g.ellipse(0, y + w * 0.9, w * 0.6, w * 0.4, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
    g.beginPath();
    g.moveTo(-w, y);
    g.quadraticCurveTo(0, y + w * 1.3, w, y);
    g.closePath();
  } else g.arc(0, y - w * 0.6, w, 0.2 * Math.PI, 0.8 * Math.PI);
  stroke(g, 1.1);
}

function shine(g: Ctx, x: number, y: number, rx: number, ry: number, rot = -0.6, a = 0.45) {
  g.fillStyle = `rgba(255,255,255,${a})`;
  g.beginPath();
  g.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  g.fill();
}

export function drawPilot(g: Ctx, id: string, x: number, y: number, r: number) {
  g.save();
  g.translate(x, y);
  g.scale(r / 8, r / 8);
  g.lineJoin = 'round';
  g.lineCap = 'round';
  (FACES[id] ?? FACES.zib)(g);
  g.restore();
}

const FACES: Record<string, (g: Ctx) => void> = {
  // Zib: round green alien with freckle spots, bobbly glowing antennae and a big grin.
  zib(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 2.5, -6.5);
      g.quadraticCurveTo(s * 5.5, -11, s * 6.5, -14);
      stroke(g, 1.6);
      g.save();
      g.shadowColor = '#ff7ab0';
      g.shadowBlur = 3;
      g.beginPath();
      g.arc(s * 6.5, -14.2, 2.1, 0, Math.PI * 2);
      g.fillStyle = radial(g, '#ffd1e4', '#ff7ab0', '#d9447a', 2.1, -0.6, -0.6);
      g.fill();
      g.restore();
      stroke(g, 1);
    }
    g.beginPath();
    g.ellipse(0, 0, 8.4, 7.8, 0, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#d4ffb8', '#8ee07a', '#4fa648');
    g.fill();
    stroke(g, 1.7);
    g.fillStyle = 'rgba(60,140,60,0.35)';
    for (const [sx, sy, sr] of [[-5.5, -3, 1], [-6, 0.5, 0.7], [5.8, -2.5, 0.9], [6.2, 1, 0.6], [0, -6, 0.8]]) {
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fill();
    }
    eye(g, -3, -1, 2.5, 2.9, '#3aa0ff', 0.2);
    eye(g, 3, -1, 2.5, 2.9, '#3aa0ff', 0.2);
    blush(g, 5, 2.4);
    smile(g, 3.2, 2.2);
    shine(g, -3.8, -5, 2, 1, -0.5, 0.5);
  },

  // Pip-9: a little repair robot with a screen face, rivets, an ear antenna and a blinking light.
  pip(g) {
    g.beginPath();
    g.moveTo(0, -8);
    g.lineTo(0, -12.5);
    stroke(g, 1.4);
    g.save();
    g.shadowColor = '#ff6b6b';
    g.shadowBlur = 4;
    g.beginPath();
    g.arc(0, -13.2, 1.8, 0, Math.PI * 2);
    g.fillStyle = '#ff6b6b';
    g.fill();
    g.restore();
    stroke(g, 1);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.roundRect(s * 9.2 - 1.6, -3.5, 3.2, 6, 1.2);
      g.fillStyle = '#7d8a99';
      g.fill();
      stroke(g, 1.1);
    }
    g.beginPath();
    g.roundRect(-8.5, -8, 17, 15.5, 4.5);
    const body = g.createLinearGradient(-8, -8, 8, 8);
    body.addColorStop(0, '#e6ecf2');
    body.addColorStop(0.5, '#b5c0cc');
    body.addColorStop(1, '#7d8a99');
    g.fillStyle = body;
    g.fill();
    stroke(g, 1.7);
    g.beginPath();
    g.roundRect(-6.4, -5, 12.8, 8.5, 2.5);
    g.fillStyle = '#1d2a3a';
    g.fill();
    stroke(g, 1.1);
    g.save();
    g.beginPath();
    g.roundRect(-6.4, -5, 12.8, 8.5, 2.5);
    g.clip();
    g.strokeStyle = 'rgba(90,224,255,0.12)';
    g.lineWidth = 0.5;
    for (let yy = -4.5; yy < 3.5; yy += 1) {
      g.beginPath();
      g.moveTo(-6.4, yy);
      g.lineTo(6.4, yy);
      g.stroke();
    }
    g.restore();
    g.save();
    g.shadowColor = '#5ae0ff';
    g.shadowBlur = 3;
    g.fillStyle = '#5ae0ff';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.roundRect(s * 2.6 - 1.2, -3, 2.4, 3, 1);
      g.fill();
    }
    g.beginPath();
    g.moveTo(-1.8, 1.3);
    g.quadraticCurveTo(0, 2.6, 1.8, 1.3);
    g.strokeStyle = '#5ae0ff';
    g.lineWidth = 0.8;
    g.stroke();
    g.restore();
    g.fillStyle = '#5f6878';
    for (const [rx, ry] of [[-7, -6.6], [7, -6.6], [-7, 6], [7, 6]]) {
      g.beginPath();
      g.arc(rx, ry, 0.7, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#ffc93c';
    g.beginPath();
    g.roundRect(-2.2, 4.4, 4.4, 1.6, 0.6);
    g.fill();
    shine(g, -5, -6.6, 2.2, 0.8, 0, 0.6);
  },

  // Mason: a grizzled captain. Fuller face, salt-and-pepper sideburns, a short trimmed beard
  // along the jaw with a mustache (his smile shows), thick grey brows, a cheek scar and a
  // peaked cap with a gold badge.
  mora(g) {
    // ears
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 8.6, 1, 1.6, 2.3, 0, 0, Math.PI * 2);
      g.fillStyle = '#e8a985';
      g.fill();
      stroke(g, 1.2);
    }
    const face = () => {
      g.beginPath();
      g.ellipse(0, 0.8, 8.4, 8.9, 0, 0, Math.PI * 2);
    };
    face();
    g.fillStyle = radial(g, '#ffe0c4', '#f2c19a', '#c98f66', 9);
    g.fill();
    g.save();
    face();
    g.clip();
    // sideburns and a short beard hugging the jaw, leaving the mouth and cheeks clear
    g.beginPath();
    g.moveTo(-9, -2.4);
    g.lineTo(-7.5, -2.4);
    g.quadraticCurveTo(-7.2, 4, -3.8, 6.9);
    g.quadraticCurveTo(0, 8.2, 3.8, 6.9);
    g.quadraticCurveTo(7.2, 4, 7.5, -2.4);
    g.lineTo(9, -2.4);
    g.lineTo(9, 11);
    g.lineTo(-9, 11);
    g.closePath();
    g.fillStyle = radial(g, '#b3a9a2', '#958a83', '#6b625d', 9, 0, 4);
    g.fill();
    // stubble flecks
    g.fillStyle = 'rgba(70,64,84,0.55)';
    for (const [fx, fy] of [[-6.2, 4.6], [-3.6, 7.8], [-1, 8.8], [1.6, 8.7], [4.2, 7.4], [6.4, 4.2], [-7.8, 1], [7.8, 1.1], [0.2, 9.4]]) {
      g.beginPath();
      g.arc(fx, fy, 0.35, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    face();
    stroke(g, 1.6);
    // beard's inner edge
    g.beginPath();
    g.moveTo(-7.5, -2.4);
    g.quadraticCurveTo(-7.2, 4, -3.8, 6.9);
    g.quadraticCurveTo(0, 8.2, 3.8, 6.9);
    g.quadraticCurveTo(7.2, 4, 7.5, -2.4);
    stroke(g, 0.8, 'rgba(70,58,54,0.7)');
    // smile
    g.beginPath();
    g.moveTo(-1.8, 5);
    g.quadraticCurveTo(0, 6, 1.8, 5);
    stroke(g, 0.8);
    // mustache: two neat rounded lobes under the nose
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(0, 3.1);
      g.quadraticCurveTo(s * 2.6, 2.3, s * 3.6, 4.1);
      g.quadraticCurveTo(s * 2, 4.5, 0, 4);
      g.closePath();
      g.fillStyle = '#857a74';
      g.fill();
      stroke(g, 0.7);
    }
    // nose, eyes and thick brows
    g.beginPath();
    g.ellipse(0, 1.5, 1.5, 1.2, 0, 0, Math.PI * 2);
    g.fillStyle = '#e8a07a';
    g.fill();
    stroke(g, 0.8);
    eye(g, -3, -1.2, 1.5, 1.5, '#5a8fd6');
    eye(g, 3, -1.2, 1.5, 1.5, '#5a8fd6');
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 1.3, -3.4);
      g.quadraticCurveTo(s * 3, -4.6, s * 4.9, -3.9);
      g.lineTo(s * 4.7, -3.1);
      g.quadraticCurveTo(s * 3, -3.7, s * 1.4, -2.7);
      g.closePath();
      g.fillStyle = '#8a8696';
      g.fill();
      stroke(g, 0.6);
    }
    // a small scar across the left cheek
    g.beginPath();
    g.moveTo(5, -0.2);
    g.lineTo(6.1, 2.2);
    stroke(g, 0.7, 'rgba(160,70,60,0.7)');
    // cap: crown, band, peak and gold badge
    g.beginPath();
    g.moveTo(-9, -4.2);
    g.quadraticCurveTo(-9.6, -10.8, 0, -11.6);
    g.quadraticCurveTo(9.6, -10.8, 9, -4.2);
    g.closePath();
    g.fillStyle = radial(g, '#4a5a9c', '#2a3a6b', '#16204a', 10, -2, -10);
    g.fill();
    stroke(g, 1.5);
    g.beginPath();
    g.roundRect(-9.2, -6, 18.4, 2.4, 1);
    g.fillStyle = '#16204a';
    g.fill();
    stroke(g, 1.1);
    g.beginPath();
    g.moveTo(-8.4, -4.1);
    g.quadraticCurveTo(0, -1.6, 8.4, -4.1);
    g.quadraticCurveTo(0, -2.9, -8.4, -4.1);
    g.fillStyle = '#10163a';
    g.fill();
    stroke(g, 1);
    g.beginPath();
    g.arc(0, -8.2, 1.7, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#fff3b0', '#ffc93c', '#c98a12', 1.7, -0.5, -0.5);
    g.fill();
    stroke(g, 0.7);
    shine(g, -4.8, -9.4, 1.8, 0.7, -0.3, 0.35);
  },

  // Quill: a squid navigator with a spotted mantle, curling tentacles with suckers and a monocle.
  quill(g) {
    for (const [tx, rot] of [[-5.5, 0.35], [-2, 0.1], [2, -0.1], [5.5, -0.35]]) {
      g.save();
      g.translate(tx, 5);
      g.rotate(rot);
      g.beginPath();
      g.moveTo(-1.6, 0);
      g.quadraticCurveTo(-2, 5, 0.6, 7.2);
      g.quadraticCurveTo(2.2, 6.6, 1.2, 5.6);
      g.quadraticCurveTo(1.6, 3, 1.6, 0);
      g.closePath();
      g.fillStyle = '#9a62d6';
      g.fill();
      stroke(g, 1);
      g.fillStyle = '#f0d8ff';
      for (const sy of [2, 3.8, 5.4]) {
        g.beginPath();
        g.arc(0.2, sy, 0.45, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();
    }
    g.beginPath();
    g.moveTo(0, -11);
    g.bezierCurveTo(8, -10, 9, 0, 7.5, 5);
    g.quadraticCurveTo(0, 7.5, -7.5, 5);
    g.bezierCurveTo(-9, 0, -8, -10, 0, -11);
    g.fillStyle = radial(g, '#ead6ff', '#c49bff', '#7d4ac0', 10, -2, -6);
    g.fill();
    stroke(g, 1.7);
    g.fillStyle = 'rgba(120,60,180,0.35)';
    for (const [sx, sy, sr] of [[-4, -7, 1.2], [3.5, -8, 0.9], [5.5, -4, 1.1], [-5.8, -3, 0.8], [0, -9, 0.7]]) {
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fill();
    }
    eye(g, -3, 0, 2.4, 2.7, '#ffb43c', -0.2);
    eye(g, 3, 0, 2.4, 2.7, '#ffb43c', -0.2);
    g.beginPath();
    g.arc(3, 0, 3.3, 0, Math.PI * 2);
    stroke(g, 0.9, '#c98a12');
    g.beginPath();
    g.moveTo(6.2, 1);
    g.quadraticCurveTo(7.5, 4, 6.4, 6);
    stroke(g, 0.5, '#c98a12');
    g.beginPath();
    g.ellipse(0, 4, 1.4, 0.9, 0, 0, Math.PI * 2);
    g.fillStyle = '#5a1f50';
    g.fill();
    shine(g, -3.5, -8, 2.2, 1, -0.4, 0.5);
  },

  // Barry: a space bear with textured fur, round ears, a snout and reflective goggles.
  grizz(g) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 6.3, -6.5, 3.2, 0, Math.PI * 2);
      g.fillStyle = radial(g, '#c8926a', '#9a6844', '#6b4428', 3.2, 0, 0);
      g.fill();
      stroke(g, 1.3);
      g.beginPath();
      g.arc(s * 6.3, -6.5, 1.7, 0, Math.PI * 2);
      g.fillStyle = '#e0b48c';
      g.fill();
    }
    g.beginPath();
    g.ellipse(0, 0.5, 8.4, 7.8, 0, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#d6a47a', '#a8724a', '#6b4428');
    g.fill();
    stroke(g, 1.7);
    g.strokeStyle = 'rgba(80,50,30,0.45)';
    g.lineWidth = 0.6;
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2;
      const rr = 6.8 + (i % 2) * 0.6;
      g.beginPath();
      g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.92 + 0.5);
      g.lineTo(Math.cos(a) * (rr - 1.3), Math.sin(a) * (rr - 1.3) * 0.92 + 0.5);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(0, 3.4, 4.2, 3.2, 0, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#fff0dc', '#ecc89c', '#c79a6a', 4, 0, 2);
    g.fill();
    stroke(g, 1.1);
    g.beginPath();
    g.ellipse(0, 2.2, 1.6, 1.1, 0, 0, Math.PI * 2);
    g.fillStyle = INK;
    g.fill();
    shine(g, -0.5, 1.8, 0.6, 0.3, 0, 0.8);
    g.beginPath();
    g.moveTo(0, 3.3);
    g.lineTo(0, 4.3);
    g.moveTo(-1.6, 5);
    g.quadraticCurveTo(0, 5.8, 1.6, 5);
    stroke(g, 0.9);
    // goggles with strap, rims and sky reflections
    g.beginPath();
    g.moveTo(-8.4, -2.2);
    g.lineTo(8.4, -2.2);
    stroke(g, 2.4, '#3a3150');
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 3.4, -2.2, 2.9, 0, Math.PI * 2);
      g.fillStyle = '#9aa4b5';
      g.fill();
      stroke(g, 1.1);
      g.beginPath();
      g.arc(s * 3.4, -2.2, 2.1, 0, Math.PI * 2);
      const lens = g.createLinearGradient(0, -4.3, 0, 0);
      lens.addColorStop(0, '#bff0ff');
      lens.addColorStop(1, '#3a8fe0');
      g.fillStyle = lens;
      g.fill();
      g.beginPath();
      g.moveTo(s * 3.4 - 1.4, -3);
      g.lineTo(s * 3.4 + 0.2, -4.1);
      stroke(g, 0.7, 'rgba(255,255,255,0.9)');
    }
  },

  // Lumi: a glowing star spirit with an inner gradient, rosy cheeks and orbiting sparkles.
  lumi(g) {
    g.save();
    g.shadowColor = '#ffe08a';
    g.shadowBlur = 10;
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? 4.6 : 10;
      const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.closePath();
    g.fillStyle = radial(g, '#ffffff', '#ffe08a', '#ffb43c', 10, 0, -1);
    g.fill();
    g.restore();
    stroke(g, 1.5);
    g.save();
    g.clip();
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.beginPath();
    g.ellipse(-2.5, -4, 3, 1.5, -0.6, 0, Math.PI * 2);
    g.fill();
    g.restore();
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * 2.4 - 1, 0);
      g.quadraticCurveTo(s * 2.4, -1.4, s * 2.4 + 1, 0);
      stroke(g, 1.1);
    }
    blush(g, 3.8, 1.8, 'rgba(255,140,90,0.55)');
    smile(g, 2.3, 1.6, true);
    g.fillStyle = '#ffffff';
    for (const [sx, sy, ss] of [[-9, -6, 0.9], [9.5, 3, 0.7], [-8, 7, 0.6]]) {
      g.beginPath();
      g.moveTo(sx, sy - ss * 2);
      g.quadraticCurveTo(sx, sy, sx + ss * 2, sy);
      g.quadraticCurveTo(sx, sy, sx, sy + ss * 2);
      g.quadraticCurveTo(sx, sy, sx - ss * 2, sy);
      g.quadraticCurveTo(sx, sy, sx, sy - ss * 2);
      g.fill();
    }
  },

  // Vex: a hotshot ace in a racing helmet with a centre stripe and a mirrored visor.
  vex(g) {
    g.beginPath();
    g.ellipse(0, 0, 8.6, 8.2, 0, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#ffd3a8', '#ff9f43', '#c9611a');
    g.fill();
    stroke(g, 1.7);
    g.save();
    g.beginPath();
    g.ellipse(0, 0, 8.6, 8.2, 0, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = '#ffffff';
    g.fillRect(-1.4, -9, 2.8, 18);
    g.fillStyle = '#1d1433';
    g.fillRect(-0.5, -9, 1, 18);
    g.restore();
    g.beginPath();
    g.roundRect(-7.2, -2.6, 14.4, 6.4, 3.2);
    const visor = g.createLinearGradient(0, -2.6, 0, 3.8);
    visor.addColorStop(0, '#5a6ab5');
    visor.addColorStop(0.5, '#1d1a40');
    visor.addColorStop(1, '#3a2f6b');
    g.fillStyle = visor;
    g.fill();
    stroke(g, 1.3);
    // one soft glare across the top of the visor
    g.beginPath();
    g.roundRect(-5.6, -1.8, 9, 1.3, 0.65);
    g.fillStyle = 'rgba(200,230,255,0.45)';
    g.fill();
    g.beginPath();
    g.roundRect(-3, 5, 6, 2, 1);
    g.fillStyle = '#3a3150';
    g.fill();
    shine(g, -4.5, -5.2, 2.4, 1.1, -0.5, 0.5);
  },

  // The Navigator: an ancient hooded being. Folds in the robe, a starfield inside the hood
  // and two calm glowing eyes.
  navigator(g) {
    g.beginPath();
    g.moveTo(0, -12);
    g.bezierCurveTo(9, -11, 11, -2, 10, 9);
    g.lineTo(-10, 9);
    g.bezierCurveTo(-11, -2, -9, -11, 0, -12);
    g.fillStyle = radial(g, '#5753a3', '#2e2b57', '#16142e', 13, -2, -8);
    g.fill();
    stroke(g, 1.7);
    g.strokeStyle = 'rgba(10,8,30,0.6)';
    g.lineWidth = 0.8;
    for (const [x0, x1] of [[-7, -8.5], [7, 8.5], [-3.5, -4.5], [3.5, 4.5]]) {
      g.beginPath();
      g.moveTo(x0, 2);
      g.quadraticCurveTo(x0 + (x1 - x0) * 0.5, 6, x1, 9);
      g.stroke();
    }
    g.beginPath();
    g.ellipse(0, 0, 6, 6.6, 0, 0, Math.PI * 2);
    g.fillStyle = '#05040f';
    g.fill();
    stroke(g, 1.2, '#8a84d6');
    g.save();
    g.beginPath();
    g.ellipse(0, 0, 6, 6.6, 0, 0, Math.PI * 2);
    g.clip();
    for (const [sx, sy, sr] of [[-3.5, -4, 0.35], [2.8, -4.6, 0.3], [4, 3.5, 0.3], [-4, 3, 0.25], [0.5, 4.8, 0.3], [-1, -5.5, 0.25]]) {
      g.fillStyle = 'rgba(220,230,255,0.9)';
      g.beginPath();
      g.arc(sx, sy, sr, 0, Math.PI * 2);
      g.fill();
    }
    const neb = g.createRadialGradient(2, 3, 0, 2, 3, 5);
    neb.addColorStop(0, 'rgba(155,140,255,0.35)');
    neb.addColorStop(1, 'rgba(155,140,255,0)');
    g.fillStyle = neb;
    g.fillRect(-6, -7, 12, 14);
    g.restore();
    g.save();
    g.shadowColor = '#8ef0ff';
    g.shadowBlur = 6;
    g.fillStyle = '#c9faff';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 2.2, -0.5, 1.1, 1.7, s * 0.15, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();
    g.save();
    g.shadowColor = '#ffd166';
    g.shadowBlur = 5;
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.moveTo(0, -11);
    g.quadraticCurveTo(0, -9, 1.6, -9);
    g.quadraticCurveTo(0, -9, 0, -7);
    g.quadraticCurveTo(0, -9, -1.6, -9);
    g.quadraticCurveTo(0, -9, 0, -11);
    g.fill();
    g.restore();
  },

  // Kip: the Supply Depot's young parts scout. Leather flight cap with ear flaps, brass
  // goggles pushed up, a tuft of orange hair, freckles and a big grin.
  kip(g) {
    // ear flaps hang below the cap on both sides
    for (const sd of [-1, 1]) {
      g.beginPath();
      g.roundRect(sd > 0 ? 6.2 : -9.6, -3, 3.4, 8.6, 1.6);
      g.fillStyle = radial(g, '#c08a5a', '#8a5a3a', '#5e3a22', 6, sd * 6, 0);
      g.fill();
      stroke(g, 1.2);
    }
    // face
    g.beginPath();
    g.ellipse(0, 1, 7.6, 8, 0, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#ffe2c4', '#f7c9a0', '#d49a6e');
    g.fill();
    stroke(g, 1.6);
    // orange tuft under the cap
    g.beginPath();
    g.moveTo(-4, -4.4);
    g.quadraticCurveTo(-2.4, -1.6, -0.6, -3.6);
    g.quadraticCurveTo(0.6, -1.4, 2.6, -3.8);
    g.quadraticCurveTo(3.6, -2.4, 4.6, -4.2);
    g.lineTo(4.6, -5);
    g.lineTo(-4, -5);
    g.closePath();
    g.fillStyle = '#ff9f43';
    g.fill();
    stroke(g, 0.9);
    // cap crown and band
    g.beginPath();
    g.moveTo(-8.6, -3.4);
    g.quadraticCurveTo(-9.4, -11.6, 0, -12);
    g.quadraticCurveTo(9.4, -11.6, 8.6, -3.4);
    g.quadraticCurveTo(0, -5.6, -8.6, -3.4);
    g.closePath();
    g.fillStyle = radial(g, '#c08a5a', '#8a5a3a', '#5e3a22', 10, -2, -9);
    g.fill();
    stroke(g, 1.5);
    g.strokeStyle = 'rgba(60,30,15,0.5)';
    g.lineWidth = 0.7;
    g.beginPath();
    g.moveTo(0, -11.6);
    g.lineTo(0, -5.2);
    g.stroke();
    // goggles pushed up on the cap: brass rims, blue lenses, a strap
    g.strokeStyle = '#3a2f48';
    g.lineWidth = 1.4;
    g.beginPath();
    g.moveTo(-8.4, -7);
    g.lineTo(8.4, -7);
    g.stroke();
    for (const gx of [-3.3, 3.3]) {
      g.beginPath();
      g.arc(gx, -7.4, 2.9, 0, Math.PI * 2);
      g.fillStyle = '#d9a632';
      g.fill();
      stroke(g, 1);
      g.beginPath();
      g.arc(gx, -7.4, 1.9, 0, Math.PI * 2);
      g.fillStyle = radial(g, '#e8fbff', '#7fd6ff', '#2a8fc0', 2, -0.6, -0.6);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)';
      g.beginPath();
      g.arc(gx - 0.7, -8.1, 0.55, 0, Math.PI * 2);
      g.fill();
    }
    // eyes, freckles, cheeks and a grin
    eye(g, -2.8, 0.4, 1.6, 1.7, '#3a2f48');
    eye(g, 2.8, 0.4, 1.6, 1.7, '#3a2f48');
    g.fillStyle = 'rgba(170,90,50,0.6)';
    for (const [fx, fy] of [[-4.6, 3], [-3.6, 3.7], [-5.2, 3.9], [4.6, 3], [3.6, 3.7], [5.2, 3.9]]) {
      g.beginPath();
      g.arc(fx, fy, 0.35, 0, Math.PI * 2);
      g.fill();
    }
    blush(g, -4.6, 3.2);
    blush(g, 4.6, 3.2);
    smile(g, 4.4, 2.6, true);
  },

  // Ondra: the quartermaster. Curly hair in a bun, warm brown skin, a headset with a mic, freckles.
  ondra(g) {
    g.beginPath();
    g.arc(0, -10, 4.4, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#6b4430', '#3a2418', '#1f120b', 4.4, -1, -1.5);
    g.fill();
    stroke(g, 1.2);
    g.beginPath();
    g.ellipse(0, 0.5, 7.6, 7.9, 0, 0, Math.PI * 2);
    g.fillStyle = radial(g, '#c08a64', '#8a5a3c', '#5e3a24');
    g.fill();
    stroke(g, 1.6);
    g.fillStyle = '#2a1810';
    g.beginPath();
    g.moveTo(-7.8, 1);
    g.quadraticCurveTo(-8.4, -8, 0, -8.6);
    g.quadraticCurveTo(8.4, -8, 7.8, 1);
    g.quadraticCurveTo(6, -4, 2, -4.6);
    g.quadraticCurveTo(-3, -3.6, -6, -3);
    g.closePath();
    g.fill();
    stroke(g, 1.1);
    g.fillStyle = '#3a2418';
    for (const [cx, cy] of [[-6.5, -5.5], [-4, -7.5], [-1, -8.4], [2.2, -8.2], [5, -6.8], [6.8, -4], [-7.2, -2.5]]) {
      g.beginPath();
      g.arc(cx, cy, 1.5, 0, Math.PI * 2);
      g.fill();
    }
    eye(g, -2.8, -0.5, 1.6, 1.8, '#6b3a1f');
    eye(g, 2.8, -0.5, 1.6, 1.8, '#6b3a1f');
    g.fillStyle = 'rgba(60,30,15,0.5)';
    for (const [fx, fy] of [[-4.3, 2.2], [-3.4, 2.8], [3.4, 2.8], [4.3, 2.2]]) {
      g.beginPath();
      g.arc(fx, fy, 0.35, 0, Math.PI * 2);
      g.fill();
    }
    blush(g, 4.8, 2.6, 'rgba(255,120,110,0.35)');
    smile(g, 3.6, 2.4, true);
    g.beginPath();
    g.arc(0, 0.5, 8.8, Math.PI * 1.12, Math.PI * 1.88);
    stroke(g, 1.7, '#3a3150');
    g.beginPath();
    g.roundRect(-10.2, -2.6, 3.4, 5.6, 1.5);
    g.fillStyle = radial(g, '#9ff0ff', '#4ecdc4', '#2a9d8f', 3, -9, -1);
    g.fill();
    stroke(g, 1);
    g.beginPath();
    g.moveTo(-8.6, 3);
    g.quadraticCurveTo(-7.4, 7.2, -2.6, 6.8);
    stroke(g, 1.1);
    g.beginPath();
    g.arc(-2.3, 6.8, 1.3, 0, Math.PI * 2);
    g.fillStyle = '#ffc93c';
    g.fill();
    stroke(g, 0.7);
    shine(g, -3.8, -5.8, 2, 0.8, -0.3, 0.25);
  },
};
