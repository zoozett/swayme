import { useEffect, useRef, useState } from 'preact/hooks';
import { LIMITS, other, pull, sideOf, type Daily, type Side } from '../../shared/rules.ts';
import { drawCard } from './card.ts';
import { api, fail, fit, lean, refreshMe, shareImage, shareLink, useLoad, useTitle } from './lib.ts';
import { Stage, calm, type StageHandle } from './Stage.tsx';
import { Act, Bubble, Counter, Footer, Gone, Header, sideName } from './ui.tsx';

export function DailyPage({ no }: { no: number | null }) {
  const { data, error, put, reload } = useLoad<Daily>(no ? `/daily/${no}` : '/daily');
  if (error && !data)
    return error.status === 404 ? <Gone message={error.message} /> : <Retry message={error.message} again={reload} />;
  if (!data) return <Waiting />;
  return <Play key={data.id} d={data} put={put} />;
}

export const Waiting = () => (
  <>
    <Header on="stage" />
    <main id="main" aria-busy="true">
      <Stage class="full" deg={0} a="" b="" belly="…" top={<p class="kicker">잠시만요</p>} />
    </main>
  </>
);

export function Retry({ message, again }: { message: string; again: () => void }) {
  return (
    <>
      <Header on="page" />
      <main class="page gone" id="main">
        <h1>불러오지 못했어요</h1>
        <p class="lead">{message}</p>
        <button type="button" class="btn" onClick={again}>
          다시 불러오기
        </button>
      </main>
    </>
  );
}

function Play({ d, put }: { d: Daily; put: (d: Daily) => void }) {
  const before = d.play?.before ?? null;
  const done = d.play?.after ?? null;
  const phase = before === null ? 'lean' : done === null ? 'hear' : 'done';
  const [deg, setDeg] = useState(done ?? before ?? 0);
  const [touched, setTouched] = useState(false);
  const [cause, setCause] = useState<string | null>(null);
  const stage = useRef<StageHandle | null>(null);
  useTitle(d.no === d.today ? 'SwayMe - 나 좀 설득해 줘' : `${d.title} - SwayMe`);

  const names = { a: d.a, b: d.b };
  const change = (v: number) => {
    setDeg(v);
    setTouched(true);
  };
  const canPick = (side: Side) => before !== null && pull(side, before, deg) > 0;
  useEffect(() => {
    // 다시 되돌리면 골랐던 말도 풀린다
    const c = d.counters.find((p) => p.id === cause);
    if (c && !canPick(c.side)) setCause(null);
  }, [deg]);

  const start = async () => {
    const next = await api<Daily>('POST', `/daily/${d.no}/start`, { deg });
    setTouched(false);
    put(next);
    settle();
    void refreshMe();
    // 반대편 말이 하나씩 도착하면서 오뚝이를 민다
    next.counters.forEach((p, i) => setTimeout(() => stage.current?.nudge(p.side, 90), 500 + i * 420));
  };
  const finish = async () => {
    const next = await api<Daily>('POST', `/daily/${d.no}/finish`, { deg, pushId: cause });
    put(next);
    settle();
  };

  return (
    <>
      <main id="main" class="play" data-phase={phase}>
        <div class="play-stage">
          <Header on="stage" />
          <Stage
            class="full"
            deg={deg}
            handle={stage}
            names={names}
            a={d.a}
            b={d.b}
            from={phase === 'lean' ? null : before}
            bins={d.result && d.result.people > 1 ? d.result.after : null}
            hint={phase === 'lean' && !touched}
            {...(phase === 'done' ? {} : { onChange: change })}
            top={
              <>
                <p class="kicker">{d.no === d.today ? '오늘의 고민' : '지난 고민'} {d.no}</p>
                <h1 class="ask" style={fit(d.title)}>
                  {d.title}
                </h1>
                {phase === 'lean' && <p class="sub">마음이 기운 만큼 오뚝이를 기울이면, 반대편 이야기를 들려 드려요.</p>}
              </>
            }
          >
            {phase === 'lean' && (
              <div class="go">
                <p class="go-line" aria-live="polite">
                  {touched ? lean(deg, d.a, d.b) : '오뚝이를 잡고 기울여 보세요'}
                </p>
                <Act run={start} class={`btn big${touched ? '' : ' soft'}`}>
                  {deg === 0 ? '딱 반반이에요' : '이만큼 기울었어요'}
                </Act>
              </div>
            )}
          </Stage>
        </div>
        {phase !== 'lean' && (
          <div class="sheet">
            {phase === 'hear' && before !== null ? (
              <Hear d={d} before={before} deg={deg} cause={cause} setCause={setCause} canPick={canPick} finish={finish} />
            ) : (
              <Result d={d} put={put} stage={stage} />
            )}
          </div>
        )}
      </main>
      {phase === 'lean' && <HowTo />}
      <Footer />
    </>
  );
}

