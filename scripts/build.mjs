// 화면(Vite)과 서버(esbuild)를 dist 폴더 하나로 묶는다. Cloudflare Pages가 이 폴더를 그대로 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { build } from 'vite';
import { readDaily } from './daily.mjs';

const root = path.join(import.meta.dirname, '..');
const dist = path.join(root, 'dist');

const daily = readDaily(path.join(root, 'content/daily.md'));
await build({ configFile: path.join(root, 'vite.config.ts'), logLevel: 'warn' });
await esbuild.build({
  entryPoints: [path.join(root, 'server/index.ts')],
  outfile: path.join(dist, '_worker.js'),
  bundle: true,
  format: 'esm',
  target: 'es2024',
  platform: 'browser',
  conditions: ['workerd', 'worker'],
  charset: 'utf8',
  legalComments: 'none',
});

fs.mkdirSync(path.join(dist, 'data'), { recursive: true });
fs.writeFileSync(path.join(dist, 'data/daily.json'), JSON.stringify(daily));
// 정적 파일은 서버를 거치지 않고 바로 나간다 (무료 요청 수를 쓰지 않는다)
fs.writeFileSync(
  path.join(dist, '_routes.json'),
  JSON.stringify({ version: 1, include: ['/*'], exclude: ['/assets/*', '/og/*', '/icons/*', '/manifest.webmanifest'] }),
);
fs.writeFileSync(
  path.join(dist, '_headers'),
  `/assets/*
  Cache-Control: public, max-age=31536000, immutable
  X-Content-Type-Options: nosniff
/og/*
  Cache-Control: public, max-age=86400
/icons/*
  Cache-Control: public, max-age=86400
`,
);

const size = (f) => `${(fs.statSync(path.join(dist, f)).size / 1024).toFixed(1)}KB`;
const js = fs.readdirSync(path.join(dist, 'assets')).filter((f) => /\.(js|css)$/.test(f));
console.log(`고민 ${daily.length}개, 서버 ${size('_worker.js')}, ${js.map((f) => `${f} ${size(`assets/${f}`)}`).join(', ')}`);
