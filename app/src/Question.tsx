import { useEffect, useRef, useState } from 'preact/hooks';
import { LIMITS, other, pull, sideOf, type Feel, type Push, type Question, type Side } from '../../shared/rules.ts';
import { drawCard } from './card.ts';
import { ago, api, fail, fit, go, lean, left, me, refreshMe, shareImage, shareLink, tell, useLoad, useTitle } from './lib.ts';
import { Stage, type StageHandle } from './Stage.tsx';
import { Retry, SidePick, Waiting } from './Daily.tsx';
import { Act, Bubble, Counter, Dialog, Footer, Gone, Header, Report, sideName } from './ui.tsx';

export function QuestionPage({ id }: { id: string }) {
  const { data, error, put, reload } = useLoad<Question>(`/q/${id}`);
  if (error && !data)
    return error.status === 404 ? <Gone message={error.message} title="이 고민은 볼 수 없어요" /> : <Retry message={error.message} again={reload} />;
  if (!data) return <Waiting />;
  return <Board key={data.id} q={data} put={put} />;
}

function Board({ q, put }: { q: Question; put: (q: Question) => void }) {
  useTitle(`${q.title} - SwayMe`);
  const stage = useRef<StageHandle | null>(null);
  const [deg, setDeg] = useState(q.deg);
  const [cause, setCause] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const open = q.state === 'open';
  const decided = q.state === 'decided';
  const closed = open && q.closesAt !== null && q.closesAt < Date.now();
  const canMove = q.mine && open;
  const moved = canMove && deg !== q.deg;
  const canPick = (s: Side) => moved && pull(s, q.deg, deg) > 0;

  useEffect(() => setDeg(q.deg), [q.deg]);
  useEffect(() => {
    const c = q.pushes.find((p) => p.id === cause);
    if (!c || !canPick(c.side)) setCause(null);
  }, [deg]);
  // 새 한마디가 도착했는지 확인한다. 오래 열어 둘수록 뜸하게 묻고, 다시 돌아오면 바로 묻는다
  useEffect(() => {
    if (!open || moved) return;
    let t = 0;
    let gap = 20_000;
    const ask = () => {
      clearTimeout(t);
      if (document.visibilityState !== 'visible') return;
      api<Question>('GET', `/q/${q.id}`).then(put, () => {});
      gap = Math.min(gap * 1.5, 300_000);
      t = setTimeout(ask, gap);
    };
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      gap = 20_000;
      ask();
    };
    t = setTimeout(ask, gap);
    document.addEventListener('visibilitychange', back);
    return () => {
      clearTimeout(t);
      document.removeEventListener('visibilitychange', back);
    };
  }, [open, moved]);
  const count = useRef(q.pushes.length);
  useEffect(() => {
    const fresh = q.pushes.length - count.current;
    count.current = q.pushes.length;
    if (fresh > 0) q.pushes.slice(0, fresh).forEach((p, i) => setTimeout(() => stage.current?.nudge(p.side, 110), i * 380));
  }, [q.pushes.length]);

  const names = { a: q.a, b: q.b };
  const visible = q.pushes.filter((p) => !p.hidden || q.mine);
  const status = `${q.mine ? '지금 내 마음은' : `${q.owner}님은 지금`} ${lean(deg, q.a, q.b)}`;
  const timeLeft = open && q.closesAt ? left(q.closesAt) : null;

  const askText = `${q.title}\n나 좀 설득해 줘. 한마디면 돼.`;
  const share = () => shareLink(q.mine ? (decided ? `${q.title}\n‘${sideName(q.picked!, q)}’ 쪽으로 정했어.` : askText) : q.title, `/q/${q.id}`);

  return (
    <>
      <main id="main" class="play" data-phase={decided ? 'decided' : 'board'}>
        <div class="play-stage">
          <Header on="stage" />
          <Stage
            class="full"
            deg={deg}
            handle={stage}
            names={names}
            a={q.a}
            b={q.b}
            from={decided ? null : moved ? q.deg : q.moves.length ? q.degStart : null}
            flood={decided ? q.picked : null}
            {...(decided ? { belly: '!' } : {})}
            {...(canMove ? { onChange: setDeg } : {})}
            top={
              <>
                <p class="kicker">
                  {q.mine ? '내 고민' : `${q.owner}님의 고민`}
                  <span>{ago(q.at)}</span>
                  {timeLeft && <span>{timeLeft}</span>}
                </p>
                <h1 class="ask" style={fit(q.title)}>
                  {q.title}
                </h1>
              </>
            }
          >
            {!decided && (
              <p class="go-line" aria-live="polite">
                {status}
              </p>
            )}
          </Stage>
        </div>

        <div class="sheet">
          {q.state === 'hidden' && <p class="note">신고가 모여서 다른 사람에게는 보이지 않아요. 운영자가 확인할 때까지 기다려 주세요.</p>}
          {q.detail && <p class="detail">{q.detail}</p>}

          {decided && <Decided q={q} put={put} share={share} />}
          {!q.mine && open && !closed && <PushForm q={q} put={put} stage={stage} />}
          {closed && (
            <p class="note">{q.mine ? '밀 수 있는 시간이 끝났어요. 이제 마음을 정할 차례예요.' : `밀 수 있는 시간이 끝났어요. ${q.owner}님이 정하기를 기다리고 있어요.`}</p>
          )}
          {canMove && <OwnerTools q={q} put={put} share={share} empty={!visible.length} />}

          {visible.length > 0 && (
            <section class="part">
              <h2>
                {canMove && moved ? '어떤 말에 흔들렸어요?' : '밀어 준 한마디'} <small>{visible.length}</small>
              </h2>
              {canMove && !moved && <p class="lead">흔들리는 말이 있으면 오뚝이를 움직인 다음, 그 말을 골라 주세요.</p>}
              <ul class="bubs">
                {visible.map((p) => (
                  <Bubble
                    key={p.id}
                    p={p}
                    label={sideName(p.side, q)}
                    owner={q.mine}
                    {...(canPick(p.side) && !p.hidden ? { pick: { on: cause === p.id, set: () => setCause(p.id) } } : {})}
                    {...(q.mine ? { onHide: async () => put(await api<Question>('POST', `/p/${p.id}/hide`, { hide: !p.hidden })) } : {})}
                    onRemove={async () => {
                      await api('DELETE', `/p/${p.id}`);
                      put(await api<Question>('GET', `/q/${q.id}`));
                    }}
                  />
                ))}
              </ul>
            </section>
          )}
          <Silent q={q} />

          {(q.moves.length > 0 || decided) && <Trace q={q} />}

          {canMove && !moved && (
            <section class="part next">
              <h2>마음이 섰나요?</h2>
              <p class="lead">다 들었다면 이제 정할 차례예요. 나중에 다시 고민으로 되돌릴 수도 있어요.</p>
              <div class="row">
                <button type="button" class="btn" onClick={() => setDeciding(true)}>
                  이제 정할래요
                </button>
              </div>
            </section>
          )}
          {moved && (
            <div class="bar">
              <p aria-live="polite">
                {Math.abs(deg - q.deg)}° 움직였어요. {cause ? '고른 말에 표시돼요.' : visible.some((p) => canPick(p.side)) ? '흔든 말을 고르거나 그냥 저장하세요.' : ''}
              </p>
              <div class="row">
                <button type="button" class="btn soft" onClick={() => setDeg(q.deg)}>
                  되돌리기
                </button>
                <Act
                  class="btn grow"
                  run={async () => {
                    put(await api<Question>('POST', `/q/${q.id}/move`, { deg, pushId: cause }));
                    setCause(null);
                    tell('마음이 움직인 걸 기록했어요.');
                  }}
                >
                  {cause ? '이 말에 흔들렸어요' : '움직인 마음 저장'}
                </Act>
              </div>
            </div>
          )}

          {!q.mine && (
            <section class="part next">
              <h3>나도 고민이 있다면</h3>
              <p>오뚝이를 세워 두면 이번엔 내가 설득당할 차례예요.</p>
              <div class="row">
                <a class="btn" href="/new">
                  내 고민 올리기
                </a>
                <a class="btn soft" href="/">
                  오늘의 고민
                </a>
              </div>
            </section>
          )}
          <p class="tail">
            <button type="button" class="link" onClick={share}>
              링크 보내기
            </button>
            <button type="button" class="link" onClick={() => setMore(true)}>
              {q.mine ? '이 고민 관리' : '신고'}
            </button>
          </p>
        </div>
      </main>

      <Dialog open={deciding} onClose={() => setDeciding(false)} title="어느 쪽으로 섰어요?">
        <p>누가 더 많이 밀었는지가 아니라, 지금 내 마음이 선 쪽을 골라 주세요.</p>
        <div class="choose">
          {(['a', 'b'] as const).map((s) => (
            <Act
              key={s}
              class={`choice ${s}`}
              run={async () => {
                const next = await api<Question>('POST', `/q/${q.id}/decide`, { side: s });
                setDeciding(false);
                put(next);
                scrollTo({ top: 0, behavior: 'smooth' });
              }}
            >
              {sideName(s, q)}
            </Act>
          ))}
        </div>
      </Dialog>

      <Dialog open={more} onClose={() => setMore(false)} title={q.mine ? '이 고민 관리' : '이 고민 신고하기'}>
        {q.mine ? <Manage q={q} put={put} close={() => setMore(false)} /> : <Report kind="q" id={q.id} onDone={() => setMore(false)} />}
      </Dialog>
      <Footer />
    </>
  );
}

