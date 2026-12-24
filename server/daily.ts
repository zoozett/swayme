// 오늘의 고민: 하루에 하나, 모두가 같은 고민에 기울여 본다

import { BINS, binOf, clampDeg, pull, sideOf, type Daily, type DailyResult, type Push, type Side } from '../shared/rules.ts';
import { DAY, Oops, body, ensureViewer, limit, type Ctx } from './core.ts';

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

async function resultOf(c: Ctx, id: string): Promise<DailyResult> {
  const [tally, top, mine] = await c.env.DB.batch([
    c.env.DB.prepare('SELECT slot, n FROM tally WHERE question_id = ?').bind(id),
    c.env.DB.prepare(
      `SELECT ${PUSH_COLS} WHERE p.question_id = ? AND p.hidden = 0 AND p.moved > 0 ORDER BY p.moved DESC LIMIT 3`,
    ).bind(id),
    c.env.DB.prepare(`SELECT ${PUSH_COLS} WHERE p.question_id = ? AND p.author_id = ? ORDER BY p.created_at DESC LIMIT 1`).bind(
      id,
      c.viewer?.id ?? '',
    ),
  ]);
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

export async function getDaily(c: Ctx, raw: string | number | null): Promise<Daily> {
  const no = checkNo(c, raw);
  const [q, play] = await Promise.all([open(c, no), playOf(c, `d${no}`)]);
  const done = !!play?.done_at;
  return {
    id: q.id,
    no,
    today: todayNo(c.now),
    title: q.title,
    a: q.a,
    b: q.b,
    play: play && { before: play.before, after: play.after, pushId: play.push_id },
    counters: play ? await byIds(c, play.seen.split(',').filter(Boolean)) : [],
    result: done ? await resultOf(c, q.id) : null,
  };
}

/** 기운 쪽의 반대편 한마디를 고른다. 잘 먹힌 말을 앞세우되, 새 말에도 기회가 간다 */
async function choose(c: Ctx, id: string, deg: number) {
  const side = sideOf(deg);
  const get = async (s: Side, n: number) => {
    const { results } = await c.env.DB.prepare(
      `SELECT id FROM pushes WHERE question_id = ? AND side = ? AND hidden = 0 AND body <> '' AND (author_id IS NULL OR author_id <> ?)
       ORDER BY (moved + 30.0) / (shown + 5) DESC, created_at DESC LIMIT ?`,
    )
      .bind(id, s, c.viewer?.id ?? '', n)
      .all<{ id: string }>();
    return results.map((r) => r.id);
  };
  if (side) return get(side === 'a' ? 'b' : 'a', 3);
  const [a, b] = await Promise.all([get('a', 2), get('b', 2)]);
  return [a[0], b[0], a[1], b[1]].filter((x): x is string => !!x);
}

function readDeg(v: unknown) {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Oops(400, 'bad', '기울기를 읽지 못했어요.');
  return clampDeg(v);
}

export async function startDaily(c: Ctx, raw: string) {
  const no = checkNo(c, raw);
  const before = readDeg((await body(c)).deg);
  await limit(c, 'play', 300, DAY);
  const q = await open(c, no);
  const v = await ensureViewer(c);
  if (!(await playOf(c, q.id))) {
    const ids = await choose(c, q.id, before);
    await c.env.DB.batch([
      c.env.DB.prepare(
        'INSERT INTO plays (question_id, user_id, before, seen, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      ).bind(q.id, v.id, before, ids.join(','), c.now),
      ...(ids.length
        ? [c.env.DB.prepare(`UPDATE pushes SET shown = shown + 1 WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids)]
        : []),
    ]);
  }
  return getDaily(c, no);
}

export async function finishDaily(c: Ctx, raw: string) {
  const no = checkNo(c, raw);
  const b = await body(c);
  const after = readDeg(b.deg);
  const id = `d${no}`;
  const play = await playOf(c, id);
  if (!c.viewer || !play) throw new Oops(409, 'order', '먼저 처음 마음을 정해 주세요.');
  if (!play.done_at) {
    const pushId = typeof b.pushId === 'string' && play.seen.split(',').includes(b.pushId) && after !== play.before ? b.pushId : null;
    const db = c.env.DB;
    const done = await db
      .prepare('UPDATE plays SET after = ?, push_id = ?, done_at = ? WHERE question_id = ? AND user_id = ? AND done_at IS NULL RETURNING before')
      .bind(after, pushId, c.now, id, c.viewer.id)
      .first<{ before: number }>();
    if (done) {
      const delta = Math.abs(after - done.before);
      const add = db.prepare(
        'INSERT INTO tally (question_id, slot, n) VALUES (?1, ?2, ?3) ON CONFLICT (question_id, slot) DO UPDATE SET n = n + ?3',
      );
      const stmts = [
        add.bind(id, binOf(done.before), 1),
        add.bind(id, 10 + binOf(after), 1),
        add.bind(id, 20, delta),
        add.bind(id, 21, 1),
        add.bind(id, 22, delta ? 1 : 0),
      ];
      if (pushId) {
        const p = await db.prepare('SELECT side FROM pushes WHERE id = ?').bind(pushId).first<{ side: Side }>();
        const n = p ? pull(p.side, done.before, after) : 0;
        if (n) stmts.push(db.prepare('UPDATE pushes SET moved = moved + ?, movers = movers + 1 WHERE id = ?').bind(n, pushId));
      }
      await db.batch(stmts);
    }
  }
  return getDaily(c, no);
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
