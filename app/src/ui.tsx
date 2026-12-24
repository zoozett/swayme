import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Push, Side } from '../../shared/rules.ts';
import { api, care, fail, me, tell, toast } from './lib.ts';
import { MiniToy } from './Stage.tsx';
import { BODY, COLOR, HEAD_Y, R, pose } from './toy.ts';

/** 살짝 기운 오뚝이. 작게 쓰므로 얼굴은 눈만 남긴다 */
export const Mark = () => (
  <svg class="mark" viewBox="-104 -290 248 292" width="29" height="34" aria-hidden="true">
    <g transform={pose(14)}>
      <path d={BODY} fill={COLOR.toy} />
      <circle cy={-R + 6} r="50" fill={COLOR.white} />
      <circle cy={HEAD_Y - 2} r="42" fill={COLOR.white} />
      <ellipse cx="-13" cy={HEAD_Y - 2} rx="8" ry="11" fill={COLOR.ink} />
      <ellipse cx="17" cy={HEAD_Y - 2} rx="8" ry="11" fill={COLOR.ink} />
    </g>
  </svg>
);

export function Header({ on }: { on: 'stage' | 'page' }) {
  const who = me.use();
  const here = (p: string) => (location.pathname === p ? 'page' : undefined);
  return (
    <header class="head" data-on={on}>
      <a class="logo" href="/" aria-label="SwayMe 첫 화면">
        <Mark />
        <span>SwayMe</span>
      </a>
      <nav aria-label="주요 메뉴">
        <a href="/plaza" aria-current={here('/plaza')}>
          광장
        </a>
        {who ? (
          <a href="/mine" aria-current={here('/mine')}>
            내 기록
            {!!who.news && (
              <b class="news">
                {who.news > 99 ? '99+' : who.news}
                <span class="sr">개의 새 소식</span>
              </b>
            )}
          </a>
        ) : (
          <a href="/login" aria-current={here('/login')}>
            로그인
          </a>
        )}
        {!here('/new') && (
          <a class="btn small" href="/new">
            <span class="wide">고민 </span>올리기
          </a>
        )}
      </nav>
    </header>
  );
}

export const Footer = () => (
  <footer class="foot">
    <p class="foot-line">실컷 흔들려 보고, 똑바로 서자.</p>
    <nav aria-label="안내">
      <a href="/about">SwayMe 소개</a>
      <a href="/contact">문의</a>
      <a href="/terms">이용약관</a>
      <a href="/privacy">
        <b>개인정보 처리방침</b>
      </a>
    </nav>
  </footer>
);

/** 흰 바탕의 일반 페이지 */
export function Page({ title, lead, narrow, children }: { title: string; lead?: ComponentChildren; narrow?: boolean; children: ComponentChildren }) {
  return (
    <>
      <Header on="page" />
      <main class={`page${narrow ? ' narrow' : ''}`} id="main">
        <h1>{title}</h1>
        {lead && <p class="lead">{lead}</p>}
        {children}
      </main>
      <Footer />
    </>
  );
}

export function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      class="dialog"
      aria-label={title}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      {open && (
        <div class="dialog-in">
          <div class="dialog-head">
            <h2>{title}</h2>
            <button type="button" class="icon" onClick={onClose} aria-label="닫기">
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M5 5l14 14M19 5L5 19" />
              </svg>
            </button>
          </div>
          {children}
        </div>
      )}
    </dialog>
  );
}

/** 누르면 일이 끝날 때까지 기다리는 단추 */
export function Act({ run, class: c = 'btn', disabled, wait, children }: { run: () => Promise<unknown>; class?: string; disabled?: boolean; wait?: string; children: ComponentChildren }) {
  const [busy, set] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => void (alive.current = false), []);
  return (
    <button
      type="button"
      class={c}
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={async () => {
        set(true);
        try {
          await run();
        } catch (e) {
          fail(e);
        }
        if (alive.current) set(false);
      }}
    >
      {busy && wait ? wait : children}
    </button>
  );
}

export function Toasts() {
  const t = toast.use();
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => toast.set(null), 3600);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div class="toasts" role="status" aria-live="polite">
      {t && <p key={t.n}>{t.text}</p>}
    </div>
  );
}