function PushForm({ q, put, stage }: { q: Question; put: (q: Question) => void; stage: { current: StageHandle | null } }) {
  const [side, setSide] = useState<Side | null>(null);
  const [text, setText] = useState('');
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const said = q.pushes.filter((p) => p.mine).length;
  if (q.pushed > 0 && !again)
    return (
      <section class="part first">
        <h2>밀었어요!</h2>
        <p class="lead">{q.owner}님이 그 말에 흔들리면 내 기록에 알려 드려요.</p>
        <div class="row">
          {said < LIMITS.pushesPerPerson && (
            <button type="button" class="btn soft" onClick={() => setAgain(true)}>
              한마디 더 하기
            </button>
          )}
        </div>
      </section>
    );
  return (
    <section class="part first">
      <h2>어느 쪽으로 밀어 줄까요?</h2>
      <form
        class="say"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!side || busy) return;
          setBusy(true);
          try {
            const { view } = await api<{ view: Question }>('POST', `/q/${q.id}/push`, { side, body: text });
            stage.current?.nudge(side, text.trim() ? 190 : 110);
            put(view);
            setText('');
            setAgain(false);
            void refreshMe();
          } catch (err) {
            fail(err);
          }
          setBusy(false);
        }}
      >
        <SidePick
          side={side}
          q={q}
          set={(s) => {
            setSide(s);
            stage.current?.nudge(s, 70);
          }}
        />
        {side && (
          <>
            <label class="field">
              <span class="label">
                왜 ‘{sideName(side, q)}’ 쪽이에요? <i>안 써도 밀려요</i>
              </span>
              <textarea
                rows={2}
                maxLength={LIMITS.push}
                value={text}
                placeholder="겪은 일이나 구체적인 장면을 적으면 더 잘 흔들려요"
                onInput={(e) => setText(e.currentTarget.value)}
              />
              <Counter value={text} max={LIMITS.push} />
            </label>
            <button class="btn big" disabled={busy || (q.pushed > 0 && !text.trim())} aria-busy={busy}>
              {text.trim() ? '이 말로 밀기' : '말없이 밀기'}
            </button>
          </>
        )}
      </form>
    </section>
  );
}

