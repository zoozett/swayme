import type { ComponentChildren } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef } from 'preact/hooks';
import { BINS, MAX_DEG, clampDeg, type Side } from '../../shared/rules.ts';
import { BODY, COLOR, HEAD_Y, R, RING, SHINE, Sway, TICKS, arc, edgePath, onRing, pose, rollX } from './toy.ts';

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Mood = 'smile' | 'shut' | 'oh';

/** 오뚝이 그림. 움직임은 바깥에서 ref로 바꾼다 */
export function Toy({ deg, belly, mood = 'smile' }: { deg: number; belly?: string; mood?: Mood }) {
  return (
    <g class="toy-body" transform={pose(deg)}>
      <path d={BODY} fill={COLOR.toy} />
      <path d={SHINE} fill="none" stroke={COLOR.shine} stroke-width="11" stroke-linecap="round" />
      <circle cx="0" cy={-R + 6} r="52" fill={COLOR.white} />
      <text class="toy-deg" x="3" y={-R + 21} text-anchor="middle">
        {belly ?? `${Math.abs(Math.round(deg))}°`}
      </text>
      <circle cx="0" cy={HEAD_Y - 2} r="43" fill={COLOR.white} />
      <g class="toy-face" data-mood={mood}>
        <circle cx="-26" cy={HEAD_Y + 11} r="7" fill={COLOR.cheek} />
        <circle cx="26" cy={HEAD_Y + 11} r="7" fill={COLOR.cheek} />
        <g class="toy-eyes">
          <ellipse cx="-14" cy={HEAD_Y - 4} rx="5.6" ry="8.2" fill={COLOR.ink} />
          <ellipse cx="14" cy={HEAD_Y - 4} rx="5.6" ry="8.2" fill={COLOR.ink} />
        </g>
        <path class="toy-lids" d={`M-21 ${HEAD_Y - 3}q7 6 14 0M7 ${HEAD_Y - 3}q7 6 14 0`} />
        <path class="toy-smile" d={`M-7 ${HEAD_Y + 13}q7 6.5 14 0`} />
        <ellipse class="toy-oh" cx="0" cy={HEAD_Y + 17} rx="5" ry="6.5" fill={COLOR.ink} />
      </g>
    </g>
  );
}

export interface StageHandle {
  nudge: (side: Side, power?: number) => void;
}

interface Props {
  deg: number;
  a: ComponentChildren;
  b: ComponentChildren;
  top?: ComponentChildren;
  children?: ComponentChildren;
  /** 있으면 끌어서 기울일 수 있다 */
  onChange?: (deg: number) => void;
  /** 화면 낭독기가 읽을 선택지 이름 */
  names?: { a: string; b: string };
  /** 처음 기울기. 각도기에 지금까지 움직인 만큼을 붉은 호로 보여 준다 */
  from?: number | null;
  bins?: number[] | null;
  flood?: Side | null;
  belly?: string;
  hint?: boolean;
  handle?: { current: StageHandle | null };
  class?: string;
}

const GRIP = 0.62; // 머리까지의 거리에 견준 끌기 감도

