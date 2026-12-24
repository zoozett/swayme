import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { LIMITS, clampDeg, tidy } from '../../shared/rules.ts';
import { api, fail, fit, go, lean, me, refreshMe, useTitle } from './lib.ts';
import { Stage } from './Stage.tsx';
import { Counter, Footer, Header } from './ui.tsx';

const DRAFT = 'swayme-draft';
interface Draft {
  title: string;
  a: string;
  b: string;
  detail: string;
  deg: number;
  openTo: 'link' | 'plaza';
}

/** 다른 서비스에서 /new?q=고민&a=왼쪽&b=오른쪽 으로 넘어오면 미리 채워 준다 */
function begin(): Draft {
  const q = new URLSearchParams(location.search);
  const base: Draft = { title: '', a: '', b: '', detail: '', deg: 0, openTo: 'link' };
  if (q.has('q') || q.has('a') || q.has('b'))
    return { ...base, title: tidy(q.get('q'), LIMITS.title), a: tidy(q.get('a'), LIMITS.option), b: tidy(q.get('b'), LIMITS.option) };
  try {
    const d = JSON.parse(sessionStorage.getItem(DRAFT) ?? '') as Partial<Draft>;
    return {
      title: tidy(d.title, LIMITS.title),
      a: tidy(d.a, LIMITS.option),
      b: tidy(d.b, LIMITS.option),
      detail: tidy(d.detail, LIMITS.detail, true),
      deg: clampDeg(Number(d.deg) || 0),
      openTo: d.openTo === 'plaza' ? 'plaza' : 'link',
    };
  } catch {
    return base;
  }
}

const HINTS = [
  ['퇴사할까, 말까?', '퇴사한다', '버틴다'],
  ['이사 갈 집, 어디로 할까?', '역세권 원룸', '언덕 위 투룸'],
  ['먼저 연락해 볼까?', '연락한다', '기다린다'],
  ['첫 노트북, 뭐로 살까?', '가벼운 것', '오래가는 것'],
] as const;

const endOfDay = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(23, 59, 59, 0);
  return d.getTime();
};
const TIMES = [
  ['없음', null],
  ['오늘 밤', 0],
  ['3일', 3],
  ['일주일', 7],
] as const;