function OwnerTools({ q, put, share, empty }: { q: Question; put: (q: Question) => void; share: () => void; empty: boolean }) {
  const lean = sideOf(q.deg);
  return (
    <section class="part first">
      <h2>{empty ? '아직 아무도 안 밀었어요' : '더 흔들려 볼까요?'}</h2>
      <p class="lead">
        {empty ? '링크를 받은 사람은 가입하지 않고도 한마디로 밀 수 있어요.' : '더 많은 사람에게 물어보거나, 반대편 이야기를 들어 보세요.'}
      </p>
      <div class="row">
        <button type="button" class="btn" onClick={share}>
          설득해 달라고 보내기
        </button>
        {q.counselsLeft > 0 && (
          <Act class="btn soft" wait="할 말을 고르는 중" run={async () => put(await api<Question>('POST', `/q/${q.id}/counsel`))}>
            AI 변호인 부르기
          </Act>
        )}
      </div>
      {q.counselsLeft > 0 && (
        <p class="fine">
          AI 변호인은 {lean ? `지금 기운 쪽의 반대인 ‘${sideName(other(lean), q)}’ 편에서` : '한쪽 편에서'} 한두 마디를 해요. 점수를 매기거나 대신 정하지 않아요.
        </p>
      )}
    </section>
  );
}

