// 운영자 화면: 신고, 확인을 기다리는 한마디, 문의, 하루 숫자

import { DAY, Oops, body, needAdmin, type Ctx } from './core.ts';

export async function overview(c: Ctx) {
  needAdmin(c);
  const db = c.env.DB;
  const day = c.now - DAY;
  const week = c.now - 7 * DAY;
  const count = (sql: string) => db.prepare(`SELECT ${sql}`).bind(day, week);
  const [stats, reports, waiting, letters, rates] = await db.batch([
    count(`
      (SELECT COUNT(*) FROM users WHERE created_at > ?1) AS users1, (SELECT COUNT(*) FROM users WHERE created_at > ?2) AS users7,
      (SELECT COUNT(*) FROM users WHERE handle IS NOT NULL) AS members,
      (SELECT COUNT(*) FROM plays WHERE done_at > ?1) AS plays1, (SELECT COUNT(*) FROM plays WHERE done_at > ?2) AS plays7,
      (SELECT COUNT(*) FROM questions WHERE kind = 'mine' AND created_at > ?1) AS asks1,
      (SELECT COUNT(*) FROM questions WHERE kind = 'mine' AND created_at > ?2) AS asks7,
      (SELECT COUNT(*) FROM pushes WHERE source = 'person' AND created_at > ?1) AS pushes1,
      (SELECT COUNT(*) FROM pushes WHERE source = 'person' AND created_at > ?2) AS pushes7`),
    db.prepare(
      `SELECT r.target, COUNT(*) AS n, GROUP_CONCAT(DISTINCT r.reason) AS reasons, MAX(r.created_at) AS at,
         COALESCE(q.title, p.body) AS text, COALESCE(q.detail, '') AS detail, q.state, p.hidden, COALESCE(p.question_id, q.id) AS question_id
       FROM reports r
       LEFT JOIN questions q ON r.target = 'q:' || q.id
       LEFT JOIN pushes p ON r.target = 'p:' || p.id
       WHERE r.handled_at IS NULL GROUP BY r.target ORDER BY n DESC, at DESC LIMIT 50`,
    ),
    db.prepare(
      `SELECT p.id, p.body, p.side, p.created_at, q.title, q.id AS question_id, q.no, CASE p.side WHEN 'a' THEN q.a ELSE q.b END AS label
       FROM pushes p JOIN questions q ON q.id = p.question_id WHERE p.hidden = 4 ORDER BY p.created_at LIMIT 50`,
    ),
    db.prepare(
      'SELECT l.id, l.body, l.reply_to, l.created_at, u.nick, u.handle FROM letters l LEFT JOIN users u ON u.id = l.user_id WHERE l.handled_at IS NULL ORDER BY l.id DESC LIMIT 50',
    ),
    // 서비스가 굴러가는지 보는 세 숫자 (최근 7일). 각각 [해낸 수, 전체 수]
    count(`
      (SELECT COUNT(*) FROM plays WHERE created_at > ?2 AND ?1 > 0) AS play_all,
      (SELECT COUNT(*) FROM plays WHERE created_at > ?2 AND done_at IS NOT NULL) AS play_done,
      (SELECT COUNT(*) FROM questions WHERE kind = 'mine' AND created_at > ?2) AS ask_all,
      (SELECT COUNT(*) FROM questions q WHERE q.kind = 'mine' AND q.created_at > ?2
        AND EXISTS (SELECT 1 FROM pushes p WHERE p.question_id = q.id AND p.source = 'person')) AS ask_pushed,
      (SELECT COUNT(DISTINCT p.author_id) FROM pushes p JOIN questions q ON q.id = p.question_id WHERE q.kind = 'mine' AND p.created_at > ?2) AS friend_all,
      (SELECT COUNT(DISTINCT p.author_id) FROM pushes p JOIN questions q ON q.id = p.question_id WHERE q.kind = 'mine' AND p.created_at > ?2
        AND EXISTS (SELECT 1 FROM questions m WHERE m.owner_id = p.author_id)) AS friend_asked`),
  ]);
  return { stats: stats!.results[0], rates: rates!.results[0], reports: reports!.results, waiting: waiting!.results, letters: letters!.results };
}

export async function act(c: Ctx) {
  needAdmin(c);
  const b = await body(c);
  const target = String(b.target ?? '');
  const m = /^([qpl]):(\w{1,20})$/.exec(target);
  const what = b.act;
  if (!m || (what !== 'keep' && what !== 'hide' && what !== 'delete')) throw new Oops(400, 'bad', '요청을 읽지 못했어요.');
  const [, kind, id] = m;
  const db = c.env.DB;
  const done = db.prepare('UPDATE reports SET handled_at = ? WHERE target = ? AND handled_at IS NULL').bind(c.now, target);
  if (kind === 'l') {
    await db.prepare('UPDATE letters SET handled_at = ? WHERE id = ?').bind(c.now, Number(id)).run();
  } else if (kind === 'p') {
    await db.batch([
      what === 'delete'
        ? db.prepare('DELETE FROM pushes WHERE id = ?').bind(id)
        : db.prepare('UPDATE pushes SET hidden = ? WHERE id = ?').bind(what === 'hide' ? 3 : 0, id),
      done,
    ]);
  } else {
    await db.batch([
      what === 'delete'
        ? db.prepare("DELETE FROM questions WHERE id = ? AND kind = 'mine'").bind(id)
        : what === 'hide'
          ? db.prepare("UPDATE questions SET state = 'hidden' WHERE id = ? AND kind = 'mine'").bind(id)
          : db.prepare("UPDATE questions SET state = CASE WHEN picked IS NULL THEN 'open' ELSE 'decided' END WHERE id = ? AND state = 'hidden'").bind(id),
      done,
    ]);
  }
  return overview(c);
}
