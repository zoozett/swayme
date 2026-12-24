// 내가 올린 고민과 거기 달리는 한마디

import {
  LIMITS,
  clampDeg,
  other,
  problemIn,
  pull,
  sideOf,
  tidy,
  type Feel,
  type PlazaItem,
  type Question,
  type Side,
  type TextProblem,
} from '../shared/rules.ts';
import { check, counsel } from './ai.ts';
import { DAY, Oops, body, ipKey, limit, needOwner, newId, whoWrites, type Ctx } from './core.ts';
import { PUSH_COLS, getDaily, toPush, type PushRow } from './daily.ts';

export interface QRow {
  id: string;
  kind: 'mine' | 'daily';
  no: number | null;
  owner_id: string | null;
  title: string;
  detail: string;
  a: string;
  b: string;
  deg_start: number;
  deg: number;
  open_to: 'link' | 'plaza';
  state: 'open' | 'decided' | 'hidden';
  picked: Side | null;
  picked_at: number | null;
  feel: Feel | null;
  closes_at: number | null;
  pushes: number;
  counsels: number;
  created_at: number;
}

const find = (c: Ctx, id: string) => c.env.DB.prepare('SELECT * FROM questions WHERE id = ?').bind(id).first<QRow>();

const WHY: Record<TextProblem, string> = {
  care: '많이 힘든 마음이 느껴져요. 이 고민은 혼자 정하지 않아도 괜찮아요.',
  contact: '링크, 전화번호, 이메일은 넣을 수 없어요.',
  abuse: '욕설이나 누군가를 깎아내리는 말은 넣을 수 없어요.',
};
export const guard = (...texts: string[]) => {
  const p = problemIn(...texts);
  if (p) throw new Oops(422, p, WHY[p]);
};

export async function getQuestion(c: Ctx, id: string): Promise<Question> {
  const me = c.viewer?.id ?? '';
  const db = c.env.DB;
  const [row, pushes, silent, moves, pushed] = await db.batch([
    db.prepare("SELECT q.*, u.nick AS owner FROM questions q JOIN users u ON u.id = q.owner_id WHERE q.id = ? AND q.kind = 'mine'").bind(id),
    db
      .prepare(
        `SELECT ${PUSH_COLS} WHERE p.question_id = ?1 AND p.body <> '' AND (p.hidden = 0 OR p.author_id = ?2
           OR (p.hidden = 1 AND EXISTS (SELECT 1 FROM questions q WHERE q.id = ?1 AND q.owner_id = ?2)))
         ORDER BY p.created_at DESC LIMIT 200`,
      )
      .bind(id, me),
    db.prepare("SELECT side, COUNT(*) AS n FROM pushes WHERE question_id = ? AND body = '' AND hidden = 0 GROUP BY side").bind(id),
    db.prepare('SELECT deg_from, deg_to, push_id, created_at FROM moves WHERE question_id = ? ORDER BY id LIMIT 200').bind(id),
    db.prepare('SELECT COUNT(*) AS n FROM pushes WHERE question_id = ? AND author_id = ?').bind(id, me),
  ]);
  const q = (row!.results as (QRow & { owner: string })[])[0];
  const mine = !!q && !!me && q.owner_id === me;
  if (!q || (q.state === 'hidden' && !mine && c.viewer?.role !== 'admin')) throw new Oops(404, 'gone', '없거나 지워진 고민이에요.');
  const quiet = silent!.results as { side: Side; n: number }[];
  return {
    id: q.id,
    title: q.title,
    detail: q.detail,
    a: q.a,
    b: q.b,
    degStart: q.deg_start,
    deg: q.deg,
    openTo: q.open_to,
    state: q.state,
    picked: q.picked,
    pickedAt: q.picked_at,
    feel: q.feel,
    closesAt: q.closes_at,
    at: q.created_at,
    owner: q.owner,
    mine,
    counselsLeft: mine ? Math.max(0, LIMITS.counsels - q.counsels) : 0,
    pushes: (pushes!.results as PushRow[]).map((r) => toPush(r, me)),
    silent: { a: quiet.find((r) => r.side === 'a')?.n ?? 0, b: quiet.find((r) => r.side === 'b')?.n ?? 0 },
    moves: (moves!.results as { deg_from: number; deg_to: number; push_id: string | null; created_at: number }[]).map((m) => ({
      from: m.deg_from,
      to: m.deg_to,
      pushId: m.push_id,
      at: m.created_at,
    })),
    pushed: (pushed!.results as { n: number }[])[0]?.n ?? 0,
  };
}

const needMember = (c: Ctx) => {
  if (!c.viewer || c.viewer.role === 'guest') throw new Oops(401, 'login', '광장에 올리려면 로그인이 필요해요.');
};

