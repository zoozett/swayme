// 오늘의 고민: 하루에 하나, 모두가 같은 고민에 기울여 본다

import { BINS, binOf, clampDeg, pull, sideOf, type Daily, type DailyResult, type Push, type Side } from '../shared/rules.ts';
import { DAY, Oops, body, limit, whoWrites, type Ctx } from './core.ts';

interface Topic {
  t: string;
  a: string;
  b: string;
  pa: string[];
  pb: string[];
}

const FIRST_DAY = Date.UTC(2026, 11, 18) / DAY; // 1번 고민의 날짜 (한국 시간)
export const todayNo = (now: number) => Math.floor((now + 9 * 3_600_000) / DAY) - FIRST_DAY + 1;

let bank: Topic[] | null = null; // 배포마다 고정된 내용이라 요청끼리 나눠 써도 된다
async function topicOf(c: Ctx, no: number) {
  if (!bank) {
    const res = await c.env.ASSETS.fetch(new URL('/data/daily.json', c.url));
    if (!res.ok) throw new Error(`daily.json ${res.status}`);
    bank = await res.json<Topic[]>();
  }
  return bank[(no - 1) % bank.length]!;
}

interface Row {
  id: string;
  title: string;
  a: string;
  b: string;
}
interface PlayRow {
  before: number;
  after: number | null;
  push_id: string | null;
  seen: string;
  done_at: number | null;
}
export interface PushRow {
  id: string;
  side: Side;
  body: string;
  source: Push['source'];
  moved: number;
  movers: number;
  hidden: number;
  created_at: number;
  author_id: string | null;
  nick: string | null;
}

export const PUSH_COLS =
  'p.id, p.side, p.body, p.source, p.moved, p.movers, p.hidden, p.created_at, p.author_id, u.nick FROM pushes p LEFT JOIN users u ON u.id = p.author_id';

export const toPush = (r: PushRow, viewerId?: string): Push => ({
  id: r.id,
  side: r.side,
  body: r.body,
  source: r.source,
  nick: r.source === 'ai' ? 'AI 변호인' : r.source === 'editor' ? 'SwayMe' : (r.nick ?? '누군가'),
  moved: r.moved,
  movers: r.movers,
  mine: !!viewerId && r.author_id === viewerId,
  waiting: r.hidden === 4,
  hidden: r.hidden > 0 && r.hidden < 4,
  at: r.created_at,
});

function checkNo(c: Ctx, raw: string | number | null) {
  const last = todayNo(c.now);
  const no = raw === null ? last : Number(raw);
  if (!Number.isInteger(no) || no < 1 || no > last) throw new Oops(404, 'gone', '아직 없는 고민이에요.');
  return no;
}

/** 그날 고민을 처음 여는 사람이 있을 때 데이터베이스에 올린다 */
async function open(c: Ctx, no: number): Promise<Row> {
  const id = `d${no}`;
  const db = c.env.DB;
  const had = await db.prepare('SELECT id, title, a, b FROM questions WHERE id = ?').bind(id).first<Row>();
  if (had) return had;
  const t = await topicOf(c, no);
  const line = db.prepare(
    "INSERT OR IGNORE INTO pushes (id, question_id, source, side, body, created_at) VALUES (?, ?, 'editor', ?, ?, ?)",
  );
  await db.batch([
    db
      .prepare(
        "INSERT OR IGNORE INTO questions (id, kind, no, title, a, b, open_to, created_at) VALUES (?, 'daily', ?, ?, ?, ?, 'plaza', ?)",
      )
      .bind(id, no, t.t, t.a, t.b, c.now),
    ...t.pa.map((s, i) => line.bind(`${id}a${i}`, id, 'a', s, c.now)),
    ...t.pb.map((s, i) => line.bind(`${id}b${i}`, id, 'b', s, c.now)),
  ]);
  return { id, title: t.t, a: t.a, b: t.b };
}

const playOf = (c: Ctx, id: string) =>
  c.viewer
    ? c.env.DB.prepare('SELECT before, after, push_id, seen, done_at FROM plays WHERE question_id = ? AND user_id = ?')
        .bind(id, c.viewer.id)
        .first<PlayRow>()
    : Promise.resolve(null);