/** 많이 힘들어 보이는 글을 올리려 할 때 */
export function Care() {
  const open = care.use();
  return (
    <Dialog open={open} onClose={() => care.set(false)} title="지금 많이 힘든가요?">
      <p>이 고민은 다른 사람의 한마디에 맡기지 않았으면 해요. 말을 들어 줄 사람이 바로 있어요.</p>
      <div class="care">
        <a class="btn" href="tel:109">
          자살예방 상담전화 109
        </a>
        <a class="btn soft" href="tel:1388">
          청소년 상담전화 1388
        </a>
      </div>
      <p class="fine">두 곳 모두 24시간 받아요. 지금 위험하다면 119에 바로 전화해 주세요.</p>
      <p class="fine">다른 뜻으로 쓴 말이었다면 표현만 바꿔서 다시 올려 주세요.</p>
    </Dialog>
  );
}

const REASONS = [
  ['abuse', '욕설이나 비난'],
  ['private', '누군가의 개인정보'],
  ['ad', '광고나 도배'],
  ['danger', '위험하거나 불법인 내용'],
  ['etc', '그 밖의 문제'],
] as const;

export function Report({ kind, id, onDone }: { kind: 'q' | 'p'; id: string; onDone: () => void }) {
  return (
    <div class="menu">
      <p>무엇이 문제인가요?</p>
      {REASONS.map(([reason, text]) => (
        <Act
          key={reason}
          class="menu-item"
          run={async () => {
            await api('POST', '/report', { kind, id, reason });
            tell('신고했어요. 확인할게요.');
            onDone();
          }}
        >
          {text}
        </Act>
      ))}
    </div>
  );
}

const Dots = () => (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <circle cx="5" cy="12" r="1.8" />
    <circle cx="12" cy="12" r="1.8" />
    <circle cx="19" cy="12" r="1.8" />
  </svg>
);

interface BubbleProps {
  p: Push;
  label: string;
  /** 고를 수 있을 때: 이 말에 흔들렸는지 */
  pick?: { on: boolean; set: () => void };
  owner?: boolean;
  onHide?: () => Promise<unknown>;
  onRemove?: () => Promise<unknown>;
}

export function Bubble({ p, label, pick, owner, onHide, onRemove }: BubbleProps) {
  const [menu, setMenu] = useState(false);
  const [report, setReport] = useState(false);
  const close = () => {
    setMenu(false);
    setReport(false);
  };
  const text = (
    <>
      <span class="bub-side">{label}</span>
      <span class="bub-text">{p.body}</span>
    </>
  );
  return (
    <li class="bub" data-side={p.side} data-off={p.hidden || p.waiting ? '' : undefined} data-on={pick?.on ? '' : undefined}>
      {pick ? (
        <label class="bub-box">
          <input type="radio" name="cause" checked={pick.on} onChange={pick.set} />
          {text}
        </label>
      ) : (
        <div class="bub-box">{text}</div>
      )}
      <div class="bub-foot">
        <span>
          {p.nick}
          {p.mine && ' (나)'}
        </span>
        {p.waiting && <span>확인 중이에요</span>}
        {p.hidden && <span>가려졌어요</span>}
        {p.moved > 0 && <b>{p.movers > 1 ? `${p.movers}명, ${p.moved}° 움직임` : `${p.moved}° 움직임`}</b>}
        {(p.source === 'person' || owner) && (
          <button type="button" class="icon tiny" aria-label="더 보기" onClick={() => setMenu(true)}>
            <Dots />
          </button>
        )}
      </div>
      <Dialog open={menu} onClose={close} title={report ? '신고하기' : '이 한마디를'}>
        {report ? (
          <Report kind="p" id={p.id} onDone={close} />
        ) : (
          <div class="menu">
            {onHide && (
              <Act class="menu-item" run={() => onHide().then(close)}>
                {p.hidden ? '다시 보이게 하기' : '내 고민에서 가리기'}
              </Act>
            )}
            {p.mine && onRemove && (
              <Act class="menu-item" run={() => onRemove().then(close)}>
                지우기
              </Act>
            )}
            {!p.mine && p.source === 'person' && (
              <button type="button" class="menu-item" onClick={() => setReport(true)}>
                신고하기
              </button>
            )}
          </div>
        )}
      </Dialog>
    </li>
  );
}

export function Counter({ value, max }: { value: string; max: number }) {
  const n = [...value].length;
  return (
    <span class="count" data-near={n > max * 0.85 ? '' : undefined}>
      {n}/{max}
    </span>
  );
}

export function Gone({ message, title = '여긴 아무것도 없어요' }: { message: string; title?: string }) {
  return (
    <>
      <Header on="page" />
      <main class="page gone" id="main">
        <MiniToy deg={38} size={150} />
        <h1>{title}</h1>
        <p class="lead">{message}</p>
        <a class="btn" href="/">
          오늘의 고민 보러 가기
        </a>
      </main>
      <Footer />
    </>
  );
}

export const sideName = (s: Side, q: { a: string; b: string }) => (s === 'a' ? q.a : q.b);