async function plazaCheck(c: Ctx, text: string) {
  if ((await check(c.env, text)) === 'bad')
    throw new Oops(422, 'abuse', '모두에게 공개하기 어려운 내용이 있어요. 표현을 바꾸거나 링크로만 공유해 주세요.');
}

export async function ask(c: Ctx) {
  const b = await body(c);
  const title = tidy(b.title, LIMITS.title);
  const left = tidy(b.a, LIMITS.option);
  const right = tidy(b.b, LIMITS.option);
  const detail = tidy(b.detail, LIMITS.detail, true);
  if ([...title].length < 2) throw new Oops(400, 'title', '무엇이 고민인지 적어 주세요.');
  if (!left || !right) throw new Oops(400, 'option', '양쪽 선택지를 모두 적어 주세요.');
  if (left === right) throw new Oops(400, 'option', '양쪽 선택지가 같아요.');
  guard(title, detail, left, right);
  const openTo = b.openTo === 'plaza' ? 'plaza' : 'link';
  if (openTo === 'plaza') needMember(c);
  const deg = clampDeg(Number(b.deg) || 0);
  let closes: number | null = null;
  if (typeof b.closesAt === 'number') {
    if (b.closesAt < c.now + 60_000 || b.closesAt > c.now + 31 * DAY) throw new Oops(400, 'closes', '마감 시간이 올바르지 않아요.');
    closes = Math.floor(b.closesAt);
  }
  await limit(c, 'ask', 60, DAY);
  if (openTo === 'plaza') await plazaCheck(c, [title, left, right, detail].join('\n'));
  const { v, save } = await whoWrites(c);
  const id = newId();
  await c.env.DB.batch([
    ...save,
    c.env.DB.prepare(
      `INSERT INTO questions (id, kind, owner_id, title, detail, a, b, deg_start, deg, open_to, closes_at, created_at)
       VALUES (?1, 'mine', ?2, ?3, ?4, ?5, ?6, ?7, ?7, ?8, ?9, ?10)`,
    ).bind(id, v.id, title, detail, left, right, deg, openTo, closes, c.now),
  ]);
  return { id };
}

