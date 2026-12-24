// 요청 하나를 처리하는 데 필요한 기본 도구

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  AI?: Ai;
  /** 비밀번호 확인값과 IP 해시에 섞는 비밀 키 */
  PEPPER: string;
}

export interface Viewer {
  id: string;
  nick: string;
  handle: string | null;
  role: 'guest' | 'member' | 'admin';
  seen_at: number;
  sid: string;
}

export interface Ctx {
  req: Request;
  env: Env;
  url: URL;
  now: number;
  wait: (p: Promise<unknown>) => void;
  viewer: Viewer | null;
  /** 응답에 붙일 쿠키 */
  cookie: string | null;
}

/** 사용자에게 그대로 보여 줘도 되는 오류 */
export class Oops extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const DAY = 86_400_000;
const SESSION_AGE = 180 * DAY;
const COOKIE = '__Host-sway';

const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));

export async function seal(env: Env, text: string) {
  if (!env.PEPPER) throw new Error('PEPPER is not set');
  const key = await crypto.subtle.importKey('raw', enc.encode(env.PEPPER), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, enc.encode(text)));
}

/** 길이가 같은 두 확인값을 걸리는 시간 차이 없이 비교한다 */
export function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz'; // 57자, 헷갈리는 글자 제외
export function newId(len = 10) {
  let out = '';
  while (out.length < len) {
    for (const b of crypto.getRandomValues(new Uint8Array(len * 2))) {
      if (b < 228 && out.length < len) out += ALPHABET[b % 57];
    }
  }
  return out;
}

const pick = <T>(list: readonly T[]) => list[crypto.getRandomValues(new Uint32Array(1))[0]! % list.length]!;
const HOW = ['말랑한', '단호한', '느긋한', '솔직한', '신중한', '엉뚱한', '용감한', '수줍은', '든든한', '재빠른', '다정한', '새침한', '배고픈', '졸린', '들뜬', '우직한'];
const WHO = ['감자', '고래', '너구리', '두부', '만두', '바람개비', '부엉이', '선인장', '시소', '옥수수', '우산', '조약돌', '참새', '탁구공', '팽이', '호빵'];
export const newNick = () => `${pick(HOW)} ${pick(WHO)}`;

// --- 로그인 상태 ---

export async function readViewer(c: Ctx) {
  const m = /(?:^|;\s*)__Host-sway=([\w-]{20,80})/.exec(c.req.headers.get('cookie') ?? '');
  if (!m) return null;
  const sid = await sha(m[1]!);
  const row = await c.env.DB.prepare(
    'SELECT u.id, u.nick, u.handle, u.role, u.seen_at, s.id AS sid, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ? AND s.expires_at > ?',
  )
    .bind(sid, c.now)
    .first<Viewer & { expires_at: number }>();
  if (row && row.expires_at - c.now < SESSION_AGE / 2) {
    c.wait(c.env.DB.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').bind(c.now + SESSION_AGE, sid).run());
    c.cookie = cookieFor(m[1]!);
  }
  return row;
}

const cookieFor = (token: string, age = SESSION_AGE / 1000) =>
  `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;

export async function openSession(c: Ctx, userId: string) {
  const token = newId(43);
  const sid = await sha(token);
  c.cookie = cookieFor(token);
  return {
    sid,
    stmt: c.env.DB.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(
      sid,
      userId,
      c.now,
      c.now + SESSION_AGE,
    ),
  };
}

export const dropCookie = (c: Ctx) => {
  c.cookie = cookieFor('', 0);
};

/**
 * 무언가 남기려는 사람을 돌려준다. 처음 온 사람이면 손님 계정을 준비하는데,
 * 함께 돌려주는 save를 다음 batch의 맨 앞에 넣어야 저장된다. (데이터베이스를 한 번 덜 다녀온다)
 * 구경만 하면 부르지 않으므로 아무것도 남지 않는다.
 */
export async function whoWrites(c: Ctx): Promise<{ v: Viewer; save: D1PreparedStatement[] }> {
  if (c.viewer) return { v: c.viewer, save: [] };
  const id = newId(16);
  const nick = newNick();
  const [s] = await Promise.all([
    openSession(c, id),
    limit(c, 'guest', 150, DAY), // 통신사는 여러 사람이 IP 하나를 나눠 쓰므로 넉넉히 둔다
  ]);
  c.viewer = { id, nick, handle: null, role: 'guest', seen_at: c.now, sid: s.sid };
  return {
    v: c.viewer,
    save: [c.env.DB.prepare('INSERT INTO users (id, nick, created_at, seen_at) VALUES (?, ?, ?, ?)').bind(id, nick, c.now, c.now), s.stmt],
  };
}

export function needOwner<T extends { owner_id: string | null }>(c: Ctx, row: T | null): T {
  if (!row || !c.viewer || row.owner_id !== c.viewer.id) throw new Oops(404, 'gone', '찾을 수 없어요.');
  return row;
}

export function needAdmin(c: Ctx) {
  if (c.viewer?.role !== 'admin') throw new Oops(404, 'gone', '찾을 수 없어요.');
}

// --- 도배 막기 ---

export async function ipKey(c: Ctx) {
  const ip = c.req.headers.get('cf-connecting-ip') ?? 'local';
  // IPv6는 한 회선이 /64를 통째로 쓰므로 앞부분만 본다
  const net = ip.includes(':') ? ip.split(':').slice(0, 4).join(':') : ip;
  return (await seal(c.env, `ip:${Math.floor(c.now / DAY)}:${net}`)).slice(0, 24);
}

/** 같은 곳에서 정해진 시간 동안 할 수 있는 횟수를 넘으면 멈춘다 */
export async function limit(c: Ctx, name: string, max: number, ms: number, who?: string) {
  const k = `${name}:${who ?? (await ipKey(c))}`;
  const row = await c.env.DB.prepare(
    `INSERT INTO limits (k, n, until) VALUES (?1, 1, ?2)
     ON CONFLICT (k) DO UPDATE SET
       n = CASE WHEN until <= ?3 THEN 1 ELSE n + 1 END,
       until = CASE WHEN until <= ?3 THEN ?2 ELSE until END
     RETURNING n`,
  )
    .bind(k, c.now + ms, c.now)
    .first<{ n: number }>();
  if (row && row.n > max) throw new Oops(429, 'slow', '너무 많이 했어요. 잠시 쉬었다가 다시 해 주세요.');
}

/** 오래된 기록 청소. 요청 몇백 번에 한 번꼴로 뒤에서 돈다 */
export async function sweep(c: Ctx) {
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM limits WHERE until < ?').bind(c.now),
    c.env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(c.now),
    // 로그인 없이 쓰다가 180일 넘게 오지 않은 손님은 남긴 것까지 지운다
    c.env.DB.prepare(
      `DELETE FROM users WHERE id IN (
         SELECT u.id FROM users u LEFT JOIN sessions s ON s.user_id = u.id
         WHERE u.role = 'guest' AND u.created_at < ? AND s.id IS NULL LIMIT 200)`,
    ).bind(c.now - 180 * DAY),
  ]);
}

export async function body(c: Ctx): Promise<Record<string, unknown>> {
  if (!(c.req.headers.get('content-type') ?? '').includes('application/json')) return {};
  const text = await c.req.text();
  if (text.length > 20_000) throw new Oops(413, 'long', '내용이 너무 길어요.');
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
  } catch {
    throw new Oops(400, 'bad', '요청을 읽지 못했어요.');
  }
}
