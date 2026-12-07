// 冒烟测试：在后台 Chrome 里打开实时模式（?live=1）、M0 播放器、全片的每个镜头（中英双语版、英文版）、定妆样片播放器，确认没有报错，
// 英文版的界面层里没有汉字。
//   node scripts/smoke.mjs        （先 npm run build）
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, mkdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg' };
const root = resolve('dist');
const srv = createServer((req, rsp) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = resolve(join(root, p));
  if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) { rsp.writeHead(404).end(); return; }
  rsp.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream' });
  createReadStream(f).pipe(rsp);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--force-color-profile=srgb'] });
let fail = 0;
mkdirSync('out/stills', { recursive: true });
// 全片：每个镜头（和落版）各开一次，中英双语版、英文版各一遍。时刻取各镜的存档静帧附近（M2 的时间表）
const SHOTS = [['镜 1', 5.2], ['镜 2', 11.7], ['镜 3', 19.2], ['镜 4', 25.9], ['镜 4 后半', 32.2], ['镜 5', 39.1], ['镜 6', 50.1], ['镜 7', 57.5],
  ['镜 8', 64.6], ['镜 8 后半', 70.9], ['镜 9', 77], ['镜 10', 83.2], ['镜 11', 97.2], ['镜 12', 113.8], ['镜 12 裁判', 121.1], ['镜 12 转达', 129.5], ['镜 13', 138.5], ['落版', 143.3]];
for (const [name, query, click, tag] of [
  ['实时模式', '?live=1', true, 'live'], ['M0 播放器', '?clip=m0&t=9', false, 'player'],
  ...SHOTS.map(([n, t], i) => [`全片（${n}）`, `?t=${t}`, false, `film-${i}`]),
  ...SHOTS.map(([n, t], i) => [`全片英文版（${n}）`, `?lang=en&t=${t}`, false, `film-en-${i}`]),
  ['全片中文版（镜 7）', '?lang=zh&t=57.5', false, 'film-zh-7'], ['全片退回灰模', '?look=sketch&t=62', false, 'sketch'],
  ['定妆样片播放器', '?clip=m1b&t=3', false, 'm1b'],
  ['定妆样片英文版（镜 1）', '?clip=m1b&lang=en&t=3', false, 'm1b-en'], ['定妆样片英文版（镜 11）', '?clip=m1b&lang=en&t=45', false, 'm1b-en-shot11'], ['定妆样片英文版（落版）', '?clip=m1b&lang=en&t=58', false, 'm1b-en-end'],
]) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(base + query, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 1200));
  if (click) { await page.mouse.click(700, 520); await new Promise((r) => setTimeout(r, 900)); }
  await page.screenshot({ path: `out/stills/smoke-${tag}.png` });
  // 英文版：界面层里看得见的字不许有汉字（画布上的字不在这里查，由 sketch.ts 的 one() 在缺英文时报错）。
  // 播放器底部的操作提示（.hud）只在本机预览时出现，不是片子里的字，不算
  if (query.includes('lang=en')) {
    const han = await page.evaluate(() => {
      const ui = document.getElementById('ui').cloneNode(true);
      ui.querySelectorAll('.hud').forEach((x) => x.remove());
      document.body.append(ui);
      const t = ui.innerText;
      ui.remove();
      return (t.match(/\p{Script=Han}+/u) ?? [''])[0];
    });
    if (han) errors.push('英文版里出现了中文：' + han);
  }
  console.log(`${name}：${errors.length ? '✗ ' + errors.join(' | ') : '无报错'}`);
  fail += errors.length;
  await page.close();
}
await browser.close(); srv.close();
process.exit(fail ? 1 : 0);
