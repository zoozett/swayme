// 화면 글과 오늘의 고민에 나오는 글자만 모아 작은 글꼴 두 개를 만든다: npm run fonts
// 여기 없는 글자(다른 사람이 쓴 글 등)는 원래 글꼴 조각에서 자동으로 받아 오므로, 문구를 조금 바꿨다고 매번 돌릴 필요는 없다.
import fs from 'node:fs';
import path from 'node:path';
import subsetFont from 'subset-font';
import { readDaily } from './daily.mjs';

const root = path.join(import.meta.dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const src = fs.readdirSync(path.join(root, 'app/src')).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'));
const code = src.map((f) => read(`app/src/${f}`).replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, ''));
const daily = readDaily(path.join(root, 'content/daily.md'));
const ascii = Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)).join('') + '°‘’“”…·×';

// 큰 글씨(함렛): 고민 제목과 선택지, 제목 태그 안의 말. 나머지는 모두 프리텐다드
const heads = code.flatMap((s) => [...s.matchAll(/<h[123][^>]*>([\s\S]*?)<\/h[123]>|title="([^"]*)"|title=\{([^}]*)\}|name: '([^']*)'/g)].map((m) => m.slice(1).join('')));
const display = ascii + daily.map((q) => q.t + q.a + q.b).join('') + heads.join('') + '꿈쩍도안했어요기울었흔들려반이됐넘갔더굳퇴사한다버틴친구에게물어보처음마음그냥바뀜실컷고똑바로서자이런곳';
const body = ascii + code.join('') + read('server/questions.ts') + read('server/account.ts') + read('server/core.ts') + daily.map((q) => [q.t, q.a, q.b, ...q.pa, ...q.pb].join('')).join('');
const keep = (s) => [...new Set(s)].filter((c) => c >= ' ' && (c < '\u2E80' ? ascii.includes(c) : c >= '\uAC00' && c <= '\uD7A3')).sort().join('');

async function hahmlet() {
  const cache = path.join(root, 'node_modules/.cache/Hahmlet.ttf');
  if (!fs.existsSync(cache)) {
    const r = await fetch('https://raw.githubusercontent.com/google/fonts/main/ofl/hahmlet/Hahmlet%5Bwght%5D.ttf');
    if (!r.ok) throw new Error(`Hahmlet ${r.status}`);
    fs.mkdirSync(path.dirname(cache), { recursive: true });
    fs.writeFileSync(cache, Buffer.from(await r.arrayBuffer()));
  }
  return fs.readFileSync(cache);
}
const ranges = (s) => {
  const n = [...s].map((c) => c.codePointAt(0)).sort((a, b) => a - b);
  const out = [];
  for (const x of n) {
    const last = out.at(-1);
    if (last && last[1] === x - 1) last[1] = x;
    else out.push([x, x]);
  }
  return out.map(([a, b]) => (a === b ? `U+${a.toString(16)}` : `U+${a.toString(16)}-${b.toString(16)}`)).join(',');
};

const jobs = [
  ['hahmlet', 'Hahmlet Variable', await hahmlet(), keep(display), { min: 300, max: 900, default: 400 }, '100 900'],
  ['pretendard', 'Pretendard Variable', fs.readFileSync(path.join(root, 'node_modules/pretendard/dist/public/variable/PretendardVariable.ttf')), keep(body), { min: 400, max: 800, default: 400 }, '45 920'],
];
let css = '/* scripts/fonts.mjs가 만든 파일. 직접 고치지 마세요. */\n';
fs.mkdirSync(path.join(root, 'app/src/fonts'), { recursive: true });
for (const [file, family, buf, text, wght, range] of jobs) {
  const out = await subsetFont(buf, text, { targetFormat: 'woff2', variationAxes: { wght } });
  fs.writeFileSync(path.join(root, `app/src/fonts/${file}.woff2`), out);
  css += `@font-face {\n  font-family: '${family}';\n  font-weight: ${range}; /* 원래 글꼴과 같게 적어야 한 글꼴의 조각으로 이어진다 */\n  font-display: swap;\n  src: url(./${file}.woff2) format('woff2');\n  unicode-range: ${ranges(text)};\n}\n`;
  console.log(`${family}: ${[...text].length}자, ${(out.length / 1024).toFixed(0)}KB`);
}
fs.writeFileSync(path.join(root, 'app/src/fonts/ui.css'), css);
