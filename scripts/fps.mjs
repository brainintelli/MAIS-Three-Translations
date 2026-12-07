// 帧率检查：在本机的 Chrome（后台、用显卡）里把全片从头放到尾，量每一镜实际画了多少帧。
//   node scripts/fps.mjs            （先 npm run build）   → out/fps.json
//   node scripts/fps.mjs --query "lang=en"
// 验收线：每一镜的平均帧率不低于 50 帧/秒。另外报出全片最慢的一秒。
// 量的是页面自己每画一帧记的数（window.__perf），不是估算。
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.m4a': 'audio/mp4' };
const FLOOR = 50;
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
const query = arg('query', '');
const url = `http://127.0.0.1:${srv.address().port}/?t=0&play${query ? '&' + query : ''}`;
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--window-size=1920,1080'] });
const page = await browser.newPage();
await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(url, { waitUntil: 'networkidle0' });
const film = await page.evaluate(() => ({ duration: window.__perf.duration, shots: window.__perf.shots.map((s) => ({ n: s.n, key: s.key, t0: s.t0, t1: s.t1 })), endCard: window.__perf.endCard, outro: window.__perf.outro,
  gpu: (() => { const c = document.createElement('canvas').getContext('webgl2'); const x = c?.getExtension('WEBGL_debug_renderer_info'); return x ? c.getParameter(x.UNMASKED_RENDERER_WEBGL) : ''; })() }));
// 页面里每 100 毫秒记一次：现在的钟、画到第几帧、片子放到第几秒
await page.evaluate(() => {
  window.__samples = [];
  window.__sampler = setInterval(() => window.__samples.push([performance.now(), window.__perf.frames, window.__perf.t]), 100);
});
const t0 = Date.now();
for (;;) {
  await new Promise((r) => setTimeout(r, 2000));
  const t = await page.evaluate(() => window.__perf.t);
  if (t >= film.duration - 1e-6) break;
  if (Date.now() - t0 > (film.duration * 3 + 30) * 1000) { console.error('放得太慢，没能放完'); break; }
}
const samples = await page.evaluate(() => { clearInterval(window.__sampler); return window.__samples; });
await browser.close(); srv.close();

const rate = (a, b) => ((b[1] - a[1]) / (b[0] - a[0])) * 1000;
const parts = [...film.shots, ...(film.outro != null ? [{ n: 0, key: 'outro', t0: film.outro, t1: film.endCard }] : []), { n: 0, key: 'end', t0: film.endCard, t1: film.duration }];
const rows = parts.map((sh) => {
  const inside = samples.filter((s) => s[2] >= sh.t0 + 0.2 && s[2] <= sh.t1 - 0.2);
  // 片子的时间走了多少、墙上的钟走了多少：两者一样才是按原速放的
  return { n: sh.n, key: sh.key, fps: inside.length > 1 ? Math.round(rate(inside[0], inside[inside.length - 1]) * 10) / 10 : null };
});
let worst = { fps: Infinity, t: 0 };
for (let i = 10; i < samples.length; i++) { const f = rate(samples[i - 10], samples[i]); if (samples[i][2] < film.duration - 0.1 && f < worst.fps) worst = { fps: Math.round(f * 10) / 10, t: Math.round(samples[i - 10][2] * 10) / 10 }; }
const wall = (samples[samples.length - 1][0] - samples[0][0]) / 1000;
const out = { query, gpu: film.gpu, floor: FLOOR, shots: rows, slowestSecond: worst, filmSeconds: Math.round(film.duration * 100) / 100, wallSeconds: Math.round(wall * 10) / 10, pageErrors: errors };
mkdirSync('out', { recursive: true });
writeFileSync(`out/fps${query ? '-' + query.replace(/[^a-z0-9]+/gi, '-') : ''}.json`, JSON.stringify(out, null, 2) + '\n');
for (const r of rows) console.log(`${r.fps !== null && r.fps >= FLOOR ? '✓' : '✗'} 镜 ${String(r.n || (r.key === 'outro' ? '拉起' : '落版')).padStart(2)} ${r.key.padEnd(7)} ${r.fps} 帧/秒`);
console.log(`全片最慢的一秒：${worst.fps} 帧/秒（片中第 ${worst.t} 秒起）；显卡：${film.gpu}`);
const bad = rows.filter((r) => r.fps === null || r.fps < FLOOR).length + errors.length;
console.log(bad ? `\n${bad} 项未通过` : `\n每一镜都不低于 ${FLOOR} 帧/秒`);
process.exit(bad ? 1 : 0);