async function byIds(c: Ctx, ids: string[]) {
  if (!ids.length) return [];
  const { results } = await c.env.DB.prepare(`SELECT ${PUSH_COLS} WHERE p.id IN (${ids.map(() => '?').join(',')})`)
    .bind(...ids)
    .all<PushRow>();
  return ids.flatMap((id) => results.find((r) => r.id === id && (r.hidden === 0 || r.hidden === 4)) ?? []).map((r) => toPush(r, c.viewer?.id));
}

const resultQueries = (c: Ctx, id: string) => [
  c.env.DB.prepare('SELECT slot, n FROM tally WHERE question_id = ?').bind(id),
  c.env.DB.prepare(`SELECT ${PUSH_COLS} WHERE p.question_id = ? AND p.hidden = 0 AND p.moved > 0 ORDER BY p.moved DESC LIMIT 3`).bind(id),
  c.env.DB.prepare(`SELECT ${PUSH_COLS} WHERE p.question_id = ? AND p.author_id = ? ORDER BY p.created_at DESC LIMIT 1`).bind(id, c.viewer?.id ?? ''),
];

function readResult(c: Ctx, [tally, top, mine]: D1Result[]): DailyResult {
  const slot = new Map((tally!.results as { slot: number; n: number }[]).map((r) => [r.slot, r.n]));
  const bins = (from: number) => Array.from({ length: BINS }, (_, i) => slot.get(from + i) ?? 0);
  const people = slot.get(21) ?? 0;
  const last = (mine!.results as PushRow[])[0];
  return {
    before: bins(0),
    after: bins(10),
    people,
    movedPeople: slot.get(22) ?? 0,
    average: people ? Math.round(((slot.get(20) ?? 0) / people) * 10) / 10 : 0,
    top: (top!.results as PushRow[]).map((r) => toPush(r, c.viewer?.id)),
    myPush: last ? toPush(last, c.viewer?.id) : null,
  };
}

const daily = (c: Ctx, no: number, q: Row, rest: Pick<Daily, 'play' | 'counters' | 'result'>): Daily => ({
  id: q.id,
  no,
  today: todayNo(c.now),
  title: q.title,
  a: q.a,
  b: q.b,
  ...rest,
});

export async function getDaily(c: Ctx, raw: string | number | null): Promise<Daily> {
  const no = checkNo(c, raw);
  const [q, play] = await Promise.all([open(c, no), playOf(c, `d${no}`)]);
  const [counters, result] = await Promise.all([
    play ? byIds(c, play.seen.split(',').filter(Boolean)) : [],
    play?.done_at ? c.env.DB.batch(resultQueries(c, q.id)).then((r) => readResult(c, r)) : null,
  ]);
  return daily(c, no, q, { play: play && { before: play.before, after: play.after, pushId: play.push_id }, counters, result });
}

/** 기운 쪽의 반대편 한마디를 고른다. 잘 먹힌 말을 앞세우되, 새 말에도 기회가 간다 */
async function choose(c: Ctx, id: string, deg: number) {
  const side = sideOf(deg);
  const get = async (s: Side, n: number) => {
    const { results } = await c.env.DB.prepare(
      `SELECT ${PUSH_COLS} WHERE p.question_id = ? AND p.side = ? AND p.hidden = 0 AND p.body <> '' AND (p.author_id IS NULL OR p.author_id <> ?)
       ORDER BY (p.moved + 30.0) / (p.shown + 5) DESC, p.created_at DESC LIMIT ?`,
    )
      .bind(id, s, c.viewer?.id ?? '', n)
      .all<PushRow>();
    return results;
  };
  if (side) return get(side === 'a' ? 'b' : 'a', 3);
  const [a, b] = await Promise.all([get('a', 2), get('b', 2)]);
  return [a[0], b[0], a[1], b[1]].filter((x): x is PushRow => !!x);
}

function readDeg(v: unknown) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Oops(400, 'bad', '기울기를 읽지 못했어요.');
  return clampDeg(v);
}

