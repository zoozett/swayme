// 회원: 가입, 로그인, 복구, 탈퇴, 내 기록

import { HANDLE, LIMITS, tidy, type Me, type Mine, type Side } from '../shared/rules.ts';
import { DAY, Oops, body, dropCookie, limit, newId, newNick, openSession, same, seal, whoWrites, type Ctx, type Viewer } from './core.ts';
import { guard, toItem, type PlazaRow } from './questions.ts';

// 비밀번호는 브라우저에서 PBKDF2로 바꾼 값(key)만 온다. 서버는 그 값에 비밀 키를 섞어 한 번 더 바꿔 저장한다.
const KEY = /^[\w-]{43}$/;
const readKey = (v: unknown) => {
  if (typeof v !== 'string' || !KEY.test(v)) throw new Oops(400, 'bad', '비밀번호를 확인해 주세요.');
  return v;
};
const pwOf = (c: Ctx, id: string, key: string) => seal(c.env, `pw:${id}:${key}`);
const rcOf = (c: Ctx, id: string, key: string) => seal(c.env, `rc:${id}:${key}`);
const readHandle = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : '');
const RESERVED = /^(admin|administrator|swayme|root|operator|master|help|support|official|manager)\d*$/;
const QUARTER = 15 * 60_000;

const wrong = () => new Oops(401, 'wrong', '아이디나 비밀번호가 맞지 않아요.');

export async function whoami(c: Ctx): Promise<Me | null> {
  const v = c.viewer;
  if (!v) return null;
  const row = await c.env.DB.prepare(
    `SELECT
       (SELECT COUNT(*) FROM pushes p JOIN questions q ON q.id = p.question_id
         WHERE q.owner_id = ?1 AND p.created_at > ?2 AND p.hidden = 0 AND p.source = 'person')
     + (SELECT COUNT(*) FROM pushes p JOIN moves m ON m.push_id = p.id WHERE p.author_id = ?1 AND m.created_at > ?2)
     + (SELECT COUNT(DISTINCT q.id) FROM pushes p JOIN questions q ON q.id = p.question_id WHERE p.author_id = ?1 AND q.picked_at > ?2)
     AS n`,
  )
    .bind(v.id, v.seen_at)
    .first<{ n: number }>();
  return { id: v.id, nick: v.nick, handle: v.handle, role: v.role, news: row?.n ?? 0 };
}

/** 새 로그인 상태로 바꾸고 예전 것은 지운다 */
async function enter(c: Ctx, id: string) {
  const old = c.viewer?.sid;
  const s = await openSession(c, id);
  await c.env.DB.batch([s.stmt, ...(old ? [c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(old)] : [])]);
  c.viewer = await c.env.DB.prepare('SELECT id, nick, handle, role, seen_at, ? AS sid FROM users WHERE id = ?').bind(s.sid, id).first<Viewer>();
  return whoami(c);
}

export async function signup(c: Ctx) {
  const b = await body(c);
  const handle = readHandle(b.handle);
  if (!HANDLE.test(handle)) throw new Oops(400, 'handle', '아이디는 영문 소문자, 숫자, 밑줄로 4~16자예요.');
  if (RESERVED.test(handle)) throw new Oops(409, 'taken', '쓸 수 없는 아이디예요.');
  const key = readKey(b.key);
  const recovery = readKey(b.recovery);
  if (c.viewer && c.viewer.role !== 'guest') throw new Oops(409, 'in', '이미 로그인되어 있어요.');
  const nick = tidy(b.nick, LIMITS.nick) || c.viewer?.nick || newNick();
  guard(nick);
  await limit(c, 'join', 40, DAY);
  const db = c.env.DB;
  if (await db.prepare('SELECT 1 FROM users WHERE handle = ?').bind(handle).first()) throw new Oops(409, 'taken', '이미 있는 아이디예요.');
  const id = c.viewer?.id ?? newId(16);
  const [pw, rc] = await Promise.all([pwOf(c, id, key), rcOf(c, id, recovery)]);
  try {
    if (c.viewer) {
      // 손님으로 남긴 기록을 그대로 이어받는다
      await db
        .prepare("UPDATE users SET handle = ?, nick = ?, pw = ?, recovery = ?, role = 'member' WHERE id = ? AND role = 'guest'")
        .bind(handle, nick, pw, rc, id)
        .run();
    } else {
      await db
        .prepare("INSERT INTO users (id, handle, nick, pw, recovery, role, created_at, seen_at) VALUES (?, ?, ?, ?, ?, 'member', ?, ?)")
        .bind(id, handle, nick, pw, rc, c.now, c.now)
        .run();
    }
  } catch (e) {
    if (String(e).includes('UNIQUE')) throw new Oops(409, 'taken', '이미 있는 아이디예요.');
    throw e;
  }
  return enter(c, id);
}

