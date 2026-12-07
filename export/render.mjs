// 逐帧导出：本机 Chrome 在后台一帧一帧地画，截图直接送进 ffmpeg。
// 用法：
//   node export/render.mjs                 整段导出 → out/film.mp4（默认是全片；--query clip=m1b 为定妆样片，clip=m0 为早期的技术验证片段）
//   node export/render.mjs --stills        只出风格静帧 PNG → out/stills/
//   node export/render.mjs --verify        可复现性检查（同帧两次、跳帧与顺序、重开页面）；加 --name xxx 时结果存到 out/verify-xxx.json
//   可加 --query "tm=agx" --name xxx --from 0 --to 180 --url http://localhost:5183
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve } from 'node:path';
import { inflateSync } from 'node:zlib';
import puppeteer from 'puppeteer-core';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] ?? true; };
const has = (k) => process.argv.includes('--' + k);
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const W = 1920, H = 1080, STRIP = 8;

// —— 静态服务：只读 dist/ ——
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
function serve(root) {
  return new Promise((res) => {
    const srv = createServer((req, rsp) => {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const f = resolve(join(root, p));
      if (!f.startsWith(resolve(root)) || !existsSync(f) || !statSync(f).isFile()) { rsp.writeHead(404).end(); return; }
      rsp.writeHead(200, { 'content-type': MIME[extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
      createReadStream(f).pipe(rsp);
    }).listen(0, '127.0.0.1', () => res({ srv, url: `http://127.0.0.1:${srv.address().port}` }));
  });
}

// —— 最小 PNG 解码（8 位 RGB/RGBA，非隔行），用来读回帧号校验条并给像素算哈希 ——
function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 0; const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), data = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); ct = data[9]; if (data[8] !== 8 || data[12] !== 0) throw new Error('unsupported png'); }
    if (type === 'IDAT') idat.push(data);
    p += 12 + len;
  }
  const bpp = ct === 6 ? 4 : ct === 2 ? 3 : 0; if (!bpp) throw new Error('unsupported png color type ' + ct);
  const raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[dst + x - bpp] : 0, b = y ? out[dst + x - stride] : 0, c = x >= bpp && y ? out[dst + x - stride - bpp] : 0;
      let v = raw[src + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
      else if (f === 4) { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
      out[dst + x] = v & 255;
    }
  }
  return { w, h, bpp, data: out, px: (x, y) => [out[y * stride + x * bpp], out[y * stride + x * bpp + 1], out[y * stride + x * bpp + 2]] };
}

