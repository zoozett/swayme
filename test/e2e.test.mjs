// 진짜 브라우저로 처음부터 끝까지 써 본다: npm run test:e2e  (Playwright가 설치된 곳에서)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { serve } from '../scripts/local.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

let s;
let browser;
before(async () => {
  [s, browser] = await Promise.all([serve(), chromium.launch()]);
});
after(async () => {
  await browser.close();
  await s.stop();
});

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
const DESK = { viewport: { width: 1280, height: 800 } };
async function visit(path, opts = PHONE) {
  const ctx = await browser.newContext({ locale: 'ko-KR', timezoneId: 'Asia/Seoul', bypassCSP: !!opts.axe, ...opts });
  const p = await ctx.newPage();
  p.setDefaultTimeout(7000);
  p.problems = [];
  p.on('pageerror', (e) => p.problems.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !/status of 4\d\d/.test(m.text()) && p.problems.push(m.text()));
  p.on('dialog', (d) => p.problems.push(`dialog: ${d.message()}`) && d.dismiss());
  await p.goto(s.url + path);
  return p;
}
const click = (p, name) => p.getByRole('button', { name }).first().click();
const slide = (p, deg) => p.locator('.play-stage .scene-range').fill(String(deg));
const h2 = (p, text) => p.getByRole('heading', { name: text }).first().waitFor();

test('오늘의 고민을 손으로 끌어서 끝까지', async () => {
  const p = await visit('/');
  await h2(p, /연휴|\?/);
  const box = await p.locator('.play-stage .scene').boundingBox();
  const y = box.y + box.height / 2;
  const mid = box.x + box.width / 2;
  await p.mouse.move(mid, y);
  await p.mouse.down();
  await p.mouse.move(mid - 75, y, { steps: 6 });
  await p.mouse.up();
  const first = Number(await p.locator('.play-stage .scene-range').inputValue());
  assert.ok(first < -10, `왼쪽으로 끌면 왼쪽으로 기운다: ${first}`);
  await click(p, '이만큼 기울었어요');
  await p.locator('.bub').nth(2).waitFor();
  assert.equal(await p.locator('.bub label').count(), 0, '아직 안 움직였으면 고를 수 없다');
  await slide(p, 8);
  await p.locator('.bub label').first().click();
  await p.getByText('이 말에 흔들렸군요').waitFor();
  await click(p, '이만큼 움직였어요');
  await h2(p, new RegExp(`${8 - first}° 흔들려 넘어갔어요`));
  await p.getByPlaceholder(/겪은 일/).fill('막상 만나면 귤 까먹다가 웃고 와요');
  await click(p, '한마디 보태기');
  await p.getByText('내가 보탠 한마디').waitFor();
  await p.reload();
  await h2(p, /흔들려 넘어갔어요/);
  assert.deepEqual(p.problems, []);
});

test('고민을 올리고, 친구가 밀고, 흔들리고, 정한다', async () => {
  const owner = await visit('/new?q=이사 갈까%3F&a=이사한다&b=그냥 산다');
  assert.equal(await owner.locator('#a').inputValue(), '이사한다', '링크로 넘어온 내용이 채워진다');
  await owner.fill('#q', '월세가 올랐는데 이사할까?');
  await slide(owner, -20);
  await click(owner, '고민 세우기');
  await owner.waitForURL(/\/q\/\w+$/);
  await h2(owner, '아직 아무도 안 밀었어요');

  const friend = await visit(new URL(owner.url()).pathname);
  await friend.getByText('쪽으로 20°').first().waitFor();
  await friend.locator('.pick label').nth(1).click();
  await click(friend, '말없이 밀기');
  await h2(friend, '밀었어요!');
  await click(friend, '한마디 더 하기');
  await friend.locator('.pick label').nth(1).click();
  await friend.locator('.say textarea').fill('이사 비용이면 오른 월세 열 달 치예요');
  await click(friend, '이 말로 밀기');
  await friend.locator('.bub', { hasText: '열 달 치' }).waitFor();

  await owner.reload();
  await owner.locator('.bub', { hasText: '열 달 치' }).waitFor();
  await owner.getByText('말없이 밀고 간 사람은').waitFor();
  await click(owner, 'AI 변호인 부르기');
  await owner.locator('.bub').nth(2).waitFor();
  await slide(owner, 15);
  await owner.locator('.bub label', { hasText: '열 달 치' }).click();
  await click(owner, '이 말에 흔들렸어요');
  await owner.getByText('35° 움직임').waitFor();
  await click(owner, '이제 정할래요');
  await owner.locator('.choice.b').click();
  await h2(owner, '‘그냥 산다’ 쪽으로 섰어요');
  await owner.getByText('35° 흔들리고 나서 정했어요').waitFor();

  await friend.goto(`${s.url}/mine`);
  await friend.getByText('내가 민 쪽으로 정했어요.').first().waitFor();
  await friend.getByText('1명이 내 말에 흔들렸어요.').waitFor();
  const save = owner.waitForEvent('download');
  await owner.evaluate(() => delete Navigator.prototype.canShare);
  await click(owner, '그림으로 저장');
  assert.equal((await save).suggestedFilename(), 'swayme.png');
  assert.deepEqual([...owner.problems, ...friend.problems], []);
});

