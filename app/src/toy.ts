// 오뚝이의 모양과 움직임. 화면(SVG)과 공유 그림(canvas)이 같은 치수를 쓴다.

import { MAX_DEG } from '../../shared/rules.ts';

export const COLOR = { a: '#FFD23A', b: '#BCA8FF', toy: '#F4452A', shine: '#FF6A4F', ink: '#1B1426', white: '#FFFFFF', cheek: '#FFB9AB' } as const;

/** 몸통 반지름. 바닥에 닿는 점이 (0,0)이고 위로 갈수록 y가 작아진다 */
export const R = 100;
const HEAD = 60;
const GAP = 128;
export const HEAD_Y = -R - GAP;
export const RING = 322;

const f1 = (n: number) => n.toFixed(2);

/** 큰 원과 작은 원을 부드러운 목으로 이은 외곽선 */
function outline(fillet = 34) {
  const a = R + fillet;
  const b = HEAD + fillet;
  const y = (a * a - b * b + GAP * GAP) / (2 * GAP);
  const x = Math.sqrt(a * a - y * y);
  const [fx, fy] = [x, -R - y];
  const t1 = [(fx * R) / a, -R + ((fy + R) * R) / a] as const;
  const t2 = [(fx * HEAD) / b, HEAD_Y + ((fy - HEAD_Y) * HEAD) / b] as const;
  return (
    `M${f1(-t1[0])} ${f1(t1[1])}A${R} ${R} 0 1 0 ${f1(t1[0])} ${f1(t1[1])}` +
    `A${fillet} ${fillet} 0 0 1 ${f1(t2[0])} ${f1(t2[1])}A${HEAD} ${HEAD} 0 1 0 ${f1(-t2[0])} ${f1(t2[1])}` +
    `A${fillet} ${fillet} 0 0 1 ${f1(-t1[0])} ${f1(t1[1])}Z`
  );
}
export const BODY = outline();
export const SHINE = `M-74 -122A78 78 0 0 1 -46 -163`;

const rad = (d: number) => (d * Math.PI) / 180;
/** 미끄러지지 않고 구르면서 기운다: 기운 각도만큼 옆으로 굴러간다 */
export const rollX = (deg: number) => R * rad(deg);
export const pose = (deg: number) => `translate(${f1(rollX(deg))} 0) rotate(${f1(deg)} 0 ${-R})`;

/** 각도기 위의 한 점 */
export const onRing = (deg: number, r: number) => {
  const t = rad(deg - 90);
  return [Math.cos(t) * r, Math.sin(t) * r] as const;
};
export const arc = (from: number, to: number, r: number) => {
  const [x1, y1] = onRing(from, r);
  const [x2, y2] = onRing(to, r);
  return `M${f1(x1)} ${f1(y1)}A${r} ${r} 0 0 ${to > from ? 1 : 0} ${f1(x2)} ${f1(y2)}`;
};
export const TICKS = Array.from({ length: 31 }, (_, i) => -MAX_DEG + i * 3);

/** 화면을 나누는 경계의 자리(%). 기운 쪽 색이 넓어진다 */
export const edgeAt = (deg: number) => 50 - (deg / MAX_DEG) * 38;

type Listener = (s: Sway) => void;

/** 용수철로 움직이는 오뚝이. 멈추면 계산도 멈춘다 */
export class Sway {
  deg: number;
  v = 0;
  target: number;
  held = false;
  flood: 'a' | 'b' | null = null;
  /** 경계선의 위, 가운데, 아래 자리와 속도 */
  edge: [number, number, number];
  private ev: [number, number, number] = [0, 0, 0];
  private raf = 0;
  private last = 0;

  constructor(
    start: number,
    private readonly paint: Listener,
    private readonly calm = false,
  ) {
    this.deg = start;
    this.target = start;
    this.edge = this.rest();
  }

  private rest(): [number, number, number] {
    if (this.flood) return this.flood === 'a' ? [108, 108, 108] : [-8, -8, -8];
    const x = edgeAt(this.deg);
    return [x + this.deg * 0.16, x, x - this.deg * 0.16];
  }

  to(deg: number, held = false) {
    this.target = deg;
    this.held = held;
    this.wake();
  }
  /** 옆에서 툭 민다 */
  nudge(v: number) {
    if (this.calm) return;
    this.v += v;
    this.wake();
  }
  fill(side: 'a' | 'b' | null) {
    this.flood = side;
    this.wake();
  }
  /** 움직임 없이 바로 그 자리에 놓는다 */
  put(deg: number) {
    this.deg = this.target = deg;
    this.v = 0;
    this.edge = this.rest();
    this.paint(this);
  }
  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  private wake() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    let dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    // 손에 잡혔을 때는 빠르게 따라오고, 놓으면 몇 번 흔들리다 선다
    const [k, c] = this.calm ? [220, 30] : this.held ? [420, 34] : [74, 4.6];
    while (dt > 0) {
      const h = Math.min(dt, 1 / 240);
      this.v += (-k * (this.deg - this.target) - c * this.v) * h;
      this.deg += this.v * h;
      const rest = this.rest();
      for (let i = 0; i < 3; i++) {
        const [ek, ec] = this.calm ? [220, 30] : [[70, 7.5], [120, 10], [190, 14]][i]!;
        this.ev[i]! += (-ek! * (this.edge[i]! - rest[i]!) - ec! * this.ev[i]!) * h;
        this.edge[i]! += this.ev[i]! * h;
      }
      dt -= h;
    }
    const goal = this.rest();
    const quiet =
      Math.abs(this.v) < 0.05 &&
      Math.abs(this.deg - this.target) < 0.05 &&
      this.edge.every((x, i) => Math.abs(x - goal[i]!) < 0.05 && Math.abs(this.ev[i]!) < 0.1);
    if (quiet) {
      this.deg = this.target;
      this.v = 0;
      this.edge = this.rest();
      this.raf = 0;
    } else this.raf = requestAnimationFrame(this.frame);
    this.paint(this);
  };
}

export const edgePath = ([t, m, b]: readonly [number, number, number]) =>
  `M0 0H${f1(t)}Q${f1(2 * m - (t + b) / 2)} 50 ${f1(b)} 100H0Z`;