/** 제목은 위로 보내고 오뚝이와 이야기가 함께 보이게 한다 */
const settle = () =>
  setTimeout(() => {
    const el = document.querySelector<HTMLElement>('.play-stage');
    const top = matchMedia('(min-width: 980px)').matches ? 0 : -parseFloat(el?.style.getPropertyValue('--stick') || '0');
    scrollTo({ top, behavior: calm() ? 'instant' : 'smooth' });
  }, 60);

function Hear(p: {
  d: Daily;
  before: number;
  deg: number;
  cause: string | null;
  setCause: (id: string | null) => void;
  canPick: (s: Side) => boolean;
  finish: () => Promise<void>;
}) {
  const { d, before, deg } = p;
  const side = sideOf(before);
  const moved = deg !== before;
  const anyPick = d.counters.some((c) => p.canPick(c.side));
  const firmer = before * deg > 0 && Math.abs(deg) > Math.abs(before);
  return (
    <>
      <h2>{side ? `‘${sideName(other(side), d)}’ 쪽 이야기` : '양쪽 이야기'}</h2>
      <p class="lead">읽다가 마음이 움직이면 오뚝이를 다시 기울여 주세요.</p>
      <ul class="bubs arrive">
        {d.counters.map((c) => (
          <Bubble
            key={c.id}
            p={c}
            label={sideName(c.side, d)}
            {...(p.canPick(c.side) ? { pick: { on: p.cause === c.id, set: () => p.setCause(c.id) } } : {})}
          />
        ))}
      </ul>
      <div class="bar">
        <p aria-live="polite">
          {!moved
            ? `처음 그대로 ${lean(before, d.a, d.b)}`
            : p.cause
              ? '이 말에 흔들렸군요'
              : anyPick
                ? '어떤 말에 흔들렸어요? 위에서 골라 주세요'
                : firmer
                  ? `오히려 ${Math.abs(deg - before)}° 더 굳어졌네요`
                  : `${Math.abs(deg - before)}° 움직였네요`}
        </p>
        <Act run={p.finish} class="btn big">
          {!moved ? '꿈쩍도 안 했어요' : anyPick && !p.cause ? '그냥 마음이 바뀌었어요' : '이만큼 움직였어요'}
        </Act>
      </div>
    </>
  );
}

export function headline(before: number, after: number) {
  const n = Math.abs(after - before);
  if (!n) return '꿈쩍도 안 했어요';
  if (!before) return `${n}° 기울었어요`;
  if (!after) return `${n}° 흔들려 반반이 됐어요`;
  if (before * after < 0) return `${n}° 흔들려 넘어갔어요`;
  return Math.abs(after) < Math.abs(before) ? `${n}° 흔들렸어요` : `${n}° 더 굳어졌어요`;
}

function Result({ d, put, stage }: { d: Daily; put: (d: Daily) => void; stage: { current: StageHandle | null } }) {
  const { before, after } = d.play as { before: number; after: number };
  const r = d.result!;
  const big = headline(before, after);
  const path = d.no === d.today ? '/' : `/d/${d.no}`;
  const text = `${d.title}\n나는 ${big}. 너는?`;
  return (
    <>
      <h2 class="result">{big}</h2>
      <p class="lead">
        {r.people > 1
          ? `지금까지 ${r.people.toLocaleString()}명이 평균 ${r.average}° 움직였어요. 각도기 바깥의 ${Math.max(...r.after) <= 7 ? '점' : '막대'}이 다른 사람들의 마음이에요.`
          : '이 고민을 가장 먼저 기울여 본 사람이에요.'}
      </p>
      <div class="row">
        <button type="button" class="btn" onClick={() => shareLink(text, path)}>
          친구에게 물어보기
        </button>
        <Act
          class="btn soft"
          run={async () => {
            const blob = await drawCard({
              kicker: `오늘의 고민 ${d.no}`,
              title: d.title,
              a: d.a,
              b: d.b,
              big,
              small: `처음 ${lean(before, d.a, d.b)}, 지금 ${lean(after, d.a, d.b)}`,
              deg: after,
              from: before,
            });
            await shareImage(blob, `swayme-${d.no}.png`, text, path);
          }}
        >
          그림으로 저장
        </Act>
      </div>

      {r.top.length > 0 && (
        <section class="part">
          <h3>가장 세게 민 한마디</h3>
          <ul class="bubs">
            {r.top.map((p) => (
              <Bubble key={p.id} p={p} label={sideName(p.side, d)} />
            ))}
          </ul>
        </section>
      )}

      <Say d={d} put={put} side={sideOf(after) ?? 'a'} onSent={(s) => stage.current?.nudge(s, 150)} />

      <section class="part next">
        <h3>이번엔 내 고민으로</h3>
        <p>고민을 세워 두고 링크를 보내면, 친구들이 한마디씩 밀어 줘요.</p>
        <div class="row">
          <a class="btn" href="/new">
            내 고민 올리기
          </a>
          {d.no > 1 && (
            <a class="btn soft" href={`/d/${d.no - 1}`}>
              지난 고민 {d.no - 1}
            </a>
          )}
        </div>
      </section>
    </>
  );
}

