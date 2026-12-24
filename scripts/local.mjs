// 내 컴퓨터에서 dist를 실제 Cloudflare 런타임(workerd)으로 띄운다. AI는 정해진 말을 돌려주는 가짜를 쓴다.
// 쓰는 법: npm run dev  (주소 http://localhost:8788)
import fs from 'node:fs';
import path from 'node:path';
import { Miniflare, Response } from 'miniflare';

const root = path.join(import.meta.dirname, '..');
const dist = path.join(root, 'dist');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json',
};

const FAKE_AI = `
import { WorkerEntrypoint } from 'cloudflare:workers';
export class FakeAI extends WorkerEntrypoint {
  run(model, input) {
    const user = input.messages.at(-1).content;
    const said = (content) => ({ choices: [{ message: { content } }] });
    if (user.startsWith('고민:')) return said('1 B\\n2 A\\n3. B\\n4 X');
    if (user.startsWith('<글>')) {
      if (user.includes('검수실패')) throw new Error('fake AI is down');
      return said(user.includes('나쁜말') ? 'BAD' : 'OK');
    }
    if (user.includes('AI없음')) throw new Error('fake AI is down');
    return said('1. 일요일 저녁에 한숨부터 나온 게 벌써 몇 주째인지 세어 봐요.\\n- 이건 엉뚱한 쪽을 편드는 말이에요.\\n3. "석 달 뒤의 나도 같은 고민을 할까?" 이 질문에 답이 있어요.\\n4) 뜻이 통하지 않는 말이에요 감자.');
  }
}
export default { fetch: () => new Response(null, { status: 404 }) };`;

const worker = (name, contents, env = {}) => ({
  config: {
    name,
    compatibilityDate: '2026-12-17',
    manifest: { mainModule: 'worker.js', modules: { 'worker.js': { type: 'esm', contents } } },
    env,
  },
});

export async function serve({ port = 0, persist } = {}) {
  const mf = new Miniflare({
    port,
    host: '127.0.0.1',
    cf: false,
    logRequests: false,
    ...(persist ? { resourcePersistencePath: persist } : {}),
    workers: [
      worker('swayme', fs.readFileSync(path.join(dist, '_worker.js'), 'utf8'), {
        DB: { type: 'd1', id: 'swayme-local' },
        PEPPER: { type: 'text', value: 'local-dev-pepper-not-a-secret' },
        AI: { type: 'worker', worker: 'fake-ai', exportName: 'FakeAI' },
        ASSETS: {
          type: 'fetcher',
          handler(req) {
            const url = new URL(req.url);
            const file = path.join(dist, url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname));
            if (!file.startsWith(dist + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return new Response('Not found', { status: 404 });
            return new Response(fs.readFileSync(file), { headers: { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' } });
          },
        },
      }),
      worker('fake-ai', FAKE_AI),
    ],
  });
  const url = await mf.ready;
  const db = await mf.getD1Database('DB', 'swayme');
  const made = await db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'users'").first();
  if (!made) {
    for (const f of fs.readdirSync(path.join(root, 'migrations')).sort()) {
      const sql = fs.readFileSync(path.join(root, 'migrations', f), 'utf8').replace(/--.*$/gm, '');
      await db.batch(sql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => db.prepare(s)));
    }
  }
  return { url: url.origin.replace('127.0.0.1', 'localhost'), db, stop: () => mf.dispose() };
}

if (process.argv[1] === import.meta.filename) {
  const s = await serve({ port: Number(process.env.PORT) || 8788, persist: path.join(root, '.wrangler/local') });
  console.log(`SwayMe 로컬 서버: ${s.url}`);
}
