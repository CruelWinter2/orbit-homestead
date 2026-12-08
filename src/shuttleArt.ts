// Ondra's small cargo shuttle: rounded hull, cockpit glass, a crystal crate in its hold and legs.
// Drawn centred on (0, 0) in an 80 x 56 box, facing right.
import { INK } from './sprites';

export const SHUTTLE_SIZE = { w: 80, h: 56 };

export function paintShuttle(g: CanvasRenderingContext2D) {
  g.lineJoin = 'round';
  // legs
  g.strokeStyle = INK;
  g.lineWidth = 2.5;
  for (const sd of [-1, 1]) {
    g.beginPath();
    g.moveTo(sd * 18, 8);
    g.lineTo(sd * 26, 22);
    g.lineTo(sd * 31, 22);
    g.stroke();
  }
  // hull
  g.beginPath();
  g.moveTo(-34, 6);
  g.quadraticCurveTo(-34, -14, -12, -16);
  g.lineTo(16, -16);
  g.quadraticCurveTo(36, -14, 36, 2);
  g.quadraticCurveTo(36, 12, 22, 12);
  g.lineTo(-24, 12);
  g.quadraticCurveTo(-34, 12, -34, 6);
  g.closePath();
  const hg = g.createLinearGradient(0, -16, 0, 12);
  hg.addColorStop(0, '#f4f1ea');
  hg.addColorStop(1, '#a9b3c4');
  g.fillStyle = hg;
  g.fill();
  g.lineWidth = 2.5;
  g.stroke();
  // stripe and cockpit
  g.fillStyle = '#4ecdc4';
  g.fillRect(-32, 0, 66, 4);
  g.beginPath();
  g.moveTo(18, -13);
  g.quadraticCurveTo(32, -12, 33, -1);
  g.lineTo(18, -1);
  g.closePath();
  g.fillStyle = '#7fe3ff';
  g.fill();
  g.lineWidth = 1.8;
  g.stroke();
  g.fillStyle = 'rgba(255,255,255,0.7)';
  g.fillRect(21, -10, 3, 6);
  // open hold with a crate of Eon Crystals
  g.beginPath();
  g.roundRect(-24, -12, 30, 12, 3);
  g.fillStyle = '#3a3150';
  g.fill();
  g.lineWidth = 1.6;
  g.stroke();
  g.beginPath();
  g.roundRect(-20, -9, 22, 8, 2);
  g.fillStyle = '#c98a4a';
  g.fill();
  g.stroke();
  for (const [cx, cy, col] of [[-14, -11, '#5ae0ff'], [-8, -13, '#b36bff'], [-3, -11, '#7fe3ff']] as [number, number, string][]) {
    g.beginPath();
    g.moveTo(cx, cy - 4);
    g.lineTo(cx + 2.4, cy);
    g.lineTo(cx, cy + 3);
    g.lineTo(cx - 2.4, cy);
    g.closePath();
    g.fillStyle = col;
    g.fill();
    g.lineWidth = 1;
    g.stroke();
  }
  // engine nozzle
  g.beginPath();
  g.roundRect(-8, 12, 16, 5, 2);
  g.fillStyle = '#5f6878';
  g.fill();
  g.lineWidth = 1.6;
  g.stroke();
}