test('가입하고, 복구 코드로 비밀번호를 되찾는다', async () => {
  const p = await visit('/join?next=/plaza', DESK);
  await p.fill('[name=username]', 'e2e_user');
  await p.fill('[name=password]', '첫번째 비밀번호');
  await p.locator('.check input').check();
  await click(p, '가입하기');
  const code = await p.locator('.code').textContent();
  assert.match(code, /^([A-Z2-9]{4}-){3}[A-Z2-9]{4}$/);
  await p.locator('.check input').check();
  await click(p, '계속하기');
  await p.waitForURL('**/plaza');

  const fresh = await visit('/', DESK);
  await fresh.getByRole('link', { name: '로그인' }).click();
  await h2(fresh, '로그인');

  const q = await visit('/login?next=//evil.example', DESK);
  await q.fill('[name=username]', 'e2e_user');
  await q.fill('[name=password]', '틀린 비밀번호');
  await click(q, '로그인');
  await q.getByText('아이디나 비밀번호가 맞지 않아요.').waitFor();
  await q.getByRole('link', { name: '비밀번호를 잊었어요' }).click();
  await q.fill('[name=username]', 'e2e_user');
  await q.getByPlaceholder('ABCD-EFGH').fill(code.toLowerCase().replaceAll('-', ' '));
  await q.fill('[name=password]', '두번째 비밀번호');
  await click(q, '새 비밀번호로 바꾸기');
  await h2(q, '비밀번호를 바꿨어요');
  assert.notEqual(await q.locator('.code').textContent(), code);
  await q.locator('.check input').check();
  await click(q, '계속하기');
  await q.waitForURL('**/mine'); // 바깥 주소로는 보내지 않는다
  await click(q, '로그아웃');
  await q.waitForURL(`${s.url}/`);
  await q.goto(`${s.url}/login`);
  await q.fill('[name=username]', 'e2e_user');
  await q.fill('[name=password]', '두번째 비밀번호');
  await click(q, '로그인');
  await q.waitForURL('**/mine');
  assert.deepEqual([...p.problems, ...q.problems], []);
});

test('키보드만으로 오늘의 고민을 끝낸다', async () => {
  const p = await visit('/d/3', DESK);
  await p.locator('.play-stage .scene-range').focus();
  for (let i = 0; i < 6; i++) await p.keyboard.press('ArrowRight');
  assert.match(await p.locator('.play-stage .scene-range').getAttribute('aria-valuetext'), /쪽으로 6도/);
  await p.keyboard.press('Tab');
  await p.keyboard.press('Enter');
  await p.locator('.bub').first().waitFor();
  await p.locator('.bar .btn').focus();
  await p.keyboard.press('Enter');
  await h2(p, '꿈쩍도 안 했어요');
  assert.deepEqual(p.problems, []);
});

test('힘든 마음이 보이면 도움받을 곳을 알려 준다', async () => {
  const p = await visit('/new');
  await p.fill('#q', '요즘 너무 죽고 싶은데');
  await p.fill('#a', '말한다');
  await p.fill('#b', '참는다');
  await click(p, '고민 세우기');
  await p.getByRole('link', { name: /109/ }).waitFor();
  assert.equal(await p.getByRole('link', { name: /109/ }).getAttribute('href'), 'tel:109');
});

test('글에 넣은 코드는 실행되지 않는다', async () => {
  const p = await visit('/new');
  const { id } = await p.evaluate(async () => {
    const evil = '</script><img src=x onerror=alert(1)>';
    const r = await fetch('/api/q', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: evil, a: '<b>a', b: '"b', detail: evil }) });
    return r.json();
  });
  await p.goto(`${s.url}/q/${id}`);
  await p.getByRole('heading', { name: '</script><img src=x' }).waitFor();
  await p.waitForTimeout(200);
  assert.deepEqual(p.problems, []);
});

test('접근성 검사에 걸리는 것이 없다', async () => {
  const seen = [];
  const run = async (path, opts, prepare) => {
    const p = await visit(path, { ...opts, axe: true, reducedMotion: 'reduce' });
    await p.locator('h1, textarea.ask').first().waitFor();
    await prepare?.(p);
    await p.waitForTimeout(250);
    await p.addScriptTag({ content: axe });
    const { violations } = await p.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
    for (const v of violations) seen.push(`${path}: ${v.id} ${v.nodes.slice(0, 3).map((n) => `${n.target.join(' ')} ${n.any[0]?.message ?? ''}`).join(' | ')}`);
    await p.context().close();
  };
  await Promise.all([
    run('/', PHONE),
    run('/', DESK, async (p) => {
      await slide(p, -20);
      await click(p, '이만큼 기울었어요');
      await p.locator('.bub').first().waitFor();
      await slide(p, 5);
    }),
    run('/new', PHONE),
    run('/plaza', PHONE),
    run('/join', DESK),
    run('/contact', PHONE),
    run('/privacy', PHONE),
    run('/mine', PHONE),
  ]);
  assert.deepEqual(seen, []);
});

test('작은 화면에서 옆으로 넘치지 않는다', async () => {
  const long = { title: '가나다라마바사아자차카타파하 가나다라마바사아자차카타파하 가나다라마바사아자차', a: '가나다라마바사아자차카타', b: 'WWWWWWWWWWWW', detail: 'x'.repeat(200) };
  const p = await visit('/', { ...PHONE, viewport: { width: 320, height: 568 } });
  const { id } = await p.evaluate(async (d) => (await fetch('/api/q', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) })).json(), long);
  for (const path of ['/', '/new', `/q/${id}`, '/plaza', '/mine', '/join', '/about', '/privacy', '/contact']) {
    await p.goto(s.url + path);
    await p.locator('h1, textarea.ask').first().waitFor();
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${path}에서 ${over}px 넘침`);
  }
});
