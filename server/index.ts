import { act, overview } from './admin.ts';
import { changePassword, changeRecovery, leave, letter, login, logout, mine, recover, rename, signup, whoami } from './account.ts';
import { Oops, readViewer, sweep, type Ctx, type Env } from './core.ts';
import { finishDaily, getDaily, pastDailies, startDaily } from './daily.ts';
import { page } from './pages.ts';
import {
  ask, callCounsel, decide, feel, getQuestion, hidePush, move, plaza, push, removePush, removeQuestion, reopen, report, setOpenTo,
} from './questions.ts';

type Run = (c: Ctx, id: string) => Promise<unknown>;
const Q = '/api/q/(\\w{2,20})'; // 오늘의 고민은 d1처럼 짧다
const P = '/api/p/(\\w{4,20})';
const D = '/api/daily/(\\d{1,5})';

const routes: [method: string, path: RegExp, run: Run][] = (
  [
    ['GET', '/api/me', (c) => whoami(c)],
    ['GET', '/api/mine', (c) => mine(c)],
    ['PATCH', '/api/me', (c) => rename(c)],
    ['DELETE', '/api/me', (c) => leave(c)],
    ['POST', '/api/signup', (c) => signup(c)],
    ['POST', '/api/login', (c) => login(c)],
    ['POST', '/api/logout', (c) => logout(c)],
    ['POST', '/api/recover', (c) => recover(c)],
    ['POST', '/api/password', (c) => changePassword(c)],
    ['POST', '/api/recovery', (c) => changeRecovery(c)],
    ['GET', '/api/daily', (c) => getDaily(c, null)],
    ['GET', D, getDaily],
    ['POST', `${D}/start`, startDaily],
    ['POST', `${D}/finish`, finishDaily],
    ['GET', '/api/plaza', async (c) => {
      const before = Number(c.url.searchParams.get('before')) || c.now + 1;
      const [list, past] = await Promise.all([plaza(c, before), c.url.searchParams.has('before') ? [] : pastDailies(c)]);
      return { ...list, past };
    }],
    ['POST', '/api/q', (c) => ask(c)],
    ['GET', Q, getQuestion],
    ['PATCH', Q, setOpenTo],
    ['DELETE', Q, removeQuestion],
    ['POST', `${Q}/push`, push],
    ['POST', `${Q}/move`, move],
    ['POST', `${Q}/decide`, decide],
    ['POST', `${Q}/reopen`, reopen],
    ['POST', `${Q}/feel`, feel],
    ['POST', `${Q}/counsel`, callCounsel],
    ['POST', `${P}/hide`, hidePush],
    ['DELETE', P, removePush],
    ['POST', '/api/report', (c) => report(c)],
    ['POST', '/api/letter', (c) => letter(c)],
    ['GET', '/api/admin', (c) => overview(c)],
    ['POST', '/api/admin', (c) => act(c)],
  ] as [string, string, Run][]
).map(([m, p, run]) => [m, new RegExp(`^${p}$`), run]);

const json = (c: Ctx, data: unknown, status = 200) => {
  const h = new Headers({ 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
  if (c.cookie) h.append('set-cookie', c.cookie);
  return new Response(JSON.stringify(data), { status, headers: h });
};

async function api(c: Ctx) {
  try {
    if (c.req.method !== 'GET') {
      // 다른 사이트에서 몰래 보내는 요청을 막는다
      const from = c.req.headers.get('origin');
      if ((from && new URL(from).host !== c.url.host) || c.req.headers.get('sec-fetch-site') === 'cross-site')
        throw new Oops(403, 'origin', '다른 사이트에서는 할 수 없어요.');
    }
    let known = false;
    for (const [method, path, run] of routes) {
      const m = path.exec(c.url.pathname);
      if (!m) continue;
      known = true;
      if (method !== c.req.method) continue;
      c.viewer = await readViewer(c);
      const data = await run(c, m[1] ?? '');
      return json(c, data);
    }
    throw known ? new Oops(405, 'method', '할 수 없는 요청이에요.') : new Oops(404, 'gone', '없는 주소예요.');
  } catch (e) {
    c.cookie = null; // 저장하지 못한 손님의 쿠키는 보내지 않는다
    if (e instanceof Oops) return json(c, { error: e.code, message: e.message }, e.status);
    console.error(JSON.stringify({ at: 'api', method: c.req.method, path: c.url.pathname, error: String(e), stack: (e as Error)?.stack }));
    return json(c, { error: 'server', message: '서버에 문제가 생겼어요. 잠시 뒤에 다시 해 주세요.' }, 500);
  }
}

export default {
  async fetch(req, env, ctx) {
    const c: Ctx = {
      req,
      env,
      url: new URL(req.url),
      now: Date.now(),
      wait: (p) => ctx.waitUntil(p.catch((e: unknown) => console.error(JSON.stringify({ at: 'background', error: String(e) })))),
      viewer: null,
      cookie: null,
    };
    if (c.url.pathname.startsWith('/api/')) {
      if (req.method === 'POST' && crypto.getRandomValues(new Uint8Array(1))[0] === 0) c.wait(sweep(c));
      return api(c);
    }
    return page(c);
  },
} satisfies ExportedHandler<Env>;
