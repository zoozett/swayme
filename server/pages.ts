// 화면(HTML)을 내보낼 때 주소에 맞는 제목, 공유 미리보기, 첫 자료를 넣어 준다

import { MAX_DEG, type Daily, type Question } from '../shared/rules.ts';
import { whoami } from './account.ts';
import { Oops, readViewer, type Ctx } from './core.ts';
import { getDaily, todayNo } from './daily.ts';
import { getQuestion } from './questions.ts';

interface Head {
  title: string;
  desc: string;
  image: string;
  index: boolean;
}

const HOME: Head = {
  title: 'SwayMe - 나 좀 설득해 줘',
  desc: '스웨이미는 고민을 오뚝이로 세워 두면 친구들이 한마디로 밀어 주는 곳이에요. 얼마나 흔들렸는지 보고, 정하는 건 나.',
  image: '/og/home.png',
  index: true,
};
const TITLES: Record<string, string> = {
  '/new': '고민 올리기',
  '/plaza': '광장',
  '/mine': '내 기록',
  '/login': '로그인',
  '/join': '가입하기',
  '/recover': '비밀번호 찾기',
  '/about': 'SwayMe는 이런 곳이에요',
  '/terms': '이용약관',
  '/privacy': '개인정보 처리방침',
  '/contact': '문의하기',
  '/admin': '운영',
};
const PUBLIC = new Set(['/', '/plaza', '/about', '/terms', '/privacy', '/contact', '/new']);

/** 기울기에 맞는 미리보기 그림. 9도 간격으로 미리 그려 둔 11장 중 하나 */
const tiltImage = (deg: number) => {
  const n = Math.round(deg / 9) * 9;
  return `/og/tilt-${n < 0 ? 'a' : n > 0 ? 'b' : ''}${Math.min(MAX_DEG, Math.abs(n))}.png`;
};

function headOf(q: Question): Head {
  const n = Math.abs(q.deg);
  const lean = q.deg === 0 ? '지금 딱 반반이에요.' : `지금 ‘${q.deg < 0 ? q.a : q.b}’ 쪽으로 ${n}° 기울었어요.`;
  return {
    title: q.title,
    desc: q.state === 'decided' ? `‘${q.picked === 'a' ? q.a : q.b}’ 쪽으로 정했어요. 어떤 말에 흔들렸는지 보세요.` : `${lean} 한마디로 밀어 주세요.`,
    image: q.state === 'decided' ? `/og/picked-${q.picked}.png` : tiltImage(q.deg),
    index: q.openTo === 'plaza',
  };
}

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ');

function sitemap(c: Ctx) {
  const last = todayNo(c.now);
  const paths = ['/', '/plaza', '/about', '/new', ...Array.from({ length: Math.min(200, last - 1) }, (_, i) => `/d/${last - 1 - i}`)];
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${paths
      .map((p) => `<url><loc>${c.url.origin}${p}</loc></url>`)
      .join('')}</urlset>`,
    { headers: { 'content-type': 'application/xml', 'cache-control': 'public, max-age=3600' } },
  );
}

export async function page(c: Ctx): Promise<Response> {
  const path = c.url.pathname.replace(/(.)\/+$/, '$1');
  if (path.startsWith('/data/')) return new Response('Not found', { status: 404 });
  if (path === '/favicon.ico') return c.env.ASSETS.fetch(new URL('/icons/icon-32.png', c.url));
  if (path === '/robots.txt')
    return new Response(`User-agent: *\nDisallow: /api/\nSitemap: ${c.url.origin}/sitemap.xml\n`, { headers: { 'content-type': 'text/plain' } });
  if (path === '/sitemap.xml') return sitemap(c);
  const q = /^\/q\/(\w{4,20})$/.exec(path);
  const d = /^\/d\/(\d{1,5})$/.exec(path);
  const known = path === '/' || path in TITLES || q || d;
  if (!known && /\.\w{2,12}$/.test(path)) return c.env.ASSETS.fetch(c.req);
  if (c.req.method !== 'GET' && c.req.method !== 'HEAD') return new Response('Method not allowed', { status: 405 });

  let status = known ? 200 : 404;
  let head = HOME;
  const boot: Record<string, unknown> = {};
  try {
    c.viewer = await readViewer(c);
    const [me, data] = await Promise.all([
      whoami(c),
      path === '/' ? getDaily(c, null) : d ? getDaily(c, d[1]!) : q ? getQuestion(c, q[1]!) : null,
    ]);
    boot.me = me;
    if (data) boot.data = data;
    if (q && data) head = headOf(data as Question);
    else if (d && data) head = { ...HOME, title: (data as Daily).title, desc: `${(data as Daily).a}, 아니면 ${(data as Daily).b}? 오뚝이를 기울여 보세요.` };
    else if (path in TITLES) head = { ...HOME, title: `${TITLES[path]} - SwayMe`, index: PUBLIC.has(path) };
    else if (!known) head = { ...HOME, title: '없는 페이지예요 - SwayMe', index: false };
  } catch (e) {
    if (e instanceof Oops) {
      status = e.status;
      boot.error = { code: e.code, message: e.message };
      head = { ...HOME, title: 'SwayMe', index: false };
    } else {
      // 자료를 못 읽어도 화면은 띄우고, 화면이 다시 불러오게 한다
      console.error(JSON.stringify({ at: 'page', path, error: String(e), stack: (e as Error)?.stack }));
    }
  }

  const shell = await c.env.ASSETS.fetch(new URL('/', c.url));
  const origin = c.url.origin;
  const set = (name: string, value: string) => ({ element: (el: Element) => void el.setAttribute(name, value) });
  const res = new HTMLRewriter()
    .on('title', { element: (el) => void el.setInnerContent(head.title) })
    .on('meta[name="description"]', set('content', head.desc))
    .on('meta[property="og:title"]', set('content', head.title))
    .on('meta[property="og:description"]', set('content', head.desc))
    .on('meta[property="og:image"]', set('content', origin + head.image))
    .on('meta[property="og:url"]', set('content', origin + path))
    .on('meta[name="robots"]', set('content', head.index && status === 200 ? 'index, follow' : 'noindex'))
    .on('link[rel="canonical"]', set('href', origin + path))
    .on('script#boot', { element: (el) => void el.setInnerContent(JSON.stringify(boot).replace(/</g, '\\u003c'), { html: true }) })
    .transform(shell);
  const h = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'private, no-cache',
    'content-security-policy': CSP,
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'permissions-policy': 'camera=(), microphone=(), geolocation=()',
    'strict-transport-security': 'max-age=31536000',
  });
  if (c.cookie) h.append('set-cookie', c.cookie);
  return new Response(res.body, { status, headers: h });
}