export async function startDaily(c: Ctx, raw: string) {
  const no = checkNo(c, raw);
  const before = readDeg((await body(c)).deg);
  const [q, had, who] = await Promise.all([open(c, no), playOf(c, `d${no}`), whoWrites(c), limit(c, 'play', 600, DAY)]);
  if (had) return getDaily(c, no);
  const picks = await choose(c, q.id, before);
  const ids = picks.map((p) => p.id);
  const db = c.env.DB;
  await db.batch([
    ...who.save,
    db
      .prepare('INSERT INTO plays (question_id, user_id, before, seen, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING')
      .bind(q.id, who.v.id, before, ids.join(','), c.now),
    ...(ids.length ? [db.prepare(`UPDATE pushes SET shown = shown + 1 WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids)] : []),
  ]);
  return daily(c, no, q, { play: { before, after: null, pushId: null }, counters: picks.map((p) => toPush(p, who.v.id)), result: null });
}

export async function finishDaily(c: Ctx, raw: string) {
  const no = checkNo(c, raw);
  const b = await body(c);
  const after = readDeg(b.deg);
  const id = `d${no}`;
  const db = c.env.DB;
  const [q, play, said] = await Promise.all([
    open(c, no),
    playOf(c, id),
    typeof b.pushId === 'string'
      ? db.prepare('SELECT id, side FROM pushes WHERE id = ? AND question_id = ?').bind(b.pushId, id).first<{ id: string; side: Side }>()
      : null,
  ]);
  if (!c.viewer || !play) throw new Oops(409, 'order', '먼저 처음 마음을 정해 주세요.');
  if (play.done_at) return getDaily(c, no);
  const { before } = play;
  const cause = said && after !== before && play.seen.split(',').includes(said.id) ? said : null;
  const n = cause ? pull(cause.side, before, after) : 0;
  const delta = Math.abs(after - before);
  // 두 번 눌러도 한 번만 세도록, 방금 내가 끝낸 기록이 있을 때만 집계에 더한다
  const mine = 'WHERE EXISTS (SELECT 1 FROM plays WHERE question_id = ?1 AND user_id = ?2 AND done_at = ?3)';
  const add = (slot: number, k: number) =>
    db
      .prepare(`INSERT INTO tally (question_id, slot, n) SELECT ?1, ?4, ?5 ${mine} ON CONFLICT (question_id, slot) DO UPDATE SET n = n + ?5`)
      .bind(id, c.viewer!.id, c.now, slot, k);
  const writes = [
    db
      .prepare('UPDATE plays SET after = ?, push_id = ?, done_at = ? WHERE question_id = ? AND user_id = ? AND done_at IS NULL')
      .bind(after, cause?.id ?? null, c.now, id, c.viewer.id),
    add(binOf(before), 1),
    add(10 + binOf(after), 1),
    add(20, delta),
    add(21, 1),
    add(22, delta ? 1 : 0),
    ...(n ? [db.prepare(`UPDATE pushes SET moved = moved + ?4, movers = movers + 1 ${mine} AND id = ?5`).bind(id, c.viewer.id, c.now, n, cause!.id)] : []),
  ];
  const [done, counters] = await Promise.all([db.batch([...writes, ...resultQueries(c, id)]), byIds(c, play.seen.split(',').filter(Boolean))]);
  return daily(c, no, q, { play: { before, after, pushId: cause?.id ?? null }, counters, result: readResult(c, done.slice(writes.length)) });
}

/** 지난 고민 목록 */
export async function pastDailies(c: Ctx, count = 12) {
  const last = todayNo(c.now);
  const nos = Array.from({ length: Math.min(count, last - 1) }, (_, i) => last - 1 - i);
  const played = new Map<string, number | null>();
  if (c.viewer && nos.length) {
    const { results } = await c.env.DB.prepare(
      `SELECT question_id, after FROM plays WHERE user_id = ? AND done_at IS NOT NULL AND question_id IN (${nos.map(() => '?').join(',')})`,
    )
      .bind(c.viewer.id, ...nos.map((n) => `d${n}`))
      .all<{ question_id: string; after: number }>();
    for (const r of results) played.set(r.question_id, r.after);
  }
  return Promise.all(
    nos.map(async (no) => {
      const t = await topicOf(c, no);
      return { no, title: t.t, a: t.a, b: t.b, after: played.get(`d${no}`) ?? null };
    }),
  );
}