async function open(browser, base, query) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H + STRIP, deviceScaleFactor: 1 });
  // 页面里任何报错（着色器编译失败、资源缺失、脚本异常）都让导出中止，不产出残缺的画面
  const errors = [];
  const failIfErrors = () => { if (errors.length) throw new Error('页面报错，导出中止：\n  ' + errors.slice(0, 5).join('\n  ')); };
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 600)); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}/?export=1${query ? '&' + query : ''}`, { waitUntil: 'networkidle0' });
  await page.waitForFunction('window.__film !== undefined', { timeout: 30000 });
  failIfErrors();
  const info = await page.evaluate(() => ({ fps: __film.fps, frames: __film.frames, gpu: __film.gpu, stills: __film.stills, marks: __film.marks ?? [] }));
  if (!/Metal|Apple/i.test(info.gpu) || /SwiftShader|llvmpipe/i.test(info.gpu)) throw new Error('后台 Chrome 没有用上显卡：' + info.gpu);
  const cdp = await page.createCDPSession();
  /** 画第 f 帧并截图；确认画布层和界面层的帧号都对上才返回 */
  const grab = async (f) => {
    await page.evaluate((n) => __film.seek(n), f);
    failIfErrors();
    for (let attempt = 0; attempt < 6; attempt++) {
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
      const png = Buffer.from(data, 'base64'), img = decodePng(png);
      if (img.w !== W || img.h !== H + STRIP) throw new Error(`截图尺寸不对：${img.w}×${img.h}`);
      const a = img.px(12, H + 4), b = img.px(W - 20, H + 4);
      const ok = (c, tag) => c[0] === (f & 255) && c[1] === ((f >> 8) & 255) && c[2] === tag;
      if (ok(a, 90) && ok(b, 165)) return { png, hash: createHash('sha256').update(img.data.subarray(0, W * H * img.bpp)).digest('hex') };
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
    }
    throw new Error(`第 ${f} 帧：帧号校验条始终对不上`);
  };
  return { page, cdp, info, grab };
}

const t0 = Date.now();
let base = arg('url', ''), srv = null;
if (!base) {
  if (!existsSync('dist/index.html')) throw new Error('先运行 npm run build');
  // 构建产物必须比源码新，否则导出的是旧片子
  const walk = (d) => readdirSync(d).flatMap((f) => { const q = join(d, f); return statSync(q).isDirectory() ? walk(q) : [q]; });
  const built = statSync('dist/index.html').mtimeMs;
  const stale = [...walk('src'), 'index.html', 'scripts/bake.ts', 'scripts/build-fonts.mjs'].filter((f) => statSync(f).mtimeMs > built);
  if (stale.length) throw new Error(`源码比构建产物新（${stale.slice(0, 3).join('、')}${stale.length > 3 ? ' 等' : ''}），先运行 npm run build`);
  // 声轨在构建之后重做过，dist 里就还是旧声音
  if (existsSync('public/audio/film.json') && (!existsSync('dist/audio/film.json') || readFileSync('public/audio/film.json', 'utf8') !== readFileSync('dist/audio/film.json', 'utf8'))) throw new Error('dist/audio 里的声轨和 public/audio 的不是同一版，先运行 npm run build');
  ({ srv, url: base } = await serve('dist'));
}
/** 这次渲染实际用到的东西：页面加载的那份模拟数据的哈希、构建产物的哈希、源码版本 */
async function provenance() {
  const sim = Buffer.from(await (await fetch(base.replace(/\/$/, '') + '/baked/sim.json')).arrayBuffer());
  const out = { simSha256: createHash('sha256').update(sim).digest('hex') };
  if (srv) {
    const walk = (d) => readdirSync(d).flatMap((f) => { const q = join(d, f); return statSync(q).isDirectory() ? walk(q) : [q]; });
    const h = createHash('sha256');
    for (const f of walk('dist').sort()) h.update(f).update(readFileSync(f));
    out.distSha256 = h.digest('hex');
  }
  const git = (...a) => { const r = spawnSync('git', a); return r.status === 0 ? r.stdout.toString().trim() : ''; };
  out.commit = git('rev-parse', '--short', 'HEAD') || '(无)';
  // out/ 里是导出的产物（清单、校验结果），不算“源码有没有没提交的改动”：否则先导出的那一条会让后导出的那一条显示成有改动
  out.uncommittedChanges = git('status', '--porcelain', '--', '.', ':(exclude)out') !== '';
  return out;
}
const launch = () => puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--force-color-profile=srgb', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--window-size=${W},${H + STRIP}`],
});
const browser = await launch();
const chrome = await browser.version();
const query = arg('query', '');
mkdirSync('out', { recursive: true });
try {
  if (has('verify')) {
    // 1) 顺序渲染  2) 同一页面里打乱顺序再渲染  3) 重开页面再渲染 —— 三次的像素哈希必须逐帧相同
    const s1 = await open(browser, base, query);
    // 抽查帧：开头、每个交接点（镜头起点、刺激时刻）和它前一帧、每张静帧、再加均匀铺到最后一帧的 8 帧
    const last = s1.info.frames - 1;
    const frames = [...new Set([0, ...s1.info.marks.flatMap((t) => { const f = Math.round(t * s1.info.fps); return [f - 1, f]; }), ...s1.info.stills.map((st) => Math.round(st.t * s1.info.fps)),
      ...Array.from({ length: 8 }, (_, i) => Math.round((last * (i + 1)) / 8))])].filter((f) => f >= 0 && f <= last).sort((x, y) => x - y);
    const seq = {}; for (const f of frames) seq[f] = (await s1.grab(f)).hash;
    const shuffled = {}; for (const f of [...frames].reverse().concat(frames.filter((_, i) => i % 2))) shuffled[f] = (await s1.grab(f)).hash;
    await s1.page.close();
    // 另起一个浏览器进程（新的显卡进程、新的着色器缓存），挑几帧再渲一遍
    const b2 = await launch();
    const fresh = {};
    try {
      const s2 = await open(b2, base, query);
      for (const f of [frames[Math.floor(frames.length / 2)], frames[1], last, frames[0]]) fresh[f] = (await s2.grab(f)).hash;
    } finally { await b2.close(); }
    const rows = frames.map((f) => ({ frame: f, sequential: seq[f].slice(0, 12), shuffled: shuffled[f].slice(0, 12), fresh: fresh[f]?.slice(0, 12) ?? '—', same: seq[f] === shuffled[f] && (!fresh[f] || fresh[f] === seq[f]) }));
    console.table(rows);
    const pass = rows.every((r) => r.same);
    // 结果按 --name 另存（out/verify-m1b.json、out/verify-m1b-en.json…），不互相覆盖；没给名字时仍是 out/verify.json
    const vfile = has('name') ? `out/verify-${arg('name')}.json` : 'out/verify.json';
    writeFileSync(vfile, JSON.stringify({ pass, query, chrome, gpu: s1.info.gpu, ...(await provenance()), rows }, null, 2));
    console.log('→', vfile);
    console.log(pass ? 'PASS：同一帧无论怎么渲染，像素完全一致' : 'FAIL：存在不一致的帧');
    if (!pass) process.exitCode = 1;
  } else if (has('stills')) {
    const s = await open(browser, base, query);
    mkdirSync('out/stills', { recursive: true });
    const only = arg('only', '');
    const at = arg('at', '');
    const list = at ? String(at).split(',').map((t) => ({ id: 't' + t, t: Number(t) })) : s.info.stills;
    for (const st of list) {
      if (only && !st.id.includes(only)) continue;
      const f = Math.round(st.t * s.info.fps);
      await s.grab(f);
      const { data } = await s.cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
      const name = `out/stills/${arg('name', 'film')}-${st.id}.png`;
      writeFileSync(name, Buffer.from(data, 'base64'));
      console.log('still', name, `(frame ${f})`);
    }
  } else {
    const s = await open(browser, base, query);
    const from = Number(arg('from', 0)), to = Number(arg('to', s.info.frames));
    const out = `out/${arg('name', 'film')}.mp4`;
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(s.info.fps), '-c:v', 'png', '-i', '-',
      '-vf', `crop=${W}:${H}:0:0,scale=in_range=full:out_range=tv:out_color_matrix=bt709:flags=accurate_rnd+full_chroma_int+bitexact,format=yuv420p,setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709`,
      '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-x264-params', 'colorprim=bt709:transfer=bt709:colormatrix=bt709',
      '-movflags', '+faststart', out], { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error('ffmpeg exit ' + c)))));
    const all = createHash('sha256');
    for (let f = from; f < to; f++) {
      const { png, hash } = await s.grab(f);
      all.update(hash);
      if (!ff.stdin.write(png)) await new Promise((r) => ff.stdin.once('drain', r));
      if ((f - from) % 60 === 0) console.log(`frame ${f}/${to}`);
    }
    ff.stdin.end(); await done;
    const manifest = {
      file: out, frames: to - from, fps: s.info.fps, size: `${W}x${H}`, chrome, gpu: s.info.gpu, query,
      framesSha256: all.digest('hex'), ...(await provenance()), seconds: Math.round((Date.now() - t0) / 1000),
    };
    writeFileSync(`out/${arg('name', 'film')}.manifest.json`, JSON.stringify(manifest, null, 2));
    console.log(manifest);
  }
} finally {
  await browser.close(); srv?.close();
  srv?.closeAllConnections?.(); // 不等空闲的保持连接自己超时：两条导出同时跑时，进程曾经在这里挂住不退出
}
// 到这里该写的都写完了（视频、清单、检查结果都是同步落盘的）。两条导出同时跑时，进程仍会偶尔挂着不退出（浏览器已关、端口已关，还剩几条管道没收），
// 所以直接退出，不等事件循环自己空下来。
process.exit(process.exitCode ?? 0);