export async function push(c: Ctx, id: string) {
  const b = await body(c);
  const side: Side | null = b.side === 'a' || b.side === 'b' ? b.side : null;
  if (!side) throw new Oops(400, 'side', '어느 쪽으로 밀지 골라 주세요.');
  const text = tidy(b.body, LIMITS.push);
  if (text) guard(text);
  const db = c.env.DB;
  const [q, had, { v, save }] = await Promise.all([
    find(c, id),
    c.viewer
      ? db
          .prepare("SELECT COUNT(*) AS n, COALESCE(SUM(body <> ''), 0) AS said FROM pushes WHERE question_id = ? AND author_id = ?")
          .bind(id, c.viewer.id)
          .first<{ n: number; said: number }>()
      : null,
    whoWrites(c),
    limit(c, 'push', 200, DAY),
  ]);
  if (!q || q.state === 'hidden') throw new Oops(404, 'gone', '없거나 지워진 고민이에요.');
  if (q.state === 'decided') throw new Oops(409, 'closed', '이미 정한 고민이에요.');
  if (q.closes_at && q.closes_at < c.now) throw new Oops(409, 'closed', '밀 수 있는 시간이 지났어요.');
  if (q.kind === 'daily' && [...text].length < 4) throw new Oops(400, 'body', '한마디를 조금만 더 적어 주세요.');
  if (q.owner_id === v.id) throw new Oops(409, 'own', '내 고민은 내가 밀 수 없어요.');
  if (!text && had?.n) throw new Oops(409, 'again', '이미 밀었어요. 이번엔 한마디를 보태 보세요.');
  if (text && had && had.said >= LIMITS.pushesPerPerson)
    throw new Oops(409, 'again', `한 고민에 ${LIMITS.pushesPerPerson}번까지 말할 수 있어요.`);
  const pid = newId(12);
  const waiting = q.kind === 'daily';
  await db.batch([
    ...save,
    db
      .prepare('INSERT INTO pushes (id, question_id, author_id, side, body, hidden, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .bind(pid, id, v.id, side, text, waiting ? 4 : 0, c.now),
    db.prepare('UPDATE questions SET pushes = pushes + 1 WHERE id = ?').bind(id),
  ]);
  if (text && (waiting || q.open_to === 'plaza')) c.wait(review(c, pid, text));
  // 바뀐 화면을 함께 돌려줘서 다시 묻지 않게 한다
  return { id: pid, view: q.kind === 'daily' ? await getDaily(c, q.no) : await getQuestion(c, id) };
}

/** 모두에게 보이는 자리의 한마디를 확인한다. 확인하지 못하면 대기 상태로 남아 운영자가 본다 */
async function review(c: Ctx, id: string, text: string) {
  const r = await check(c.env, text);
  if (r === 'ok') await c.env.DB.prepare('UPDATE pushes SET hidden = 0 WHERE id = ? AND hidden = 4').bind(id).run();
  if (r === 'bad') await c.env.DB.prepare('UPDATE pushes SET hidden = 3 WHERE id = ? AND hidden IN (0, 4)').bind(id).run();
}

export async function move(c: Ctx, id: string) {
  const b = await body(c);
  const db = c.env.DB;
  const [row, p] = await Promise.all([
    find(c, id),
    typeof b.pushId === 'string'
      ? db.prepare('SELECT id, side FROM pushes WHERE id = ? AND question_id = ?').bind(b.pushId, id).first<{ id: string; side: Side }>()
      : null,
    limit(c, 'move', 300, DAY, c.viewer?.id),
  ]);
  const q = needOwner(c, row);
  if (q.state !== 'open') throw new Oops(409, 'closed', '이미 정한 고민이에요.');
  if (typeof b.deg !== 'number' || !Number.isFinite(b.deg)) throw new Oops(400, 'bad', '기울기를 읽지 못했어요.');
  const to = clampDeg(b.deg);
  if (to !== q.deg) {
    const n = p ? pull(p.side, q.deg, to) : 0;
    await db.batch([
      db.prepare('INSERT INTO moves (question_id, push_id, deg_from, deg_to, created_at) VALUES (?, ?, ?, ?, ?)').bind(
        id,
        n ? p!.id : null,
        q.deg,
        to,
        c.now,
      ),
      db.prepare('UPDATE questions SET deg = ? WHERE id = ?').bind(to, id),
      ...(n ? [db.prepare('UPDATE pushes SET moved = moved + ?, movers = 1 WHERE id = ?').bind(n, p!.id)] : []),
    ]);
  }
  return getQuestion(c, id);
}

export async function decide(c: Ctx, id: string) {
  const b = await body(c);
  const side: Side | null = b.side === 'a' || b.side === 'b' ? b.side : null;
  if (!side) throw new Oops(400, 'side', '어느 쪽으로 정했는지 골라 주세요.');
  const q = needOwner(c, await find(c, id));
  if (q.state === 'open')
    await c.env.DB.prepare("UPDATE questions SET state = 'decided', picked = ?, picked_at = ? WHERE id = ?").bind(side, c.now, id).run();
  return getQuestion(c, id);
}

export async function reopen(c: Ctx, id: string) {
  const q = needOwner(c, await find(c, id));
  if (q.state === 'decided')
    await c.env.DB.prepare("UPDATE questions SET state = 'open', picked = NULL, picked_at = NULL, feel = NULL, closes_at = NULL WHERE id = ?")
      .bind(id)
      .run();
  return getQuestion(c, id);
}

export async function feel(c: Ctx, id: string) {
  const v = (await body(c)).feel;
  if (v !== 'good' && v !== 'soso' && v !== 'bad') throw new Oops(400, 'bad', '하나를 골라 주세요.');
  needOwner(c, await find(c, id));
  await c.env.DB.prepare("UPDATE questions SET feel = ? WHERE id = ? AND state = 'decided'").bind(v, id).run();
  return getQuestion(c, id);
}

export async function setOpenTo(c: Ctx, id: string) {
  const to = (await body(c)).openTo === 'plaza' ? 'plaza' : 'link';
  const q = needOwner(c, await find(c, id));
  if (to === 'plaza') {
    needMember(c);
    await limit(c, 'plaza', 20, DAY);
    await plazaCheck(c, [q.title, q.a, q.b, q.detail].join('\n'));
  }
  await c.env.DB.prepare('UPDATE questions SET open_to = ? WHERE id = ?').bind(to, id).run();
  return getQuestion(c, id);
}

export async function removeQuestion(c: Ctx, id: string) {
  needOwner(c, await find(c, id));
  await c.env.DB.prepare('DELETE FROM questions WHERE id = ?').bind(id).run();
  return { ok: true };
}

export async function callCounsel(c: Ctx, id: string) {
  const q = needOwner(c, await find(c, id));
  if (q.state !== 'open') throw new Oops(409, 'closed', '이미 정한 고민이에요.');
  if (q.counsels >= LIMITS.counsels) throw new Oops(409, 'again', `AI 변호인은 한 고민에 ${LIMITS.counsels}번까지 부를 수 있어요.`);
  await limit(c, 'counsel', 8, DAY, c.viewer!.id);
  await limit(c, 'counsel', 30, DAY);
  await limit(c, 'counsel-all', 300, DAY, 'all');
  const lean = sideOf(q.deg);
  const side: Side = lean ? other(lean) : q.counsels % 2 ? 'b' : 'a';
  const lines = await counsel(c.env, q, side === 'a' ? q.b : q.a, side === 'a' ? q.a : q.b);
  if (!lines.length) throw new Oops(503, 'ai', 'AI 변호인이 마땅한 말을 찾지 못했어요. 조금 뒤에 다시 불러 주세요.');
  await c.env.DB.batch([
    ...lines.map((l, i) =>
      c.env.DB.prepare("INSERT INTO pushes (id, question_id, source, side, body, created_at) VALUES (?, ?, 'ai', ?, ?, ?)").bind(
        newId(12),
        id,
        side,
        l,
        c.now + i,
      ),
    ),
    c.env.DB.prepare('UPDATE questions SET counsels = counsels + 1 WHERE id = ?').bind(id),
  ]);
  return getQuestion(c, id);
}

/** 고민 주인이 자기 고민에 달린 한마디를 가리거나 되돌린다 */
export async function hidePush(c: Ctx, id: string) {
  const hide = (await body(c)).hide !== false;
  const p = await c.env.DB.prepare(
    'SELECT p.question_id, q.owner_id FROM pushes p JOIN questions q ON q.id = p.question_id WHERE p.id = ?',
  )
    .bind(id)
    .first<{ question_id: string; owner_id: string | null }>();
  needOwner(c, p);
  await c.env.DB.prepare('UPDATE pushes SET hidden = ? WHERE id = ? AND hidden = ?')
    .bind(hide ? 1 : 0, id, hide ? 0 : 1)
    .run();
  return getQuestion(c, p!.question_id);
}

export async function removePush(c: Ctx, id: string) {
  const p = await c.env.DB.prepare('SELECT question_id, author_id AS owner_id FROM pushes WHERE id = ?')
    .bind(id)
    .first<{ question_id: string; owner_id: string | null }>();
  needOwner(c, p);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM pushes WHERE id = ?').bind(id),
    c.env.DB.prepare('UPDATE questions SET pushes = MAX(0, pushes - 1) WHERE id = ?').bind(p!.question_id),
  ]);
  return { ok: true };
}

