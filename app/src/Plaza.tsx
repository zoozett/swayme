import { useState } from 'preact/hooks';
import type { PastDaily, PlazaItem } from '../../shared/rules.ts';
import { ago, api, fail, lean, useLoad, useTitle } from './lib.ts';
import { MiniToy } from './Stage.tsx';
import { edgeAt } from './toy.ts';
import { Retry } from './Daily.tsx';
import { Page, sideName } from './ui.tsx';

export function Poster({ q, foot, href }: { q: Pick<PlazaItem, 'title' | 'a' | 'b' | 'deg' | 'picked'>; foot: string; href: string }) {
  const edge = q.picked === 'a' ? 104 : q.picked === 'b' ? -4 : edgeAt(q.deg);
  return (
    <a class="poster" href={href} style={{ '--edge': `${edge}%`, '--slant': `${q.picked ? 0 : q.deg * 0.25}deg` }}>
      <strong>{q.title}</strong>
      <span class="poster-foot">
        <span>
          <b>{q.picked ? `‘${sideName(q.picked, q)}’ 쪽으로 정함` : lean(q.deg, q.a, q.b)}</b>
          <span>{foot}</span>
        </span>
        <MiniToy deg={q.deg} picked={q.picked} size={84} />
      </span>
    </a>
  );
}

interface PlazaData {
  items: PlazaItem[];
  more: boolean;
  past: PastDaily[];
}

export function PlazaPage() {
  useTitle('광장 - SwayMe');
  const { data, error, put, reload } = useLoad<PlazaData>('/plaza');
  const [busy, setBusy] = useState(false);
  if (error && !data) return <Retry message={error.message} again={reload} />;
  return (
    <Page title="광장" lead="누구나 보고 밀 수 있는 고민들이에요. 지나가다 한마디 보태 주세요.">
      {data && (
        <>
          {data.items.length ? (
            <ul class="posters">
              {data.items.map((q) => (
                <li key={q.id}>
                  <Poster q={q} href={`/q/${q.id}`} foot={`${q.owner}, ${ago(q.at)}${q.pushes ? `, ${q.pushes}번 밀림` : ''}`} />
                </li>
              ))}
            </ul>
          ) : (
            <div class="empty">
              <MiniToy deg={-14} size={120} />
              <p>
                <b>아직 광장에 나온 고민이 없어요.</b>
                <br />첫 번째 고민을 세워 보세요.
              </p>
              <a class="btn" href="/new">
                고민 올리기
              </a>
            </div>
          )}
          {data.more && (
            <button
              type="button"
              class="btn soft center"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  const next = await api<PlazaData>('GET', `/plaza?before=${data.items.at(-1)!.at}`);
                  put({ items: [...data.items, ...next.items], more: next.more, past: data.past });
                } catch (e) {
                  fail(e);
                }
                setBusy(false);
              }}
            >
              더 보기
            </button>
          )}
          {data.past.length > 0 && (
            <section class="part">
              <h2>지난 고민도 흔들려 보기</h2>
              <ul class="lines">
                {data.past.map((d) => (
                  <li key={d.no}>
                    <a href={`/d/${d.no}`}>
                      <span class="no">{d.no}</span>
                      <span>
                        <b>{d.title}</b>
                        <small>{d.after === null ? `${d.a}, 아니면 ${d.b}` : `나는 ${lean(d.after, d.a, d.b)}`}</small>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Page>
  );
}