export async function login(c: Ctx) {
  const b = await body(c);
  const handle = readHandle(b.handle);
  if (!HANDLE.test(handle)) throw wrong();
  const key = readKey(b.key);
  const db = c.env.DB;
  const [row] = await Promise.all([
    db.prepare('SELECT id, pw FROM users WHERE handle = ?').bind(handle).first<{ id: string; pw: string | null }>(),
    limit(c, 'login', 60, QUARTER),
    limit(c, 'login-id', 20, QUARTER, handle),
  ]);
  // 없는 아이디도 똑같이 계산해서 아이디가 있는지 짐작하지 못하게 한다
  const sum = await pwOf(c, row?.id ?? 'nobody', key);
  if (!row?.pw || !same(row.pw, sum)) throw wrong();
  const guest = c.viewer?.role === 'guest' && c.viewer.id !== row.id ? c.viewer.id : null;
  if (guest) {
    await db.batch([
      db.prepare('UPDATE questions SET owner_id = ? WHERE owner_id = ?').bind(row.id, guest),
      db.prepare('UPDATE pushes SET author_id = ? WHERE author_id = ?').bind(row.id, guest),
      db.prepare('UPDATE OR IGNORE plays SET user_id = ? WHERE user_id = ?').bind(row.id, guest),
      db.prepare('UPDATE letters SET user_id = ? WHERE user_id = ?').bind(row.id, guest),
      db.prepare("DELETE FROM users WHERE id = ? AND role = 'guest'").bind(guest),
    ]);
  }
  return enter(c, row.id);
}

export async function logout(c: Ctx) {
  if (c.viewer) await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(c.viewer.sid).run();
  dropCookie(c);
  return null;
}

export async function recover(c: Ctx) {
  const b = await body(c);
  const handle = readHandle(b.handle);
  await limit(c, 'recover', 10, 60 * 60_000);
  const [old, key, next] = [readKey(b.recovery), readKey(b.key), readKey(b.nextRecovery)];
  const db = c.env.DB;
  const row = HANDLE.test(handle)
    ? await db.prepare('SELECT id, recovery FROM users WHERE handle = ?').bind(handle).first<{ id: string; recovery: string | null }>()
    : null;
  const sum = await rcOf(c, row?.id ?? 'nobody', old);
  if (!row?.recovery || !same(row.recovery, sum)) throw new Oops(401, 'wrong', '아이디나 복구 코드가 맞지 않아요.');
  await db.batch([
    db.prepare('UPDATE users SET pw = ?, recovery = ? WHERE id = ?').bind(await pwOf(c, row.id, key), await rcOf(c, row.id, next), row.id),
    db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(row.id),
  ]);
  if (c.viewer?.id === row.id) c.viewer = null;
  return enter(c, row.id);
}

async function confirm(c: Ctx, key: unknown) {
  if (!c.viewer || c.viewer.role === 'guest') throw new Oops(401, 'login', '로그인이 필요해요.');
  await limit(c, 'confirm', 10, QUARTER, c.viewer.id);
  const row = await c.env.DB.prepare('SELECT pw FROM users WHERE id = ?').bind(c.viewer.id).first<{ pw: string }>();
  if (!row || !same(row.pw, await pwOf(c, c.viewer.id, readKey(key)))) throw new Oops(401, 'wrong', '지금 비밀번호가 맞지 않아요.');
  return c.viewer;
}

/** 비밀번호를 바꾸면 다른 기기의 로그인은 모두 풀린다 */
export async function changePassword(c: Ctx) {
  const b = await body(c);
  const next = readKey(b.nextKey);
  const v = await confirm(c, b.key);
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET pw = ? WHERE id = ?').bind(await pwOf(c, v.id, next), v.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id <> ?').bind(v.id, v.sid),
  ]);
  return { ok: true };
}

export async function changeRecovery(c: Ctx) {
  const b = await body(c);
  const next = readKey(b.nextRecovery);
  const v = await confirm(c, b.key);
  await c.env.DB.prepare('UPDATE users SET recovery = ? WHERE id = ?').bind(await rcOf(c, v.id, next), v.id).run();
  return { ok: true };
}

export async function rename(c: Ctx) {
  const nick = tidy((await body(c)).nick, LIMITS.nick);
  if ([...nick].length < 2) throw new Oops(400, 'nick', '별명은 2~12자예요.');
  guard(nick);
  if (/swayme|스웨이미|운영자|관리자|변호인/i.test(nick)) throw new Oops(409, 'nick', '쓸 수 없는 별명이에요.');
  const { v, save } = await whoWrites(c);
  await limit(c, 'nick', 20, DAY, v.id);
  await c.env.DB.batch([...save, c.env.DB.prepare('UPDATE users SET nick = ? WHERE id = ?').bind(nick, v.id)]);
  v.nick = nick;
  return whoami(c);
}

