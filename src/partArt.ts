// Parts for crafting: their names and their icon (a machined cog in the rarity's colour;
// a Legendary item's named part is gold with a star).
import { NAMED_PARTS, RARITY, type Rarity } from './balance';
import { INK } from './sprites';

const GENERIC = ['common', 'rare', 'epic'];

export function partRarity(id: string): Rarity {
  return GENERIC.includes(id) ? (id as Rarity) : 'legendary';
}

export function partName(id: string, n = 1): string {
  if (GENERIC.includes(id)) return `${RARITY[id as Rarity].name} Part${n === 1 ? '' : 's'}`;
  const p = NAMED_PARTS.find((x) => x.id === id);
  const name = p?.name ?? id;
  return n === 1 ? name : `${name}s`;
}

export function drawPart(g: CanvasRenderingContext2D, id: string, x: number, y: number, r: number) {
  const rar = partRarity(id);
  const col = RARITY[rar].color;
  const deep = RARITY[rar].deep;
  g.save();
  g.translate(x, y);
  g.lineJoin = 'round';
  // cog
  const teeth = 8;
  g.beginPath();
  for (let i = 0; i < teeth * 2; i++) {
    const a = (i / (teeth * 2)) * Math.PI * 2;
    const rr = i % 2 ? r * 0.78 : r;
    const a2 = a + Math.PI / (teeth * 2);
    g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    g.lineTo(Math.cos(a2) * rr, Math.sin(a2) * rr);
  }
  g.closePath();
  const gr = g.createRadialGradient(-r * 0.3, -r * 0.35, r * 0.1, 0, 0, r);
  gr.addColorStop(0, '#ffffff');
  gr.addColorStop(0.45, col);
  gr.addColorStop(1, deep);
  g.fillStyle = gr;
  g.fill();
  g.strokeStyle = INK;
  g.lineWidth = Math.max(1.4, r * 0.12);
  g.stroke();
  // hub
  g.beginPath();
  g.arc(0, 0, r * 0.36, 0, Math.PI * 2);
  g.fillStyle = '#3a3150';
  g.fill();
  g.stroke();
  if (rar === 'legendary') {
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const rr = i % 2 ? r * 0.12 : r * 0.28;
      g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    }
    g.closePath();
    g.fillStyle = '#fff3b0';
    g.fill();
  } else {
    g.beginPath();
    g.arc(0, 0, r * 0.14, 0, Math.PI * 2);
    g.fillStyle = col;
    g.fill();
  }
  g.restore();
}