function Say({ d, put, side: first, onSent }: { d: Daily; put: (d: Daily) => void; side: Side; onSent: (s: Side) => void }) {
  const [side, setSide] = useState<Side>(first);
  const [text, setText] = useState('');
  const mine = d.result?.myPush;
  if (mine)
    return (
      <section class="part">
        <h3>내가 보탠 한마디</h3>
        <ul class="bubs">
          <Bubble
            p={mine}
            label={sideName(mine.side, d)}
            onRemove={async () => {
              await api('DELETE', `/p/${mine.id}`);
              put(await api<Daily>('GET', `/daily/${d.no}`));
            }}
          />
        </ul>
        <p class="fine">
          {mine.waiting ? '확인이 끝나면 다른 사람에게도 보여요.' : mine.hidden ? '다른 사람에게 보이지 않아요.' : '누군가 이 말에 흔들리면 내 기록에 알려 드려요.'}
        </p>
      </section>
    );
  return (
    <section class="part">
      <h3>다음 사람을 흔들 한마디</h3>
      <form
        class="say"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            const { view } = await api<{ view: Daily }>('POST', `/q/${d.id}/push`, { side, body: text });
            onSent(side);
            put(view);
          } catch (err) {
            fail(err);
          }
        }}
      >
        <SidePick side={side} set={setSide} q={d} />
        <label class="field">
          <span class="sr">한마디</span>
          <textarea
            rows={2}
            maxLength={LIMITS.push}
            value={text}
            placeholder="겪은 일이나 구체적인 장면을 적으면 더 잘 흔들려요"
            onInput={(e) => setText(e.currentTarget.value)}
          />
          <Counter value={text} max={LIMITS.push} />
        </label>
        <button class="btn" disabled={[...text.trim()].length < 4}>
          한마디 보태기
        </button>
      </form>
    </section>
  );
}

export function SidePick({ side, set, q }: { side: Side | null; set: (s: Side) => void; q: { a: string; b: string } }) {
  return (
    <div class="pick" role="radiogroup" aria-label="미는 쪽">
      {(['a', 'b'] as const).map((s) => (
        <label key={s} data-side={s}>
          <input type="radio" name="side" checked={side === s} onChange={() => set(s)} />
          <span>{sideName(s, q)}</span>
        </label>
      ))}
    </div>
  );
}

function HowTo() {
  return (
    <section class="how">
      <h2>내 고민도 이렇게 세워 둘 수 있어요</h2>
      <ol>
        <li>
          <Stage class="tiny" deg={-24} a="퇴사한다" b="버틴다" />
          <h3>고민을 세운다</h3>
          <p>무엇과 무엇 사이인지, 지금 어디로 얼마나 기울었는지 정해요.</p>
        </li>
        <li>
          <Stage class="tiny" deg={6} from={-24} a="퇴사한다" b="버틴다" />
          <h3>친구들이 민다</h3>
          <p>링크를 받은 사람은 가입 없이 한마디로 밀 수 있어요.</p>
        </li>
        <li>
          <Stage class="tiny" deg={0} flood="b" belly="!" a="퇴사한다" b="버틴다" />
          <h3>내가 선다</h3>
          <p>표가 많은 쪽이 아니라, 내 마음이 선 쪽으로 정해요.</p>
        </li>
      </ol>
      <a class="btn big" href="/new">
        내 고민 올리기
      </a>
    </section>
  );
}