const REASONS = ['abuse', 'private', 'ad', 'danger', 'etc'];
export async function report(c: Ctx) {
  const b = await body(c);
  const kind = b.kind === 'q' || b.kind === 'p' ? b.kind : null;
  const id = typeof b.id === 'string' && /^\w{2,20}$/.test(b.id) ? b.id : null;
  if (!kind || !id || !REASONS.includes(String(b.reason))) throw new Oops(400, 'bad', '신고 이유를 골라 주세요.');
  await limit(c, 'report', 40, DAY);
  const target = `${kind}:${id}`;
  const db = c.env.DB;
  const exists = await db.prepare(`SELECT 1 FROM ${kind === 'q' ? 'questions' : 'pushes'} WHERE id = ?`).bind(id).first();
  if (!exists) throw new Oops(404, 'gone', '이미 지워졌어요.');
  await db
    .prepare('INSERT OR IGNORE INTO reports (target, reporter, reason, created_at) VALUES (?, ?, ?, ?)')
    .bind(target, await ipKey(c), String(b.reason), c.now)
    .run();
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM reports WHERE target = ? AND handled_at IS NULL').bind(target).first<{ n: number }>())?.n ?? 0;
  // 여러 곳에서 신고가 모이면 운영자가 보기 전에 먼저 가린다
  if (kind === 'p' && n >= 2) await db.prepare("UPDATE pushes SET hidden = 2 WHERE id = ? AND hidden = 0 AND source = 'person'").bind(id).run();
  if (kind === 'q' && n >= 3) await db.prepare("UPDATE questions SET state = 'hidden' WHERE id = ? AND kind = 'mine'").bind(id).run();
  return { ok: true };
}

export interface PlazaRow {
  id: string;
  title: string;
  a: string;
  b: string;
  deg: number;
  state: 'open' | 'decided';
  picked: Side | null;
  pushes: number;
  created_at: number;
  owner: string;
}
export const toItem = (r: PlazaRow): PlazaItem => ({
  id: r.id,
  title: r.title,
  a: r.a,
  b: r.b,
  deg: r.deg,
  state: r.state,
  picked: r.picked,
  pushes: r.pushes,
  owner: r.owner,
  at: r.created_at,
});

export async function plaza(c: Ctx, before: number) {
  const { results } = await c.env.DB.prepare(
    `SELECT q.id, q.title, q.a, q.b, q.deg, q.state, q.picked, q.pushes, q.created_at, u.nick AS owner
     FROM questions q JOIN users u ON u.id = q.owner_id
     WHERE q.open_to = 'plaza' AND q.state IN ('open', 'decided') AND q.kind = 'mine' AND q.created_at < ?
     ORDER BY q.created_at DESC LIMIT 25`,
  )
    .bind(before)
    .all<PlazaRow>();
  return { items: results.slice(0, 24).map(toItem), more: results.length > 24 };
}
