import { useEffect, useState } from 'preact/hooks';
import { LIMITS, PASSWORD_MIN, type Me, type Mine } from '../../shared/rules.ts';
import { ago, api, fail, go, lean, me, newRecoveryCode, passwordKey, recoveryKey, swayType, tell, useLoad, useTitle } from './lib.ts';
import { headline, Retry } from './Daily.tsx';
import { Poster } from './Plaza.tsx';
import { FEEL_AFTER } from './Question.tsx';
import { RecoveryCode } from './Auth.tsx';
import { Act, Dialog, Page } from './ui.tsx';

const NEED = 3;

export function MinePage() {
  useTitle('내 기록 - SwayMe');
  const { data: m, error, reload } = useLoad<Mine>('/mine');
  const who = me.use();
  useEffect(() => {
    // 소식을 봤으니 숫자를 지운다
    if (m && who?.news) me.set({ ...who, news: 0 });
  }, [m]);
  if (error && !m) return <Retry message={error.message} again={reload} />;
  if (!m && who)
    return (
      <Page title="내 기록">
        <p class="lead">불러오는 중이에요.</p>
      </Page>
    );
  if (!m)
    return (
      <Page title="내 기록" lead="아직 남긴 게 없어요. 오늘의 고민부터 기울여 보세요.">
        <div class="row">
          <a class="btn" href="/">
            오늘의 고민
          </a>
          <a class="btn soft" href="/login">
            로그인
          </a>
        </div>
      </Page>
    );

  const type = m.sway !== null && m.plays >= NEED ? swayType(m.sway) : null;
  return (
    <Page title={`${who?.nick ?? m.me.nick}님의 기록`}>
      {m.me.role === 'guest' && (
        <aside class="note save">
          <p>지금은 이 기기에만 이어져 있어요. 아이디를 만들면 다른 기기에서도 볼 수 있어요.</p>
          <div class="row">
            <a class="btn" href="/join?next=/mine">
              아이디 만들기
            </a>
            <a class="btn soft" href="/login?next=/mine">
              로그인
            </a>
          </div>
        </aside>
      )}

      <dl class="facts">
        <div>
          <dt>내 귀는</dt>
          <dd>
            {type ? (
              <>
                <b>{type.name}</b>
                <span>
                  {type.line} 평균 {m.sway}°
                </span>
              </>
            ) : (
              <>
                <b>
                  {m.plays}/{NEED}
                </b>
                <span>오늘의 고민에 {NEED}번 참여하면 돌부처인지 팔랑귀인지 알려 드려요.</span>
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>내 말이 움직인 마음</dt>
          <dd>
            <b>{m.power}°</b>
            <span>{m.movers ? `${m.movers}명이 내 말에 흔들렸어요.` : '한마디로 누군가를 흔들어 보세요.'}</span>
          </dd>
        </div>
      </dl>

      <section class="part">
        <h2>내가 올린 고민</h2>
        {m.questions.length ? (
          <ul class="posters">
            {m.questions.map((q) => (
              <li key={q.id}>
                <Poster
                  q={q}
                  href={`/q/${q.id}`}
                  foot={
                    q.state === 'decided' && !q.feel && q.pickedAt && Date.now() - q.pickedAt >= FEEL_AFTER
                      ? '지내 보니 어땠는지 알려 주세요'
                      : `${ago(q.at)}${q.pushes ? `, ${q.pushes}번 밀림` : ', 아직 안 밀림'}`
                  }
                />
              </li>
            ))}
          </ul>
        ) : (
          <p class="lead">
            아직 없어요. <a href="/new">첫 고민 올리기</a>
          </p>
        )}
      </section>

      {m.pushes.length > 0 && (
        <section class="part">
          <h2>내가 민 고민</h2>
          <ul class="lines">
            {m.pushes.map((p) => (
              <li key={p.id} data-fresh={p.fresh ? '' : undefined}>
                <a href={p.no ? `/d/${p.no}` : `/q/${p.questionId}`}>
                  <span class="no" data-side={p.side}>
                    {p.moved ? `${p.moved}°` : '·'}
                  </span>
                  <span>
                    <b>{p.title}</b>
                    <small>
                      {p.body ? `“${p.body}”` : `말없이 ‘${p.label}’ 쪽으로`}
                      {p.picked && (p.picked === p.side ? ' 내가 민 쪽으로 정했어요.' : ' 반대쪽으로 정했어요.')}
                    </small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      {m.history.length > 0 && (
        <section class="part">
          <h2>오늘의 고민</h2>
          <ul class="lines">
            {m.history.map((h) => (
              <li key={h.no}>
                <a href={`/d/${h.no}`}>
                  <span class="no">{h.no}</span>
                  <span>
                    <b>{h.title}</b>
                    <small>
                      {headline(h.before, h.after)}, {lean(h.after, h.a, h.b)}
                    </small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Settings me={who ?? m.me} />
    </Page>
  );
}

function Settings({ me: who }: { me: Me }) {
  const [open, setOpen] = useState<'nick' | 'password' | 'recovery' | 'leave' | null>(null);
  const close = () => setOpen(null);
  const member = who.role !== 'guest';
  return (
    <section class="part settings">
      <h2>설정</h2>
      <ul class="lines">
        <li>
          <button type="button" onClick={() => setOpen('nick')}>
            <span>
              <b>별명 바꾸기</b>
              <small>{who.nick}</small>
            </span>
          </button>
        </li>
        {member && (
          <>
            <li>
              <button type="button" onClick={() => setOpen('password')}>
                <span>
                  <b>비밀번호 바꾸기</b>
                  <small>아이디 {who.handle}</small>
                </span>
              </button>
            </li>
            <li>
              <button type="button" onClick={() => setOpen('recovery')}>
                <span>
                  <b>복구 코드 새로 받기</b>
                  <small>비밀번호를 잊었을 때 필요해요</small>
                </span>
              </button>
            </li>
            <li>
              <button
                type="button"
                onClick={() =>
                  api('POST', '/logout').then(() => {
                    me.set(null);
                    tell('로그아웃했어요.');
                    go('/');
                  }, fail)
                }
              >
                <span>
                  <b>로그아웃</b>
                </span>
              </button>
            </li>
          </>
        )}
        {who.role === 'admin' && (
          <li>
            <a href="/admin">
              <span>
                <b>운영 화면</b>
                <small>신고, 문의, 확인 대기</small>
              </span>
            </a>
          </li>
        )}
        <li>
          <button type="button" onClick={() => setOpen('leave')}>
            <span>
              <b>{member ? '탈퇴하기' : '내 기록 모두 지우기'}</b>
            </span>
          </button>
        </li>
      </ul>
      <Dialog open={open === 'nick'} onClose={close} title="별명 바꾸기">
        <Nick who={who} close={close} />
      </Dialog>
      <Dialog open={open === 'password'} onClose={close} title="비밀번호 바꾸기">
        <Password who={who} close={close} />
      </Dialog>
      <Dialog open={open === 'recovery'} onClose={close} title="복구 코드 새로 받기">
        <Recovery who={who} close={close} />
      </Dialog>
      <Dialog open={open === 'leave'} onClose={close} title={member ? '탈퇴할까요?' : '모두 지울까요?'}>
        <Leave who={who} />
      </Dialog>
    </section>
  );
}

function Nick({ who, close }: { who: Me; close: () => void }) {
  const [v, set] = useState(who.nick);
  return (
    <form
      class="form"
      onSubmit={(e) => {
        e.preventDefault();
        api<Me>('PATCH', '/me', { nick: v }).then((m) => {
          me.set(m);
          tell('별명을 바꿨어요.');
          close();
        }, fail);
      }}
    >
      <label class="field">
        <span class="label">별명</span>
        <input value={v} maxLength={LIMITS.nick} minLength={2} required autocomplete="nickname" onInput={(e) => set(e.currentTarget.value)} />
      </label>
      <button class="btn">바꾸기</button>
    </form>
  );
}

function Password({ who, close }: { who: Me; close: () => void }) {
  const [now, setNow] = useState('');
  const [next, setNext] = useState('');
  return (
    <div class="form">
      <label class="field">
        <span class="label">지금 비밀번호</span>
        <input type="password" autocomplete="current-password" value={now} onInput={(e) => setNow(e.currentTarget.value)} />
      </label>
      <label class="field">
        <span class="label">
          새 비밀번호 <i>{PASSWORD_MIN}자 이상</i>
        </span>
        <input type="password" autocomplete="new-password" value={next} onInput={(e) => setNext(e.currentTarget.value)} />
      </label>
      <Act
        disabled={!now || [...next].length < PASSWORD_MIN}
        run={async () => {
          const [key, nextKey] = await Promise.all([passwordKey(who.handle!, now), passwordKey(who.handle!, next)]);
          await api('POST', '/password', { key, nextKey });
          tell('비밀번호를 바꿨어요. 다른 기기에서는 로그아웃됐어요.');
          close();
        }}
      >
        바꾸기
      </Act>
    </div>
  );
}

function Recovery({ who, close }: { who: Me; close: () => void }) {
  const [now, setNow] = useState('');
  const [code, setCode] = useState<string | null>(null);
  if (code) return <RecoveryCode handle={who.handle!} code={code} done={close} />;
  return (
    <div class="form">
      <p>새 코드를 받으면 예전 코드는 쓸 수 없어요.</p>
      <label class="field">
        <span class="label">지금 비밀번호</span>
        <input type="password" autocomplete="current-password" value={now} onInput={(e) => setNow(e.currentTarget.value)} />
      </label>
      <Act
        disabled={!now}
        run={async () => {
          const next = newRecoveryCode();
          const [key, nextRecovery] = await Promise.all([passwordKey(who.handle!, now), recoveryKey(who.handle!, next)]);
          await api('POST', '/recovery', { key, nextRecovery });
          setCode(next);
        }}
      >
        새 코드 받기
      </Act>
    </div>
  );
}

function Leave({ who }: { who: Me }) {
  const [now, setNow] = useState('');
  const member = who.role !== 'guest';
  return (
    <div class="form">
      <p>내가 올린 고민과 거기 달린 한마디, 내가 남긴 한마디와 참여 기록이 모두 지워지고 되돌릴 수 없어요.</p>
      {member && (
        <label class="field">
          <span class="label">지금 비밀번호</span>
          <input type="password" autocomplete="current-password" value={now} onInput={(e) => setNow(e.currentTarget.value)} />
        </label>
      )}
      <Act
        class="btn danger"
        disabled={member && !now}
        run={async () => {
          await api('DELETE', '/me', member ? { key: await passwordKey(who.handle!, now) } : {});
          me.set(null);
          tell('모두 지웠어요. 그동안 고마웠어요.');
          go('/', true);
        }}
      >
        {member ? '탈퇴하고 모두 지우기' : '모두 지우기'}
      </Act>
    </div>
  );
}
