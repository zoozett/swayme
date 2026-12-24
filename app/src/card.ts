// 자랑하기용 그림(1080×1350)을 이 기기에서 바로 그린다

import type { Move, Side } from '../../shared/rules.ts';
import { BODY, COLOR, HEAD_Y, R, RING, SHINE, TICKS, arc, edgeAt, onRing, rollX } from './toy.ts';

const W = 1080;
const H = 1350;
const DISPLAY = '"Hahmlet Variable", "Pretendard Variable", serif';
const TEXT = '"Pretendard Variable", sans-serif';

export interface CardInput {
  kicker: string;
  title: string;
  a: string;
  b: string;
  big: string;
  small: string;
  deg: number;
  from?: number | null;
  picked?: Side | null;
  moves?: Move[];
  degStart?: number;
}

function wrap(g: CanvasRenderingContext2D, text: string, width: number, max: number) {
  const lines: string[] = [];
  let line = '';
  // 띄어쓰기에서 끊고, 한 낱말이 너무 길면 글자에서 끊는다
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width <= width) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const ch of word) {
      if (g.measureText(line + ch).width > width) {
        lines.push(line);
        line = '';
      }
      line += ch;
    }
  }
  if (line) lines.push(line);
  if (lines.length > max) {
    lines.length = max;
    lines[max - 1] = `${lines[max - 1]!.slice(0, -1)}…`;
  }
  return lines;
}

export function drawToy(g: CanvasRenderingContext2D, x: number, y: number, scale: number, deg: number, belly: string) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.fillStyle = 'rgb(27 20 38 / .16)';
  g.beginPath();
  g.ellipse(rollX(deg), 3, 66, 6, 0, 0, 7);
  g.fill();
  g.translate(rollX(deg), -R);
  g.rotate((deg * Math.PI) / 180);
  g.translate(0, R);
  g.fillStyle = COLOR.toy;
  g.fill(new Path2D(BODY));
  g.strokeStyle = COLOR.shine;
  g.lineWidth = 11;
  g.lineCap = 'round';
  g.stroke(new Path2D(SHINE));
  const dot = (cx: number, cy: number, rx: number, ry: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, 7);
    g.fill();
  };
  dot(0, -R + 6, 52, 52, COLOR.white);
  dot(0, HEAD_Y - 2, 43, 43, COLOR.white);
  dot(-26, HEAD_Y + 11, 7, 7, COLOR.cheek);
  dot(26, HEAD_Y + 11, 7, 7, COLOR.cheek);
  const look = Math.max(-9, Math.min(9, deg * 0.2));
  dot(-14 + look, HEAD_Y - 4, 5.6, 8.2, COLOR.ink);
  dot(14 + look, HEAD_Y - 4, 5.6, 8.2, COLOR.ink);
  g.strokeStyle = COLOR.ink;
  g.lineWidth = 4;
  g.stroke(new Path2D(`M-7 ${HEAD_Y + 13}q7 6.5 14 0`));
  g.fillStyle = COLOR.ink;
  g.font = `800 42px ${TEXT}`;
  g.textAlign = 'center';
  g.fillText(belly, 3, -R + 21);
  g.restore();
}