export function Stage(p: Props) {
  const root = useRef<HTMLElement>(null);
  const scene = useRef<HTMLDivElement>(null);
  const field = useRef<SVGPathElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const sway = useRef<Sway | null>(null);
  const onChange = useRef(p.onChange);
  onChange.current = p.onChange;
  const fixed = useRef(p.belly);
  fixed.current = p.belly;
  const id = useId();

  useLayoutEffect(() => {
    const el = root.current!;
    const toy = svg.current!.querySelector<SVGGElement>('.toy-body')!;
    const face = svg.current!.querySelector<SVGGElement>('.toy-face')!;
    const eyes = svg.current!.querySelector<SVGGElement>('.toy-eyes')!;
    const num = svg.current!.querySelector<SVGTextElement>('.toy-deg')!;
    const shade = svg.current!.querySelector<SVGEllipseElement>('.toy-shade')!;
    const base = face.dataset.mood;
    const s = new Sway(
      p.deg,
      (s) => {
        toy.setAttribute('transform', pose(s.deg));
        shade.setAttribute('cx', rollX(s.deg).toFixed(1));
        const look = Math.max(-9, Math.min(9, s.deg * 0.2 + s.v * 0.03));
        eyes.setAttribute('transform', `translate(${look.toFixed(1)} 0)`);
        face.dataset.mood = Math.abs(s.v) > 60 ? 'oh' : base;
        const n = fixed.current ?? `${Math.abs(Math.round(s.deg))}°`;
        if (num.textContent !== n) num.textContent = n;
        field.current!.setAttribute('d', edgePath(s.edge));
        // 기운 쪽 글자가 무거워진다
        const lean = Math.max(-1, Math.min(1, s.deg / MAX_DEG));
        el.style.setProperty('--lean', lean.toFixed(3));
      },
      calm(),
    );
    sway.current = s;
    if (p.flood) s.flood = p.flood;
    s.put(p.deg);
    if (p.handle) p.handle.current = { nudge: (side, power = 130) => s.nudge(side === 'a' ? -power : power) };
    // 나타날 때 한 번 흔들리고 선다
    const t = setTimeout(() => s.nudge(p.deg > 0 ? -95 : 95), 260);
    // 스크롤하면 제목은 지나가고 오뚝이만 위에 붙어 있게, 제목 높이를 알려 준다
    const top = el.querySelector<HTMLElement>('.stage-top');
    const watch = new ResizeObserver(() => el.parentElement?.style.setProperty('--stick', `${-(top!.offsetTop + top!.offsetHeight)}px`));
    if (top) watch.observe(top);
    return () => {
      clearTimeout(t);
      watch.disconnect();
      s.stop();
    };
  }, []);

  useEffect(() => {
    const s = sway.current!;
    if (!s.held) s.to(p.flood ? 0 : p.deg);
  }, [p.deg, p.flood]);
  useEffect(() => sway.current!.fill(p.flood ?? null), [p.flood]);

  // 손가락이나 마우스로 끌기. 위아래로 밀면 화면이 스크롤된다
  const grab = useRef<{ id: number; x: number; from: number; far: boolean } | null>(null);
  const degAt = (x: number) => {
    const box = svg.current!.getBoundingClientRect();
    const scale = svg.current!.getScreenCTM()?.a ?? 1;
    return clampDeg((((x - (box.left + box.width / 2)) / scale / (R + -HEAD_Y * GRIP)) * 180) / Math.PI);
  };
  const down = (e: PointerEvent) => {
    if (e.button !== 0) return;
    if (!onChange.current) {
      // 구경하는 사람도 툭 건드려 볼 수 있다
      const box = svg.current!.getBoundingClientRect();
      sway.current!.nudge(e.clientX < box.left + box.width / 2 ? 110 : -110);
      return;
    }
    grab.current = { id: e.pointerId, x: e.clientX, from: sway.current!.target, far: false };
  };
  const drag = (e: PointerEvent) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    if (!g.far) {
      if (Math.abs(e.clientX - g.x) < 4) return;
      g.far = true;
      scene.current!.setPointerCapture(e.pointerId);
      root.current!.dataset.held = '';
    }
    const next = clampDeg(g.from + degAt(e.clientX) - degAt(g.x));
    if (next !== sway.current!.target) {
      if (next % 15 === 0) navigator.vibrate?.(5);
      sway.current!.to(next, true);
      onChange.current!(next);
    }
  };
  const up = (e: PointerEvent) => {
    const g = grab.current;
    if (!g || g.id !== e.pointerId) return;
    grab.current = null;
    delete root.current!.dataset.held;
    const s = sway.current!;
    if (!g.far && e.type === 'pointerup') {
      const next = degAt(e.clientX);
      s.to(next);
      onChange.current!(next);
    } else s.to(s.target);
  };

  const side = p.deg < 0 ? p.names?.a : p.names?.b;
  const max = Math.max(1, ...(p.bins ?? []));
  const people = (p.bins ?? []).reduce((x, y) => x + y, 0);

  return (
    <section ref={root} class={`stage ${p.class ?? ''}`} data-live={p.onChange ? '' : undefined} data-flood={p.flood ?? undefined}>
      <svg class="stage-field" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path ref={field} fill={COLOR.a} />
      </svg>
      {p.top && <div class="stage-top">{p.top}</div>}
      <div ref={scene} class="scene" onPointerDown={down} onPointerMove={drag} onPointerUp={up} onPointerCancel={up}>
        <svg ref={svg} class="scene-svg" viewBox={p.bins ? '-316 -452 632 468' : '-250 -366 500 382'} preserveAspectRatio="xMidYMax meet" aria-hidden="true">
          <g class="ticks">
            {TICKS.map((d) => {
              const big = d % 15 === 0;
              const [x1, y1] = onRing(d, RING);
              const [x2, y2] = onRing(d, RING + (big ? 26 : 13));
              return <line key={d} x1={x1} y1={y1} x2={x2} y2={y2} data-big={big ? '' : undefined} />;
            })}
          </g>
          {p.bins && people > 0 && (
            <g class="bins">
              {p.bins.map((n, i) => {
                const w = (MAX_DEG * 2) / BINS;
                const mid = -MAX_DEG + w * (i + 0.5);
                // 사람이 적을 때는 한 명을 점 하나로, 많아지면 막대로 보여 준다
                if (max <= 7)
                  return Array.from({ length: n }, (_, j) => {
                    const [x, y] = onRing(mid, RING + 42 + j * 12.5);
                    return <circle key={`${i}-${j}`} cx={x} cy={y} r="5.2" />;
                  });
                if (!n) return null;
                const [x1, y1] = onRing(mid, RING + 40);
                const [x2, y2] = onRing(mid, RING + 41 + (n / max) * 74);
                return <line key={i} x1={x1} y1={y1} x2={x2} y2={y2} />;
              })}
            </g>
          )}
          {p.from != null && (
            <g class="trail">
              {p.from !== p.deg && <path d={arc(p.from, p.deg, RING - 16)} />}
              <circle cx={onRing(p.from, RING - 16)[0]} cy={onRing(p.from, RING - 16)[1]} r="8" />
            </g>
          )}
          <ellipse class="toy-shade" cx="0" cy="3" rx="66" ry="6" />
          <Toy deg={p.deg} belly={p.belly} />
          {p.hint && (
            <g class="hint" aria-hidden="true">
              <path d="M-136 -222c-24 15-40 36-47 60M-187 -183l4 21 21-8M136 -222c24 15 40 36 47 60M187 -183l-4 21-21-8" />
            </g>
          )}
        </svg>
        {p.onChange && (
          <input
            id={id}
            class="scene-range"
            type="range"
            min={-MAX_DEG}
            max={MAX_DEG}
            step={1}
            value={p.deg}
            aria-label="마음의 기울기"
            aria-valuetext={p.deg === 0 ? '딱 반반' : `${side ?? (p.deg < 0 ? '왼쪽' : '오른쪽')} 쪽으로 ${Math.abs(p.deg)}도`}
            onInput={(e) => p.onChange!(clampDeg(Number(e.currentTarget.value)))}
          />
        )}
      </div>
      <div class="sides">
        {p.flood !== 'b' && <div class="side side-a">{p.a}</div>}
        {p.flood !== 'a' && <div class="side side-b">{p.b}</div>}
      </div>
      {p.children}
    </section>
  );
}

/** 목록과 카드에 쓰는 멈춰 있는 작은 오뚝이 */
export function MiniToy({ deg, picked, size = 72 }: { deg: number; picked?: Side | null; size?: number }) {
  return (
    <svg class="mini" viewBox="-150 -300 300 306" width={size} height={size} aria-hidden="true">
      <Toy deg={picked ? 0 : deg} belly={picked ? '!' : undefined} />
    </svg>
  );
}
