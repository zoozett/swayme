// 서버 전체를 실제 런타임으로 띄워 놓고 요청을 보내 확인한다: npm test
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { serve } from '../scripts/local.mjs';

let s;
before(async () => {
  s = await serve();
});
after(() => s.stop());

let ips = 0;
/** 한 사람(브라우저 하나) */
class Person {
  cookie = '';
  ip = `10.0.${Math.floor(++ips / 250)}.${ips % 250}`;
  async send(method, path, data, headers = {}) {
    const res = await fetch(`${s.url}${path}`, {
      method,
      redirect: 'manual',
      headers: {
        'cf-connecting-ip': this.ip,
        ...(this.cookie ? { cookie: this.cookie } : {}),
        ...(data === undefined ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
    const set = res.headers.get('set-cookie');
    if (set) this.cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    return res;
  }
  async api(method, path, data, want = 200) {
    const res = await this.send(method, `/api${path}`, data);
    const out = await res.json();
    assert.equal(res.status, want, `${method} ${path} -> ${res.status} ${JSON.stringify(out)}`);
    return out;
  }
  get = (p, want) => this.api('GET', p, undefined, want);
  post = (p, d = {}, want) => this.api('POST', p, d, want);
}
const key = (x) => x.padEnd(43, '0').slice(0, 43);
let n = 0;
async function member(name = `user_${++n}`) {
  const p = new Person();
  await p.post('/signup', { handle: name, key: key(`pw-${name}`), recovery: key(`rc-${name}`) });
  p.handle = name;
  return p;
}
const base = { title: '회사를 그만둘까?', a: '그만둔다', b: '버틴다', deg: -12 };
const until = async (check) => {
  for (let i = 0; i < 40; i++) {
    if (await check()) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  assert.fail('기다려도 바뀌지 않았어요');
};

test('구경만 하면 쿠키도 기록도 남지 않는다', async () => {
  const p = new Person();
  const count = async () => (await s.db.prepare('SELECT COUNT(*) AS n FROM users').first()).n;
  const had = await count();
  for (const path of ['/', '/plaza', '/new', '/about', '/api/daily', '/api/plaza', '/api/me', '/api/mine']) {
    const res = await p.send('GET', path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('set-cookie'), null, path);
  }
  assert.equal(await count(), had);
});

test('오늘의 고민: 기울이고, 반대편 말을 듣고, 다시 기울인다', async () => {
  const p = new Person();
  const d0 = await p.get('/daily');
  assert.equal(d0.no, d0.today);
  assert.equal(d0.play, null);
  await p.post(`/daily/${d0.no}/finish`, { deg: 3 }, 409);
  const d1 = await p.post(`/daily/${d0.no}/start`, { deg: -20 });
  assert.equal(d1.play.before, -20);
  assert.equal(d1.counters.length, 3);
  assert.ok(d1.counters.every((c) => c.side === 'b'), '왼쪽으로 기울면 오른쪽 말이 온다');
  // 다시 시작해도 처음 마음은 바뀌지 않는다
  assert.equal((await p.post(`/daily/${d0.no}/start`, { deg: 40 })).play.before, -20);
  const cause = d1.counters[1].id;
  const d2 = await p.post(`/daily/${d0.no}/finish`, { deg: -5, pushId: cause });
  assert.equal(d2.play.after, -5);
  assert.equal(d2.result.people, 1);
  assert.equal(d2.result.average, 15);
  assert.equal(d2.result.before.reduce((a, b) => a + b), 1);
  assert.equal(d2.result.after[4], 1);
  assert.deepEqual([d2.result.top[0].id, d2.result.top[0].moved, d2.result.top[0].movers], [cause, 15, 1]);
  // 두 번 끝내도 한 번만 센다
  const d3 = await p.post(`/daily/${d0.no}/finish`, { deg: 45, pushId: cause });
  assert.deepEqual([d3.play.after, d3.result.people, d3.result.top[0].moved], [-5, 1, 15]);
  // 반대로 움직였으면 그 말의 공이 아니다
  const q = new Person();
  const e1 = await q.post(`/daily/${d0.no}/start`, { deg: -20 });
  const e2 = await q.post(`/daily/${d0.no}/finish`, { deg: -40, pushId: e1.counters[0].id });
  assert.equal(e2.result.people, 2);
  assert.equal(e2.result.top.length, 1);
  // 딱 반반이면 양쪽 말이 온다
  const r = await new Person().post(`/daily/${d0.no}/start`, { deg: 0 });
  assert.deepEqual([...new Set(r.counters.map((c) => c.side))].sort(), ['a', 'b']);
});

test('오늘의 고민: 없는 번호와 잘못된 기울기는 막는다', async () => {
  const p = new Person();
  const { today } = await p.get('/daily');
  await p.get(`/daily/${today + 1}`, 404);
  await p.get('/daily/0', 404);
  assert.equal((await p.get('/daily/1')).no, 1);
  await p.post('/daily/1/start', { deg: 'x' }, 400);
  assert.equal((await p.post('/daily/1/start', { deg: 999 })).play.before, 45);
});

test('고민 올리기: 빠진 것과 올리면 안 되는 글을 거른다', async () => {
  const p = new Person();
  const bad = async (part, want, code) => assert.equal((await p.post('/q', { ...base, ...part }, want)).error, code);
  await bad({ title: ' ' }, 400, 'title');
  await bad({ b: '' }, 400, 'option');
  await bad({ b: '그만둔다' }, 400, 'option');
  await bad({ detail: '연락은 010-1234-5678로' }, 422, 'contact');
  await bad({ detail: 'https://spam.example 여기' }, 422, 'contact');
  await bad({ title: '죽고 싶은데 어떡하지' }, 422, 'care');
  await bad({ title: '저 병신한테 말할까?' }, 422, 'abuse');
  await bad({ openTo: 'plaza' }, 401, 'login');
  await bad({ closesAt: Date.now() - 1000 }, 400, 'closes');
  assert.equal(p.cookie, '', '올리지 못했으면 손님 계정도 생기지 않는다');
  // 배고파 죽겠다 같은 말은 막지 않는다
  await p.post('/q', { ...base, title: '배고파 죽겠는데 야식 먹을까?', detail: '잠이나 자지 말까' });
  const { id } = await p.post('/q', { ...base, title: `  긴  제목${'가'.repeat(80)}`, deg: -300 });
  const q = await p.get(`/q/${id}`);
  assert.equal([...q.title].length, 50);
  assert.ok(q.title.startsWith('긴 제목'));
  assert.equal(q.deg, -45);
  assert.equal(q.openTo, 'link');
});

test('친구는 밀고, 움직이는 건 주인만 한다', async () => {
  const owner = new Person();
  const friend = new Person();
  const { id } = await owner.post('/q', base);
  const seen = await friend.get(`/q/${id}`);
  assert.equal(seen.mine, false);
  assert.equal('owner_id' in seen, false);
  for (const [path, data] of [['move', { deg: 40 }], ['decide', { side: 'a' }], ['reopen'], ['feel', { feel: 'good' }], ['counsel']])
    await friend.post(`/q/${id}/${path}`, data, 404);
  await friend.api('DELETE', `/q/${id}`, undefined, 404);
  await friend.api('PATCH', `/q/${id}`, { openTo: 'plaza' }, 404);
  await owner.post(`/q/${id}/push`, { side: 'a', body: '내가 민다' }, 409);

  await friend.post(`/q/${id}/push`, { side: 'x' }, 400);
  await friend.post(`/q/${id}/push`, { side: 'b' });
  await friend.post(`/q/${id}/push`, { side: 'b' }, 409);
  for (const t of ['하나, 구해 놓고 나와요', '둘, 석 달만 더 있어 봐요', '셋, 휴가부터 써 봐요']) await friend.post(`/q/${id}/push`, { side: 'b', body: t });
  await friend.post(`/q/${id}/push`, { side: 'b', body: '넷은 안 돼요' }, 409);
  const q = await owner.get(`/q/${id}`);
  assert.equal(q.pushes.length, 3);
  assert.deepEqual(q.silent, { a: 0, b: 1 });
  assert.equal((await owner.get('/me')).news, 4);

  // 그 말에 흔들린 만큼 친구에게 표시된다
  const said = q.pushes[1];
  const m1 = await owner.post(`/q/${id}/move`, { deg: 10, pushId: said.id });
  assert.deepEqual([m1.deg, m1.degStart, m1.moves.length, m1.moves[0].pushId], [10, -12, 1, said.id]);
  assert.equal(m1.pushes.find((p) => p.id === said.id).moved, 22);
  // 반대쪽으로 움직였으면 그 말 덕이 아니다
  const m2 = await owner.post(`/q/${id}/move`, { deg: 4, pushId: said.id });
  assert.equal(m2.moves[1].pushId, null);
  assert.equal(m2.pushes.find((p) => p.id === said.id).moved, 22);
  const mine = await friend.get('/mine');
  assert.deepEqual([mine.power, mine.movers], [22, 1]);
  assert.equal(mine.pushes.find((p) => p.id === said.id).fresh, true);
  await until(async () => (await friend.get('/me')).news === 0);

  // 정하기
  const done = await owner.post(`/q/${id}/decide`, { side: 'b' });
  assert.deepEqual([done.state, done.picked], ['decided', 'b']);
  assert.equal((await friend.get('/me')).news, 1);
  await new Person().post(`/q/${id}/push`, { side: 'a', body: '늦었지만 한마디' }, 409);
  await owner.post(`/q/${id}/move`, { deg: 0 }, 409);
  assert.equal((await owner.post(`/q/${id}/feel`, { feel: 'good' })).feel, 'good');
  const again = await owner.post(`/q/${id}/reopen`);
  assert.deepEqual([again.state, again.picked, again.feel], ['open', null, null]);
});

test('마감이 지나면 밀 수 없다', async () => {
  const owner = new Person();
  const { id } = await owner.post('/q', { ...base, closesAt: Date.now() + 3_600_000 });
  await new Person().post(`/q/${id}/push`, { side: 'a' });
  await s.db.prepare('UPDATE questions SET closes_at = ? WHERE id = ?').bind(Date.now() - 1000, id).run();
  assert.equal((await new Person().post(`/q/${id}/push`, { side: 'a' }, 409)).error, 'closed');
  await owner.post(`/q/${id}/move`, { deg: 5 });
});

test('가리기, 지우기, 신고', async () => {
  const owner = new Person();
  const friend = new Person();
  const other = new Person();
  const { id } = await owner.post('/q', base);
  const { id: pid } = await friend.post(`/q/${id}/push`, { side: 'a', body: '일단 저질러 봐요' });
  await other.post(`/p/${pid}/hide`, { hide: true }, 404);
  await other.api('DELETE', `/p/${pid}`, undefined, 404);
  assert.equal((await owner.post(`/p/${pid}/hide`, { hide: true })).pushes[0].hidden, true);
  assert.equal((await other.get(`/q/${id}`)).pushes.length, 0);
  await owner.post(`/p/${pid}/hide`, { hide: false });
  assert.equal((await other.get(`/q/${id}`)).pushes.length, 1);
  // 같은 사람이 여러 번 신고해도 한 번이다
  for (let i = 0; i < 3; i++) await other.post('/report', { kind: 'p', id: pid, reason: 'abuse' });
  assert.equal((await owner.get(`/q/${id}`)).pushes.length, 1);
  await new Person().post('/report', { kind: 'p', id: pid, reason: 'ad' });
  assert.equal((await other.get(`/q/${id}`)).pushes.length, 0);
  // 신고로 가려진 말을 고민 주인이 되살릴 수 없다
  await owner.post(`/p/${pid}/hide`, { hide: false });
  assert.equal((await other.get(`/q/${id}`)).pushes.length, 0);
  await other.post('/report', { kind: 'p', id: pid, reason: 'nope' }, 400);
  await other.post('/report', { kind: 'p', id: 'zzzz', reason: 'ad' }, 404);

  const { id: mine } = await friend.post(`/q/${id}/push`, { side: 'b', body: '한 달만 더 생각해요' });
  await friend.api('DELETE', `/p/${mine}`);
  assert.equal((await owner.get(`/q/${id}`)).pushes.length, 0);

  for (let i = 0; i < 3; i++) await new Person().post('/report', { kind: 'q', id, reason: 'danger' });
  await other.get(`/q/${id}`, 404);
  assert.equal((await owner.get(`/q/${id}`)).state, 'hidden');
  await owner.api('DELETE', `/q/${id}`);
  await owner.get(`/q/${id}`, 404);
});

test('광장: 로그인한 사람만 올리고, 문제 있는 글은 못 올린다', async () => {
  const p = await member();
  const { id } = await p.post('/q', { ...base, openTo: 'plaza' });
  const { id: secret } = await p.post('/q', { ...base, title: '링크로만 볼 고민' });
  const ids = (await new Person().get('/plaza')).items.map((q) => q.id);
  assert.ok(ids.includes(id));
  assert.ok(!ids.includes(secret));
  assert.equal((await p.post('/q', { ...base, title: '나쁜말 넣은 고민', openTo: 'plaza' }, 422)).error, 'abuse');
  await p.api('PATCH', `/q/${id}`, { openTo: 'link' });
  assert.ok(!(await new Person().get('/plaza')).items.some((q) => q.id === id));
  const guest = new Person();
  const { id: g } = await guest.post('/q', base);
  await guest.api('PATCH', `/q/${g}`, { openTo: 'plaza' }, 401);
  assert.equal((await new Person().get('/plaza')).past.length, Math.min(12, (await p.get('/daily')).today - 1));
});

test('오늘의 고민에 보탠 말은 확인을 거쳐야 남에게 보인다', async () => {
  const seen = async (id) => (await s.db.prepare('SELECT hidden FROM pushes WHERE id = ?').bind(id).first()).hidden;
  const a = new Person();
  await a.post('/daily/2/start', { deg: 10 });
  await a.post('/daily/2/finish', { deg: 10 });
  await a.post('/q/d2/push', { side: 'a', body: ' ' }, 400);
  const ok = await a.post('/q/d2/push', { side: 'a', body: '숙소만 정하고 떠나도 괜찮았어요' });
  await until(async () => (await seen(ok.id)) === 0);
  const bad = await new Person().post('/q/d2/push', { side: 'a', body: '이건 나쁜말 이에요' });
  await until(async () => (await seen(bad.id)) === 3);
  const b = new Person();
  const wait = await b.post('/q/d2/push', { side: 'a', body: '검수실패 상황의 한마디' });
  await b.post('/daily/2/start', { deg: 10 });
  const d = await b.post('/daily/2/finish', { deg: 10 });
  assert.equal(d.result.myPush.waiting, true);
  assert.equal(await seen(wait.id), 4);
  // 다른 사람에게는 확인된 말만 간다
  for (let i = 0; i < 6; i++) {
    const got = (await new Person().post('/daily/2/start', { deg: 20 })).counters.map((c) => c.id);
    assert.ok(!got.includes(bad.id) && !got.includes(wait.id));
  }
});

test('AI 변호인은 반대편에서 두 번까지 말한다', async () => {
  const p = new Person();
  const { id } = await p.post('/q', base);
  const q = await p.post(`/q/${id}/counsel`);
  assert.equal(q.pushes.length, 2);
  assert.ok(q.pushes.every((x) => x.source === 'ai' && x.side === 'b' && x.nick === 'AI 변호인'));
  assert.ok(q.pushes.some((x) => x.body.startsWith('일요일 저녁')), '번호는 떼고 싣는다');
  assert.ok(!q.pushes.some((x) => /엉뚱한|감자/.test(x.body)), '다른 편을 드는 말은 버린다');
  assert.equal(q.counselsLeft, 1);
  await p.post(`/q/${id}/counsel`);
  await p.post(`/q/${id}/counsel`, {}, 409);
  const { id: down } = await p.post('/q', { ...base, title: 'AI없음 상황의 고민' });
  assert.equal((await p.post(`/q/${down}/counsel`, {}, 503)).error, 'ai');
  assert.equal((await p.get(`/q/${down}`)).counselsLeft, 2, '실패하면 횟수가 줄지 않는다');
});

test('가입, 로그아웃, 로그인', async () => {
  const p = new Person();
  const { id } = await p.post('/q', base);
  const guest = await p.get('/me');
  assert.equal(guest.role, 'guest');
  const old = p.cookie;
  const pw = { handle: 'joiner', key: key('secret'), recovery: key('code') };
  await p.post('/signup', { ...pw, handle: 'ab' }, 400);
  await p.post('/signup', { ...pw, handle: 'admin' }, 409);
  await p.post('/signup', { ...pw, key: 'short' }, 400);
  const me = await p.post('/signup', { ...pw, handle: 'Joiner' });
  assert.deepEqual([me.id, me.handle, me.role], [guest.id, 'joiner', 'member']);
  assert.notEqual(p.cookie, old, '가입하면 쿠키가 바뀐다');
  const stale = new Person();
  stale.cookie = old;
  assert.equal(await stale.get('/me'), null, '예전 쿠키는 못 쓴다');
  assert.equal((await p.get(`/q/${id}`)).mine, true, '손님 때 올린 고민을 이어받는다');
  assert.equal((await new Person().post('/signup', pw, 409)).error, 'taken');

  await p.post('/logout');
  assert.equal(p.cookie, '');
  assert.equal(await p.get('/me'), null);
  await p.post('/login', { handle: 'joiner', key: key('wrong') }, 401);
  await p.post('/login', { handle: 'nobody_here', key: key('secret') }, 401);
  // 손님으로 남긴 것이 로그인한 계정으로 합쳐진다
  const { id: later } = await p.post('/q', { ...base, title: '로그인 전에 올린 고민' });
  await p.post('/daily/3/start', { deg: 5 });
  await p.post('/daily/3/finish', { deg: 5 });
  await p.post('/login', { handle: 'JOINER', key: key('secret') });
  const mine = await p.get('/mine');
  assert.deepEqual(mine.questions.map((q) => q.id).sort(), [id, later].sort());
  assert.equal(mine.plays, 1);
  // 비밀번호 확인값이 그대로 저장되지 않는다
  const row = await s.db.prepare("SELECT pw, recovery FROM users WHERE handle = 'joiner'").first();
  assert.ok(!row.pw.includes('secret') && /^[0-9a-f]{64}$/.test(row.pw) && row.pw !== row.recovery);
});

test('비밀번호 바꾸기, 복구 코드, 탈퇴', async () => {
  const p = await member('keeper');
  const phone = new Person();
  await phone.post('/login', { handle: 'keeper', key: key('pw-keeper') });
  await p.post('/password', { key: key('nope'), nextKey: key('new') }, 401);
  await p.post('/password', { key: key('pw-keeper'), nextKey: key('new') });
  assert.equal(await phone.get('/me'), null, '다른 기기는 로그아웃된다');
  assert.equal((await p.get('/me')).handle, 'keeper');

  const lost = new Person();
  const body = { handle: 'keeper', recovery: key('rc-keeper'), key: key('third'), nextRecovery: key('rc2') };
  await lost.post('/recover', { ...body, recovery: key('guess') }, 401);
  assert.equal((await lost.post('/recover', body)).handle, 'keeper');
  assert.equal(await p.get('/me'), null);
  await new Person().post('/recover', body, 401); // 쓴 코드는 다시 못 쓴다
  await new Person().post('/login', { handle: 'keeper', key: key('new') }, 401);
  await lost.post('/recovery', { key: key('third'), nextRecovery: key('rc3') });

  const { id } = await lost.post('/q', base);
  const friend = new Person();
  const { id: fq } = await friend.post('/q', base);
  await friend.post(`/q/${id}/push`, { side: 'a', body: '친구가 민 한마디' });
  await lost.post(`/q/${fq}/push`, { side: 'a', body: '떠날 사람의 한마디' });
  await lost.api('DELETE', '/me', { key: key('wrong') }, 401);
  await lost.api('DELETE', '/me', { key: key('third') });
  assert.equal(lost.cookie, '');
  await friend.get(`/q/${id}`, 404);
  assert.equal((await friend.get(`/q/${fq}`)).pushes.length, 0);
  assert.equal((await friend.get('/mine')).questions[0].pushes, 0);
  await new Person().post('/login', { handle: 'keeper', key: key('third') }, 401);
  // 손님도 기록을 모두 지울 수 있다
  await friend.api('DELETE', '/me', {});
  await new Person().get(`/q/${fq}`, 404);
});

test('별명', async () => {
  const p = new Person();
  assert.equal((await p.api('PATCH', '/me', { nick: '  새  별명 ' })).nick, '새 별명');
  await p.api('PATCH', '/me', { nick: '가' }, 400);
  await p.api('PATCH', '/me', { nick: 'SwayMe' }, 409);
  await p.api('PATCH', '/me', { nick: '운영자 김' }, 409);
});

test('도배를 막는다', async () => {
  const p = new Person();
  for (let i = 0; i < 6; i++) await p.post('/letter', { body: `문의합니다 ${i}` });
  assert.equal((await p.post('/letter', { body: '일곱 번째 문의' }, 429)).error, 'slow');
  await new Person().post('/letter', { body: '다른 사람은 괜찮아요' });
  await member('target');
  const t = new Person();
  for (let i = 0; i < 20; i++) await t.post('/login', { handle: 'target', key: key(`guess${i}`) }, 401);
  await t.post('/login', { handle: 'target', key: key('pw-target') }, 429);
});

test('다른 사이트에서 보낸 요청과 이상한 요청을 막는다', async () => {
  const p = await member();
  const bad = await p.send('POST', '/api/q', base, { origin: 'https://evil.example' });
  assert.equal(bad.status, 403);
  assert.equal((await p.send('POST', '/api/logout', {}, { 'sec-fetch-site': 'cross-site' })).status, 403);
  assert.equal((await p.send('POST', '/api/q', base, { origin: s.url })).status, 200);
  await p.api('PUT', '/q', {}, 405);
  await p.get('/nothing', 404);
  const res = await fetch(`${s.url}/api/q`, { method: 'POST', headers: { 'content-type': 'application/json', cookie: p.cookie }, body: '{broken' });
  assert.equal(res.status, 400);
  assert.equal((await p.send('GET', '/data/daily.json')).status, 404, '앞으로 나올 고민은 볼 수 없다');
});

test('공유 미리보기와 화면 머리말', async () => {
  const p = new Person();
  const evil = '</script><script>alert(1)</script>';
  const { id } = await p.post('/q', { ...base, title: `${evil}"할까`, detail: evil, deg: 20 });
  const res = await new Person().send('GET', `/q/${id}`);
  const html = await res.text();
  // 따옴표로 감싼 속성 안에 있는 글은 코드가 될 수 없다. 그 바깥에 새어 나왔는지 본다
  const outside = html.replace(/<title>.*?<\/title>/, '').replace(/"[^"]*"/g, '""');
  assert.ok(!outside.includes('<script>alert'), '글이 코드로 실행되지 않는다');
  assert.ok(!/<title>[^<]*<script/.test(html));
  assert.match(html, /content="[^"]*&quot;할까"/);
  assert.match(html, /<meta property="og:image" content="http[^"]+\/og\/tilt-b18\.png"/);
  assert.match(html, /‘버틴다’ 쪽으로 20° 기울었어요/);
  assert.match(html, /<meta name="robots" content="noindex"/);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  const boot = JSON.parse(/<script id="boot" type="application\/json">(.*?)<\/script>/s.exec(html)[1]);
  assert.equal(boot.data.detail, evil);
  assert.equal(boot.me, null);
  await p.post(`/q/${id}/decide`, { side: 'a' });
  assert.match(await (await p.send('GET', `/q/${id}`)).text(), /og\/picked-a\.png/);

  assert.equal((await p.send('GET', '/q/doesNotExist')).status, 404);
  assert.equal((await p.send('GET', '/no-such-page')).status, 404);
  assert.match(await (await p.send('GET', '/')).text(), /content="index, follow"/);
  assert.match(await (await p.send('GET', '/robots.txt')).text(), /Sitemap: http/);
  assert.match(await (await p.send('GET', '/sitemap.xml')).text(), /\/d\/1</);
});

test('운영 화면은 운영자에게만 열린다', async () => {
  const p = await member('boss_test');
  await p.get('/admin', 404);
  await p.post('/admin', { target: 'q:x', act: 'delete' }, 404);
  await s.db.prepare("UPDATE users SET role = 'admin' WHERE handle = 'boss_test'").run();
  const owner = new Person();
  const { id } = await owner.post('/q', { ...base, title: '신고당할 고민' });
  const { id: pid } = await new Person().post(`/q/${id}/push`, { side: 'a', body: '신고당할 한마디' });
  for (const who of [new Person(), new Person()]) await who.post('/report', { kind: 'p', id: pid, reason: 'abuse' });
  await new Person().post('/letter', { body: '잘 쓰고 있어요', replyTo: 'someone@example.com' });
  const o = await p.get('/admin');
  assert.equal(o.reports.find((r) => r.target === `p:${pid}`).n, 2);
  assert.equal(o.letters[0].reply_to, 'someone@example.com');
  assert.ok(o.stats.asks1 > 0);
  assert.ok(o.rates.play_done > 0 && o.rates.play_all >= o.rates.play_done && o.rates.ask_all >= o.rates.ask_pushed);
  // 문제없다고 하면 다시 보이고, 신고 목록에서 빠진다
  const o2 = await p.post('/admin', { target: `p:${pid}`, act: 'keep' });
  assert.ok(!o2.reports.some((r) => r.target === `p:${pid}`));
  assert.equal((await owner.get(`/q/${id}`)).pushes.length, 1);
  await p.post('/admin', { target: `q:${id}`, act: 'hide' });
  await new Person().get(`/q/${id}`, 404);
  await p.post('/admin', { target: `q:${id}`, act: 'keep' });
  assert.equal((await new Person().get(`/q/${id}`)).state, 'open');
  await p.post('/admin', { target: `q:${id}`, act: 'delete' });
  await owner.get(`/q/${id}`, 404);
  await p.post('/admin', { target: `l:${o.letters[0].id}`, act: 'keep' });
});