/** 탈퇴: 내가 쓴 고민, 한마디, 참여 기록까지 모두 지운다 */
export async function leave(c: Ctx) {
  if (!c.viewer) throw new Oops(401, 'login', '지울 기록이 없어요.');
  if (c.viewer.role !== 'guest') await confirm(c, (await body(c)).key);
  const id = c.viewer.id;
  await c.env.DB.batch([
    c.env.DB.prepare(
      `UPDATE questions SET pushes = MAX(0, pushes - (SELECT COUNT(*) FROM pushes p WHERE p.question_id = questions.id AND p.author_id = ?1))
       WHERE id IN (SELECT question_id FROM pushes WHERE author_id = ?1)`,
    ).bind(id),
    c.env.DB.prepare('DELETE FROM letters WHERE user_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM users WHERE id = ?').bind(id),
  ]);
  dropCookie(c);
  return null;
}

export async function mine(c: Ctx): Promise<Mine | null> {
  const v = c.viewer;
  if (!v) return null;
  const me = (await whoami(c))!;
  const [plays, power, questions, pushes, history] = await c.env.DB.batch([
    c.env.DB.prepare(
      `SELECT COUNT(*) AS n, AVG(d) AS avg FROM (SELECT ABS(after - before) AS d FROM plays WHERE user_id = ? AND done_at IS NOT NULL ORDER BY done_at DESC LIMIT 30)`,
    ).bind(v.id),
    c.env.DB.prepare('SELECT COALESCE(SUM(moved), 0) AS power, COALESCE(SUM(movers), 0) AS movers FROM pushes WHERE author_id = ?').bind(v.id),
    c.env.DB.prepare(
      "SELECT id, title, a, b, deg, state, picked, picked_at, feel, open_to, pushes, created_at, '' AS owner FROM questions WHERE owner_id = ? ORDER BY created_at DESC LIMIT 60",
    ).bind(v.id),
    c.env.DB.prepare(
      `SELECT p.id, p.question_id, p.side, p.body, p.moved, p.movers, q.no, q.title, q.a, q.b, q.state, q.picked, q.picked_at,
         (SELECT MAX(created_at) FROM moves m WHERE m.push_id = p.id) AS moved_at
       FROM pushes p JOIN questions q ON q.id = p.question_id WHERE p.author_id = ? ORDER BY p.created_at DESC LIMIT 60`,
    ).bind(v.id),
    c.env.DB.prepare(
      `SELECT q.no, q.title, q.a, q.b, y.before, y.after FROM plays y JOIN questions q ON q.id = y.question_id
       WHERE y.user_id = ? AND y.done_at IS NOT NULL ORDER BY y.done_at DESC LIMIT 30`,
    ).bind(v.id),
  ]);
  const p0 = plays!.results[0] as { n: number; avg: number | null };
  const w0 = power!.results[0] as { power: number; movers: number };
  type Q = PlazaRow & { picked_at: number | null; feel: Mine['questions'][number]['feel']; open_to: 'link' | 'plaza' };
  type P = {
    id: string; question_id: string; side: Side; body: string; moved: number; movers: number; no: number | null; title: string; a: string; b: string;
    state: 'open' | 'decided' | 'hidden'; picked: Side | null; picked_at: number | null; moved_at: number | null;
  };
  c.wait(c.env.DB.prepare('UPDATE users SET seen_at = ? WHERE id = ?').bind(c.now, v.id).run());
  return {
    me,
    plays: p0.n,
    sway: p0.avg === null ? null : Math.round(p0.avg * 10) / 10,
    power: w0.power,
    movers: w0.movers,
    questions: (questions!.results as Q[]).map((r) => ({ ...toItem(r), feel: r.feel, pickedAt: r.picked_at, openTo: r.open_to })),
    pushes: (pushes!.results as P[]).map((r) => ({
      id: r.id,
      questionId: r.question_id,
      no: r.no,
      title: r.title,
      side: r.side,
      label: r.side === 'a' ? r.a : r.b,
      body: r.body,
      moved: r.moved,
      movers: r.movers,
      state: r.state,
      picked: r.picked,
      fresh: (r.moved_at ?? 0) > v.seen_at || (r.picked_at ?? 0) > v.seen_at,
    })),
    history: history!.results as Mine['history'],
  };
}

export async function letter(c: Ctx) {
  const b = await body(c);
  const text = tidy(b.body, LIMITS.letter, true);
  const replyTo = tidy(b.replyTo, LIMITS.replyTo);
  if ([...text].length < 5) throw new Oops(400, 'body', '내용을 조금만 더 적어 주세요.');
  await limit(c, 'letter', 6, DAY);
  await c.env.DB.prepare('INSERT INTO letters (user_id, body, reply_to, created_at) VALUES (?, ?, ?, ?)')
    .bind(c.viewer?.id ?? null, text, replyTo, c.now)
    .run();
  return { ok: true };
}
