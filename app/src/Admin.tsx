import { ago, api, useLoad, useTitle } from './lib.ts';
import { Act, Gone, Page } from './ui.tsx';

interface Data {
  stats: Record<string, number>;
  rates: Record<string, number>;
  reports: { target: string; n: number; reasons: string; at: number; text: string | null; detail: string; state: string | null; hidden: number | null; question_id: string | null }[];
  waiting: { id: string; body: string; label: string; title: string; created_at: number }[];
  letters: { id: number; body: string; reply_to: string; created_at: number; nick: string | null; handle: string | null }[];
}
const REASON: Record<string, string> = { abuse: '욕설·비난', private: '개인정보', ad: '광고', danger: '위험·불법', etc: '기타' };
const STATS = [
  ['users', '새로 온 사람'],
  ['plays', '오늘의 고민 참여'],
  ['asks', '올라온 고민'],
  ['pushes', '한마디·밀기'],
] as const;

const RATES = [
  ['play_done', 'play_all', '오늘의 고민을 끝까지 한 사람', '낮으면 첫 화면이나 한마디가 재미없다는 뜻이에요.'],
  ['ask_pushed', 'ask_all', '한 번이라도 밀린 고민', '낮으면 링크를 보내기 어렵거나, 받은 사람이 그냥 나간다는 뜻이에요.'],
  ['friend_asked', 'friend_all', '밀어 준 뒤 자기 고민도 올린 사람', '이 숫자가 커야 광고 없이 퍼져요.'],
] as const;

export function AdminPage() {
  useTitle('운영 - SwayMe');
  const { data: d, error, put } = useLoad<Data>('/admin');
  if (error) return <Gone message="없는 주소예요." />;
  if (!d) return <Page title="운영">{null}</Page>;
  const act = (target: string, what: 'keep' | 'hide' | 'delete') => async () => put(await api<Data>('POST', '/admin', { target, act: what }));
  return (
    <Page title="운영" lead={`회원 ${d.stats.members}명`}>
      <table class="stats">
        <thead>
          <tr>
            <th />
            <th>24시간</th>
            <th>7일</th>
          </tr>
        </thead>
        <tbody>
          {STATS.map(([k, name]) => (
            <tr key={k}>
              <th>{name}</th>
              <td>{d.stats[`${k}1`]}</td>
              <td>{d.stats[`${k}7`]}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <section class="part">
        <h2>이번 주에 볼 숫자 세 개</h2>
        <ul class="lines rates">
          {RATES.map(([part, all, name, why]) => (
            <li key={part}>
              <span class="no">{d.rates[all] ? `${Math.round((d.rates[part]! / d.rates[all]!) * 100)}%` : '-'}</span>
              <span>
                <b>{name}</b>
                <small>
                  {d.rates[all]}명(건) 중 {d.rates[part]}. {why}
                </small>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section class="part">
        <h2>신고 {d.reports.length}</h2>
        {d.reports.map((r) => (
          <article key={r.target} class="case">
            <p>
              <b>{r.text ?? '(이미 지워짐)'}</b>
              {r.detail && <span>{r.detail}</span>}
              <small>
                {r.target.startsWith('q') ? '고민' : '한마디'}, 신고 {r.n}건 (
                {r.reasons
                  .split(',')
                  .map((x) => REASON[x] ?? x)
                  .join(', ')}
                ), {ago(r.at)}
                {(r.state === 'hidden' || !!r.hidden) && ', 지금 가려져 있음'}
              </small>
            </p>
            <div class="row">
              <Act class="btn soft" run={act(r.target, 'keep')}>
                문제없음
              </Act>
              <Act class="btn soft" run={act(r.target, 'hide')}>
                가리기
              </Act>
              <Act class="btn danger" run={act(r.target, 'delete')}>
                지우기
              </Act>
            </div>
          </article>
        ))}
      </section>

      <section class="part">
        <h2>확인을 기다리는 한마디 {d.waiting.length}</h2>
        <p class="lead">AI가 확인하지 못한 오늘의 고민 한마디예요. 괜찮으면 보이게 해 주세요.</p>
        {d.waiting.map((p) => (
          <article key={p.id} class="case">
            <p>
              <b>{p.body}</b>
              <small>
                {p.title}, ‘{p.label}’ 쪽, {ago(p.created_at)}
              </small>
            </p>
            <div class="row">
              <Act class="btn" run={act(`p:${p.id}`, 'keep')}>
                보이게 하기
              </Act>
              <Act class="btn danger" run={act(`p:${p.id}`, 'delete')}>
                지우기
              </Act>
            </div>
          </article>
        ))}
      </section>

      <section class="part">
        <h2>문의 {d.letters.length}</h2>
        {d.letters.map((l) => (
          <article key={l.id} class="case">
            <p>
              <span class="pre">{l.body}</span>
              <small>
                {l.nick ?? '알 수 없음'}
                {l.handle && ` (${l.handle})`}, {ago(l.created_at)}
                {l.reply_to && `, 답장: ${l.reply_to}`}
              </small>
            </p>
            <div class="row">
              <Act class="btn soft" run={act(`l:${l.id}`, 'keep')}>
                처리함
              </Act>
            </div>
          </article>
        ))}
      </section>
    </Page>
  );
}
