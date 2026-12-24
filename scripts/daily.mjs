// content/daily.md를 읽어 형식을 검사하고 서버가 쓸 자료로 바꾼다
import fs from 'node:fs';

export function readDaily(file) {
  const src = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  const list = [];
  let q = null;
  let side = null;
  const fail = (m) => {
    throw new Error(`content/daily.md: ${m}${q ? ` (고민: ${q.t})` : ''}`);
  };
  const len = (s) => [...s].length;
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const text = line.slice(1).trim();
    if (line[0] === '#') {
      q = { t: text, a: '', b: '', pa: [], pb: [] };
      side = null;
      list.push(q);
      if (len(text) > 50) fail(`제목이 ${len(text)}자입니다. 50자까지예요`);
    } else if (line[0] === '<' || line[0] === '>') {
      if (!q) fail('제목 없이 선택지가 나왔어요');
      side = line[0] === '<' ? 'a' : 'b';
      q[side] = text;
      if (!text || len(text) > 12) fail(`선택지 "${text}"는 1~12자여야 해요`);
    } else {
      if (!side) fail(`선택지 없이 한마디가 나왔어요: ${line}`);
      if (len(line) > 80) fail(`한마디가 ${len(line)}자입니다: ${line}`);
      q[side === 'a' ? 'pa' : 'pb'].push(line);
    }
  }
  if (!list.length) fail('고민이 하나도 없어요');
  const seen = new Set();
  for (q of list) {
    if (!q.a || !q.b) fail('양쪽 선택지가 모두 있어야 해요');
    if (q.pa.length < 2 || q.pb.length < 2) fail('한마디는 양쪽에 2개씩은 있어야 해요');
    if (seen.has(q.t)) fail('같은 제목이 두 번 나와요');
    seen.add(q.t);
  }
  return list;
}

if (process.argv[1] === import.meta.filename) {
  const list = readDaily(new URL('../content/daily.md', import.meta.url).pathname);
  const lens = list.flatMap((q) => [...q.pa, ...q.pb]).map((s) => [...s].length);
  console.log(`고민 ${list.length}개, 한마디 ${lens.length}개, 가장 긴 한마디 ${Math.max(...lens)}자`);
}