export function NewPage() {
  useTitle('고민 올리기 - SwayMe');
  const who = me.use();
  const [d, set] = useState<Draft>(begin);
  const [days, setDays] = useState<number | null>(null);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hint] = useState(() => HINTS[Math.floor(Math.random() * HINTS.length)]!);
  const area = useRef<HTMLTextAreaElement>(null);
  const edit = (part: Partial<Draft>) => set((x) => ({ ...x, ...part }));

  useEffect(() => {
    sessionStorage.setItem(DRAFT, JSON.stringify(d));
  }, [d]);
  useLayoutEffect(() => {
    const t = area.current!;
    const grow = () => {
      t.style.height = 'auto';
      t.style.height = `${t.scrollHeight}px`;
    };
    grow();
    addEventListener('resize', grow);
    void document.fonts.ready.then(grow);
    return () => removeEventListener('resize', grow);
  }, [d.title]);

  const guest = !who || who.role === 'guest';
  const missing = !d.title.trim() ? '고민을 적어 주세요' : !d.a.trim() || !d.b.trim() ? '양쪽 선택지를 적어 주세요' : null;

  const submit = async (e: Event) => {
    e.preventDefault();
    if (missing || busy) return;
    if (d.openTo === 'plaza' && guest) return go('/join?next=/new');
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>('POST', '/q', { ...d, closesAt: days === null ? undefined : endOfDay(days) });
      sessionStorage.removeItem(DRAFT);
      void refreshMe();
      go(`/q/${id}`, true);
    } catch (err) {
      fail(err);
      setBusy(false);
    }
  };

  return (
    <>
      <main id="main">
        <form class="play" data-phase="write" onSubmit={submit}>
          <div class="play-stage">
            <Header on="stage" />
            <Stage
              class="full write"
              deg={d.deg}
              onChange={(deg) => {
                setTouched(true);
                edit({ deg });
              }}
              hint={!touched && !d.deg}
              names={{ a: d.a || '왼쪽', b: d.b || '오른쪽' }}
              top={
                <>
                  <p class="kicker">
                    <label for="q">무엇이 고민이에요?</label>
                    <Counter value={d.title} max={LIMITS.title} />
                  </p>
                  <textarea
                    id="q"
                    ref={area}
                    class="ask"
                    style={fit(d.title || hint[0])}
                    rows={1}
                    maxLength={LIMITS.title}
                    value={d.title}
                    placeholder={hint[0]}
                    enterkeyhint="next"
                    onInput={(e) => edit({ title: e.currentTarget.value.replace(/\n/g, ' ') })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.isComposing) {
                        e.preventDefault();
                        document.getElementById('a')?.focus();
                      }
                    }}
                  />
                </>
              }
              a={
                <input id="a" aria-label="왼쪽 선택지" maxLength={LIMITS.option} value={d.a} placeholder={hint[1]} onInput={(e) => edit({ a: e.currentTarget.value })} />
              }
              b={
                <input id="b" aria-label="오른쪽 선택지" maxLength={LIMITS.option} value={d.b} placeholder={hint[2]} onInput={(e) => edit({ b: e.currentTarget.value })} />
              }
            >
              <p class="go-line">
                {touched || d.deg ? `지금 내 마음은 ${lean(d.deg, d.a || '왼쪽', d.b || '오른쪽')}` : '지금 내 마음이 기운 만큼 오뚝이를 기울여 주세요'}
              </p>
            </Stage>
          </div>
          <div class="sheet">
            <label class="field">
              <span class="label">
                사정을 조금 더 <i>안 써도 돼요</i>
              </span>
              <textarea
                rows={4}
                maxLength={LIMITS.detail}
                value={d.detail}
                placeholder="왜 고민인지, 무엇이 걸리는지 적으면 더 잘 밀어 줄 수 있어요"
                onInput={(e) => edit({ detail: e.currentTarget.value })}
              />
              <Counter value={d.detail} max={LIMITS.detail} />
            </label>

            <fieldset class="seg">
              <legend class="label">언제까지 밀 수 있게 할까요?</legend>
              <div>
                {TIMES.map(([name, v]) => (
                  <label key={name}>
                    <input type="radio" name="until" checked={days === v} onChange={() => setDays(v)} />
                    <span>{name}</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <fieldset class="seg">
              <legend class="label">누가 볼 수 있게 할까요?</legend>
              <div>
                <label>
                  <input type="radio" name="open" checked={d.openTo === 'link'} onChange={() => edit({ openTo: 'link' })} />
                  <span>링크를 받은 사람만</span>
                </label>
                <label>
                  <input type="radio" name="open" checked={d.openTo === 'plaza'} onChange={() => edit({ openTo: 'plaza' })} />
                  <span>광장에도 올리기</span>
                </label>
              </div>
              {d.openTo === 'plaza' && (
                <p class="fine">
                  {guest
                    ? '모르는 사람도 보는 곳이라 가입한 다음에 올릴 수 있어요. 쓰던 글은 남아 있어요.'
                    : '모르는 사람도 보고 밀 수 있어요. 이름이나 회사처럼 알아볼 수 있는 내용은 빼 주세요.'}
                </p>
              )}
            </fieldset>

            <div class="bar">
              {missing && <p>{missing}</p>}
              <button class="btn big" disabled={!!missing || busy} aria-busy={busy}>
                {d.openTo === 'plaza' && guest ? '가입하고 올리기' : '고민 세우기'}
              </button>
            </div>
          </div>
        </form>
      </main>
      <Footer />
    </>
  );
}

