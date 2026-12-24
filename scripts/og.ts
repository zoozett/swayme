// 공유 미리보기 그림과 아이콘을 그리는 코드. scripts/og.mjs가 브라우저 안에서 실행한다
import { drawToy } from '../app/src/card.ts';
import { BODY, COLOR, HEAD_Y, R, RING, TICKS, onRing, pose } from '../app/src/toy.ts';

const DISPLAY = '"Hahmlet Variable"';
const canvas = (w: number, h: number) => {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  return [cv, cv.getContext('2d')!] as const;
};

function field(g: CanvasRenderingContext2D, w: number, h: number, x: number, slant: number) {
  g.fillStyle = COLOR.b;
  g.fillRect(0, 0, w, h);
  g.fillStyle = COLOR.a;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(x + slant, 0);
  g.lineTo(x - slant, h);
  g.lineTo(0, h);
  g.fill();
}

async function og(kind: 'home' | 'a' | 'b' | number) {
  await document.fonts.load(`800 100px ${DISPLAY}`, '나 좀 설득해 줘 정했어요 SwayMe');
  await document.fonts.load('800 40px "Pretendard Variable"', '0123456789°!');
  const [cv, g] = canvas(1200, 630);
  const deg = typeof kind === 'number' ? kind : 0;
  const picked = kind === 'a' || kind === 'b';
  const cx = 812;
  if (picked) field(g, 1200, 630, kind === 'a' ? 1300 : -100, 0);
  else field(g, 1200, 630, cx - (deg / 45) * 330, deg * 1.9);
  g.save();
  g.translate(cx, 588);
  g.scale(1.72, 1.72);
  g.strokeStyle = COLOR.ink;
  g.lineCap = 'round';
  for (const d of TICKS) {
    const big = d % 15 === 0;
    const [x1, y1] = onRing(d, RING - 8);
    const [x2, y2] = onRing(d, RING + (big ? 14 : 3));
    g.globalAlpha = big ? 1 : 0.4;
    g.lineWidth = big ? 4 : 2.5;
    g.beginPath();
    g.moveTo(x1, y1);
    g.lineTo(x2, y2);
    g.stroke();
  }
  g.restore();
  drawToy(g, cx, 588, 1.72, deg, picked ? '!' : `${Math.abs(deg)}°`);
  g.fillStyle = COLOR.ink;
  g.font = `800 112px ${DISPLAY}`;
  g.letterSpacing = '-4px';
  const lines = picked ? ['드디어', '정했어요'] : ['나 좀', '설득해 줘'];
  g.fillText(lines[0]!, 68, 268);
  g.fillText(lines[1]!, 68, 400);
  g.font = `800 42px ${DISPLAY}`;
  g.letterSpacing = '-1px';
  g.fillText('SwayMe', 70, 574);
  return cv.toDataURL('image/png');
}

function icon(size: number) {
  const [cv, g] = canvas(size, size);
  g.scale(size / 512, size / 512);
  field(g, 512, 512, 214, 22);
  g.save();
  drawToy(g, 222, 470, 1.5, 14, '');
  g.restore();
  return cv.toDataURL('image/png');
}

/** 브라우저 탭에 쓰는 아이콘. 작게 보이므로 눈을 키운다 */
const svg = () =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><clipPath id="c"><rect width="512" height="512" rx="116"/></clipPath><g clip-path="url(#c)"><path fill="${COLOR.b}" d="M0 0h512v512H0z"/><path fill="${COLOR.a}" d="M0 0h236l-44 512H0z"/><g transform="translate(222 480) scale(1.56) ${pose(14)}"><path fill="${COLOR.toy}" d="${BODY}"/><circle cy="${-R + 6}" r="50" fill="#fff"/><circle cy="${HEAD_Y - 2}" r="42" fill="#fff"/><g fill="${COLOR.ink}"><ellipse cx="-13" cy="${HEAD_Y - 2}" rx="8" ry="11"/><ellipse cx="17" cy="${HEAD_Y - 2}" rx="8" ry="11"/></g></g></g></svg>\n`;

Object.assign(window, { og, icon, svg });