function Silent({ q }: { q: Question }) {
  const { a, b } = q.silent;
  if (!a && !b) return null;
  const parts = [a && `‘${q.a}’ ${a}명`, b && `‘${q.b}’ ${b}명`].filter(Boolean);
  return <p class="silent">말없이 밀고 간 사람은 {parts.join(', ')}이에요.</p>;
}

export const FEEL_AFTER = 3 * 86_400_000;
const FEEL: [Feel, string][] = [
  ['good', '잘했어요'],
  ['soso', '그저 그래요'],
  ['bad', '아쉬워요'],
];

function Decided({ q, put, share }: { q: Question; put: (q: Question) => void; share: () => void }) {
  const picked = sideName(q.picked!, q);
  const best = [...q.pushes].filter((p) => p.moved > 0).sort((x, y) => y.moved - x.moved)[0];
  const total = q.moves.reduce((n, m) => n + Math.abs(m.to - m.from), 0);
  return (
    <section class="part first">
      <h2 class="result">‘{picked}’ 쪽으로 섰어요</h2>
      <p class="lead">
        처음엔 {lean(q.degStart, q.a, q.b)}.{' '}
        {total ? `그 뒤로 ${total}° 흔들리고 나서 정했어요.` : '한 번도 흔들리지 않고 그대로 정했어요.'}
      </p>
      {best && (
        <>
          <h3>가장 세게 민 한마디</h3>
          <ul class="bubs">
            <Bubble p={best} label={sideName(best.side, q)} />
          </ul>
        </>
      )}
      {q.mine && !q.feel && Date.now() - q.pickedAt! < FEEL_AFTER && (
        <p class="fine">사흘쯤 지나면 그 선택이 어땠는지 여쭤볼게요.</p>
      )}
      {q.mine && (q.feel || Date.now() - q.pickedAt! >= FEEL_AFTER) && (
        <div class="feel">
          <h3>{q.feel ? '그 선택, 지금은' : '지내 보니 그 선택, 어땠어요?'}</h3>
          <div class="seg">
            <div>
              {FEEL.map(([v, name]) => (
                <label key={v}>
                  <input
                    type="radio"
                    name="feel"
                    checked={q.feel === v}
                    onChange={() => api<Question>('POST', `/q/${q.id}/feel`, { feel: v }).then(put, fail)}
                  />
                  <span>{name}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
      )}
      <div class="row">
        <button type="button" class="btn" onClick={share}>
          결과 알려 주기
        </button>
        <Act
          class="btn soft"
          run={async () => {
            const blob = await drawCard({
              kicker: '내 고민',
              title: q.title,
              a: q.a,
              b: q.b,
              big: `‘${picked}’ 쪽으로 섰다`,
              small: total ? `${total}° 흔들리고 나서 정했어요` : '한 번도 흔들리지 않았어요',
              deg: 0,
              picked: q.picked,
              moves: q.moves,
              degStart: q.degStart,
            });
            await shareImage(blob, 'swayme.png', q.title, `/q/${q.id}`);
          }}
        >
          그림으로 저장
        </Act>
      </div>
    </section>
  );
}

/** 마음이 지나온 길. 위에서 아래로 시간이 흐르고, 왼쪽과 오른쪽이 양쪽 선택지다 */
function Trace({ q }: { q: Question }) {
  const by = new Map<string, Push>(q.pushes.map((p) => [p.id, p]));
  const steps = [
    { deg: q.degStart, at: q.at, text: '처음 마음', push: null as Push | null },
    ...q.moves.map((m) => ({ deg: m.to, at: m.at, text: '', push: (m.pushId && by.get(m.pushId)) || null })),
  ];
  const H = 88;
  const x = (deg: number) => 50 + (deg / 45) * 44;
  const y = (i: number) => H * i + H / 2;
  const line = steps
    .map((s, i) => {
      if (!i) return `M${x(s.deg)} ${y(0)}`;
      const p = steps[i - 1]!;
      return `C${x(p.deg)} ${y(i) - H / 2} ${x(s.deg)} ${y(i) - H / 2} ${x(s.deg)} ${y(i)}`;
    })
    .join('');
  return (
    <section class="part">
      <h2>마음이 지나온 길</h2>
      <div class="trace" style={{ height: `${H * steps.length}px` }}>
        <div class="trace-ends" aria-hidden="true">
          <span>{q.a}</span>
          <span>{q.b}</span>
        </div>
        <svg viewBox={`0 0 100 ${H * steps.length}`} preserveAspectRatio="none" aria-hidden="true">
          <path class="way" d={line} />
        </svg>
        <ol>
          {steps.map((s, i) => {
            const right = s.deg <= 0;
            return (
              <li key={i} style={{ top: `${y(i)}px` }}>
                <i style={{ left: `${x(s.deg)}%` }} data-side={sideOf(s.deg) ?? undefined} />
                <p style={right ? { left: `calc(${x(s.deg)}% + 18px)` } : { right: `calc(${100 - x(s.deg)}% + 18px)`, textAlign: 'right' }}>
                  <b>{s.deg === 0 ? '반반' : `${Math.abs(s.deg)}°`}</b>
                  <span>{s.push ? s.push.body : s.text || '그냥 마음이 바뀜'}</span>
                </p>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

function Manage({ q, put, close }: { q: Question; put: (q: Question) => void; close: () => void }) {
  const who = me.use();
  const [sure, setSure] = useState(false);
  const guest = !who || who.role === 'guest';
  if (sure)
    return (
      <div class="menu">
        <p>고민과 거기 달린 한마디가 모두 지워지고 되돌릴 수 없어요.</p>
        <Act
          class="btn danger"
          run={async () => {
            await api('DELETE', `/q/${q.id}`);
            tell('고민을 지웠어요.');
            go('/mine', true);
          }}
        >
          완전히 지우기
        </Act>
        <button type="button" class="btn soft" onClick={() => setSure(false)}>
          그대로 두기
        </button>
      </div>
    );
  return (
    <div class="menu">
      {q.state !== 'hidden' &&
        (guest && q.openTo === 'link' ? (
          <a class="menu-item" href={`/join?next=/q/${q.id}`}>
            광장에도 올리기 (가입 필요)
          </a>
        ) : (
          <Act
            class="menu-item"
            run={async () => {
              put(await api<Question>('PATCH', `/q/${q.id}`, { openTo: q.openTo === 'link' ? 'plaza' : 'link' }));
              tell(q.openTo === 'link' ? '광장에 올렸어요.' : '광장에서 내렸어요. 링크로는 계속 볼 수 있어요.');
              close();
            }}
          >
            {q.openTo === 'link' ? '광장에도 올리기' : '광장에서 내리기'}
          </Act>
        ))}
      {q.state === 'decided' && (
        <Act
          class="menu-item"
          run={async () => {
            put(await api<Question>('POST', `/q/${q.id}/reopen`));
            close();
          }}
        >
          다시 고민하기
        </Act>
      )}
      <button type="button" class="menu-item" onClick={() => setSure(true)}>
        고민 지우기
      </button>
    </div>
  );
}