export async function drawCard(c: CardInput): Promise<Blob> {
  const all = `${c.kicker}${c.title}${c.a}${c.b}${c.big}${c.small}0123456789°!SwayMe`;
  await Promise.all([
    document.fonts.load(`800 80px "Hahmlet Variable"`, all),
    document.fonts.load(`700 40px "Pretendard Variable"`, all),
    document.fonts.load(`800 40px "Pretendard Variable"`, all),
  ]).catch(() => {});
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  // 바탕: 기운 만큼 나뉜 두 색
  g.fillStyle = c.picked === 'a' ? COLOR.a : COLOR.b;
  g.fillRect(0, 0, W, H);
  if (!c.picked) {
    const x = (edgeAt(c.deg) / 100) * W;
    const s = c.deg * 0.16 * (W / 100);
    g.fillStyle = COLOR.a;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(x + s, 0);
    g.lineTo(x - s, H);
    g.lineTo(0, H);
    g.fill();
  }
  g.fillStyle = COLOR.ink;
  g.textBaseline = 'alphabetic';
  g.font = `700 34px ${TEXT}`;
  g.fillText(c.kicker, 72, 112);
  g.font = `800 76px ${DISPLAY}`;
  let y = 208;
  for (const l of wrap(g, c.title, W - 144, 3)) {
    g.fillText(l, 72, y);
    y += 94;
  }

  // 가운데: 각도기와 오뚝이
  const ox = W / 2;
  const oy = 992;
  const k = 1.5;
  g.save();
  g.translate(ox, oy);
  g.scale(k, k);
  g.lineCap = 'round';
  g.strokeStyle = COLOR.ink;
  const way = c.picked && c.moves?.length && c.degStart !== undefined ? [c.degStart, ...c.moves.map((m) => m.to)].slice(-6) : null;
  if (way) {
    // 정한 고민은 눈금 대신 마음이 지나온 자리를 안에서 바깥으로 그린다
    g.lineWidth = 7;
    way.slice(1).forEach((d, i) => {
      const r = RING - 14 + i * 17;
      g.stroke(new Path2D(arc(way[i]!, d, r)));
      if (i) {
        const [x1, y1] = onRing(way[i]!, r - 17);
        const [x2, y2] = onRing(way[i]!, r);
        g.beginPath();
        g.moveTo(x1, y1);
        g.lineTo(x2, y2);
        g.stroke();
      }
    });
    const [px, py] = onRing(way[0]!, RING - 14);
    g.fillStyle = COLOR.white;
    g.beginPath();
    g.arc(px, py, 9, 0, 7);
    g.fill();
    g.stroke();
  }
  for (const d of way ? [] : TICKS) {
    const big = d % 15 === 0;
    const [x1, y1] = onRing(d, RING);
    const [x2, y2] = onRing(d, RING + (big ? 26 : 13));
    g.globalAlpha = big ? 1 : 0.4;
    g.lineWidth = big ? 4 : 2.5;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }
  g.globalAlpha = 1;
  if (c.from != null && c.from !== c.deg && !c.picked) {
    g.strokeStyle = COLOR.toy;
    g.lineWidth = 12;
    g.stroke(new Path2D(arc(c.from, c.deg, RING - 18)));
    const [px, py] = onRing(c.from, RING - 18);
    g.fillStyle = COLOR.white;
    g.beginPath();
    g.arc(px, py, 10, 0, 7);
    g.fill();
    g.stroke();
  }
  g.restore();
  drawToy(g, ox, oy, k, c.picked ? 0 : c.deg, c.picked ? '!' : `${Math.abs(c.deg)}°`);

  g.fillStyle = COLOR.ink;
  const weight = (side: Side) => Math.round(560 + ((side === 'b' ? 1 : -1) * c.deg * 300) / 45);
  if (!c.picked) {
    g.font = `${weight('a')} 50px ${DISPLAY}`;
    g.textAlign = 'left';
    g.fillText(c.a, 72, 1078);
    g.font = `${weight('b')} 50px ${DISPLAY}`;
    g.textAlign = 'right';
    g.fillText(c.b, W - 72, 1078);
  }
  g.textAlign = 'left';
  g.font = `800 84px ${DISPLAY}`;
  let by = 1188;
  for (const l of wrap(g, c.big, W - 144, 1)) {
    g.fillText(l, 72, by);
    by += 90;
  }
  g.font = `600 34px ${TEXT}`;
  g.fillText(wrap(g, c.small, W - 144, 1)[0] ?? '', 72, 1244);
  g.font = `800 34px ${DISPLAY}`;
  g.fillText('SwayMe', 72, 1300);
  g.font = `500 28px ${TEXT}`;
  g.textAlign = 'right';
  g.fillText(location.host, W - 72, 1300);
  return new Promise((ok, no) => cv.toBlob((b) => (b ? ok(b) : no(new Error('toBlob'))), 'image/png'));
}
