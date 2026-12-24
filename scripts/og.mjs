// 공유 미리보기 그림 14장과 아이콘을 app/public에 다시 만든다. 디자인을 바꿨을 때만 돌리면 된다: npm run og
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import * as esbuild from 'esbuild';
import { serve } from './local.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const pub = path.join(import.meta.dirname, '../app/public');
const code = await esbuild.build({ entryPoints: [path.join(import.meta.dirname, 'og.ts')], bundle: true, write: false, format: 'iife' });
const s = await serve();
const b = await chromium.launch();
const p = await (await b.newContext({ bypassCSP: true })).newPage();
await p.goto(`${s.url}/about`);
await p.addScriptTag({ content: code.outputFiles[0].text });
const save = (file, url) => fs.writeFileSync(path.join(pub, file), Buffer.from(url.split(',')[1], 'base64'));
const og = async (file, kind) => save(`og/${file}.png`, await p.evaluate((k) => window.og(k), kind));
await og('home', 'home');
await og('picked-a', 'a');
await og('picked-b', 'b');
for (let d = -45; d <= 45; d += 9) await og(`tilt-${d < 0 ? 'a' : d > 0 ? 'b' : ''}${Math.abs(d)}`, d);
for (const n of [512, 192, 180, 32]) save(`icons/icon-${n}.png`, await p.evaluate((k) => window.icon(k), n));
fs.writeFileSync(path.join(pub, 'icons/icon.svg'), await p.evaluate(() => window.svg()));
await b.close();
await s.stop();
