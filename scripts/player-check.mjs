// 播放页检查：在后台 Chrome 里把章节时间条、播放 / 暂停、语言切换、键盘、声音各走一遍，确认都起作用、没有报错。
//   node scripts/player-check.mjs        （先 npm run build）
import puppeteer from 'puppeteer-core';
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync, mkdirSync, readFileSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.m4a': 'audio/mp4' };
const root = resolve('dist');
const srv = createServer((req, rsp) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = resolve(join(root, p));
  if (!f.startsWith(root) || !existsSync(f) || !statSync(f).isFile()) { rsp.writeHead(404).end(); return; }
  // 声音文件要能从中间取（拖动时间条以后从那一秒接着放）
  const size = statSync(f).size, type = MIME[extname(f)] ?? 'application/octet-stream', m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  if (m) {
    const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(size - 1, Number(m[2])) : size - 1;
    rsp.writeHead(206, { 'content-type': type, 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    createReadStream(f, { start, end }).pipe(rsp); return;
  }
  rsp.writeHead(200, { 'content-type': type, 'accept-ranges': 'bytes', 'content-length': size });
  createReadStream(f).pipe(rsp);
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}/`;
// 第一页用“不要求手势”的自动播放策略；第二页另把 play() 换成 Safari / iOS 的规矩（只认点击、按键里发起的），专查声音的解锁
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu', '--force-color-profile=srgb', '--autoplay-policy=no-user-gesture-required'] });
mkdirSync('out/stills', { recursive: true });
let fail = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✓' : '✗'} ${name}${extra ? '：' + extra : ''}`); if (!cond) fail++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** 等到条件成立（最多 ms 毫秒）：声音放起来、停下来要等它自己的事件 */
const until = async (fn, ms = 2000) => { for (let k = 0; k < ms / 50; k++) { if (await fn()) return true; await wait(50); } return !!(await fn()); };
const FPS = 30, SHOT_FADE = 0.3, FADE_IN = 0.45; // 和 src/timeline/film-schedule.ts 的同名常量一致

// 网页包里的声轨要和 public/audio 里的是同一条（npm run audio 以后要再 npm run build，不然网页放的是旧声轨）
{
  const same = (f) => existsSync('dist/' + f) && existsSync('public/' + f) && readFileSync('dist/' + f).equals(readFileSync('public/' + f));
  const fresh = same('audio/film.m4a') && same('audio/film.json');
  ok('网页包里的声轨就是 public/audio 里的那一条', fresh, fresh ? '' : 'dist 里的是旧声轨，先 npm run build');
}

/** 每一页都装上计数：play() 调了几次、被拒几次，声音的时间被拨了几次（查“不在每帧里重试、不每帧拨时间”） */
const COUNTERS = () => {
  const real = HTMLMediaElement.prototype.play;
  const c = { play: 0, rejected: 0, seeks: 0 };
  window.__media = c;
  HTMLMediaElement.prototype.play = function () {
    c.play++;
    const ev = window.event;
    // 第二页：只认“可信的点击、按键事件处理当中”发起的 play()（Safari / iOS 的规矩）；__denyPlay 时一律拒
    if (window.__gesture && (window.__denyPlay || !(ev && ev.isTrusted && (ev.type === 'click' || ev.type === 'keydown')))) {
      c.rejected++;
      return Promise.reject(new DOMException('play() can only be initiated by a user gesture.', 'NotAllowedError'));
    }
    return real.call(this);
  };
  const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', { get() { return d.get.call(this); }, set(v) { c.seeks++; d.set.call(this, v); }, configurable: true });
};

async function open(query, gesture = false) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  if (gesture) await page.evaluateOnNewDocument(() => { window.__gesture = true; });
  await page.evaluateOnNewDocument(COUNTERS);
  await page.goto(base + query, { waitUntil: 'networkidle0' });
  await wait(800);
  const text = (sel) => page.$eval(sel, (e) => e.textContent);
  const attr = (sel, a) => page.$eval(sel, (e, a) => e.getAttribute(a), a);
  const seconds = async () => { const [m, s] = (await text('.pl-time')).split(' / ')[0].split(':').map(Number); return m * 60 + s; };
  const T = () => page.evaluate(() => window.__perf.t);
  const playing = async () => /暂停|Pause/.test(await attr('.pl-play', 'aria-label')); // 播放键的读屏名：放着的时候是“暂停”
  const snd = () => page.evaluate(() => (window.__audio ? { paused: window.__audio.paused, t: window.__audio.currentTime, T: window.__perf.t, err: window.__audio.error?.message ?? '', dur: window.__audio.duration, film: window.__perf.duration } : null));
  const media = () => page.evaluate(() => ({ ...window.__media }));
  return { page, errors, text, attr, seconds, T, playing, snd, media };
}

// ———————————— 第一页：全片，从第 40 秒暂停着打开 ————————————
{
  const { page, errors, text, attr, seconds, T, playing, snd, media } = await open('?t=40');
  const hanInUi = () => page.evaluate(() => (document.getElementById('ui').innerText.match(/\p{Script=Han}+/u) ?? [''])[0]);
  const hasClass = (cls) => page.$eval('#ui', (e, c) => e.classList.contains(c), cls);
  const op = (sel) => page.$eval(sel, (e) => Number(getComputedStyle(e).opacity));
  const htmlLang = () => page.evaluate(() => document.documentElement.lang);
  const shots = await page.evaluate(() => window.__perf.shots.map((s) => ({ key: s.key, t0: s.t0, t1: s.t1, cap: s.cues[0].in })));
  const shot = (k) => shots.find((s) => s.key === k);
  // 跳章落在这一章第一条字幕完全显示出来的那一帧
  const landing = (k) => Math.ceil((shot(k).cap + FADE_IN) * FPS - 1e-6) / FPS;
  const langBtn = async (i) => (await page.$$('.pl-lang button'))[i];
  const langLabels = () => page.$$eval('.pl-lang button', (bs) => bs.map((b) => b.textContent));

  ok('时间条分成 8 章', (await page.$$('.pl-seg')).length === 8);
  ok('打开在第 40 秒、暂停', (await seconds()) === 40 && !(await playing()));
  ok('当前是第 3 章', (await text('.pl-chap b')) === '3', await text('.pl-chap'));
  ok('网页语言是 zh-CN（双语）', (await htmlLang()) === 'zh-CN');
  ok('语言按钮：中 / EN / 双语，“中”标了 lang=zh-CN', (await langLabels()).join('|') === '中|EN|双语' && (await page.$eval('.pl-lang button', (b) => b.lang)) === 'zh-CN', (await langLabels()).join(' '));
  const names = await page.$$eval('.pl-lang button', (bs) => bs.map((b) => b.getAttribute('aria-label')));
  ok('语言按钮的读屏名', names.join('|') === '中文 / Chinese|English|中英双语 / Chinese and English', names.join(' | '));
  ok('声音按钮写出状态，读屏名固定、aria-pressed 说开关', (await text('.pl-sound')) === '声音：关　Sound: off' && (await attr('.pl-sound', 'aria-label')) === '声音 / Sound' && (await attr('.pl-sound', 'aria-pressed')) === 'false', await text('.pl-sound'));
  ok('双语版里英文字幕行标了 lang=en', (await page.$eval('#ui .cap .en', (e) => e.lang)) === 'en');
  await page.screenshot({ path: 'out/stills/player-1-paused.png' });

  // 悬停：不再浮出提示框；右端的章节位改说指针下的那一章和那一秒，时间条不被挤动
  const tr = await (await page.$('.pl-track')).boundingBox();
  await page.mouse.move(tr.x + tr.width * 0.62, tr.y + tr.height / 2);
  await wait(200);
  const tr2 = await (await page.$('.pl-track')).boundingBox();
  ok('悬停时间条：章节位改说指针下的第 6 章和时刻', (await text('.pl-chap b')) === '6' && /\d:\d\d$/.test(await text('.pl-chap')), await text('.pl-chap'));
  ok('悬停时没有浮在字幕上的提示框，时间条也没被挤动', (await page.$$('.pl-tip')).length === 0 && tr2.width === tr.width && tr2.x === tr.x);
  await page.screenshot({ path: 'out/stills/player-2-hover.png' });

  // 点时间条：跳转
  await page.mouse.click(tr.x + tr.width * 0.62, tr.y + tr.height / 2);
  await wait(300);
  const t1 = await seconds(), dur = Math.round(await page.evaluate(() => window.__perf.duration));
  ok('点时间条跳到约 62% 处', Math.abs(t1 - 0.62 * dur) < 6, `第 ${t1} 秒（全长 ${dur} 秒）`);
  // 按住时间条拖到画面上再松手：只算拖动，不算“点画面”
  await page.mouse.move(tr.x + tr.width * 0.5, tr.y + tr.height / 2); await page.mouse.down();
  await page.mouse.move(tr.x + tr.width * 0.55, tr.y - 300, { steps: 4 }); await page.mouse.up(); await wait(300);
  ok('拖动时间条、在画面上松手：跳到松手处，不切播放', !(await playing()) && Math.abs((await seconds()) - 0.55 * dur) < 6, `第 ${await seconds()} 秒`);
  await page.mouse.click(tr.x + tr.width * 0.62, tr.y + tr.height / 2); await wait(300);
  await page.mouse.move(900, 400); await wait(200);
  ok('指针离开时间条：章节位回到正在放的这一章', (await text('.pl-chap b')) === '6' && !/\d:\d\d$/.test(await text('.pl-chap')), await text('.pl-chap'));

  // 语言：EN → 中 → 双语
  await (await langBtn(1)).click(); await wait(400);
  ok('切到 EN：界面层没有汉字', (await hanInUi()) === '' && (await hasClass('lang-en')), await hanInUi());
  ok('切到 EN：网址带上 lang=en', page.url().includes('lang=en'));
  ok('切到 EN：网页语言是 en', (await htmlLang()) === 'en');
  ok('切到 EN：章节名是英文', !/\p{Script=Han}/u.test(await text('.pl-chap')), await text('.pl-chap'));
  ok('切到 EN：第三个语言按钮写 Both，声音按钮写 Sound: off', (await langLabels()).join('|') === '中|EN|Both' && (await text('.pl-sound')) === 'Sound: off', `${(await langLabels()).join(' ')}，${await text('.pl-sound')}`);
  ok('切到 EN：控件里除了“中”这个按钮没有汉字', await page.evaluate(() => { const c = document.getElementById('player').cloneNode(true); c.querySelector('.pl-lang button').remove(); return !/\p{Script=Han}/u.test(c.textContent); }));
  await page.screenshot({ path: 'out/stills/player-3-en.png' });
  await (await langBtn(0)).click(); await wait(400);
  ok('切到 中：网页语言 zh-CN，第三个按钮写 双语', (await hasClass('lang-zh')) && (await htmlLang()) === 'zh-CN' && (await langLabels())[2] === '双语' && (await text('.pl-sound')) === '声音：关');
  await page.screenshot({ path: 'out/stills/player-4-zh.png' });
  await (await langBtn(2)).click(); await wait(400);
  ok('切回 双语', !(await hasClass('lang-zh')) && !(await hasClass('lang-en')) && (await htmlLang()) === 'zh-CN');
  ok('点过的按钮焦点还在（不 blur）', await page.evaluate(() => document.activeElement?.textContent === '双语'));

  // 键盘：数字键 1–8 跳章，落在这一章第一条字幕完全显示的那一帧（不落在黑场上，停住也读得到字）
  const CH = ['open', 'map', 'deal', 'play', 'rhythm', 'p90', 'multi', 'code'], land = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Digit' + (i + 1)); await wait(250);
    const t = await T(), capA = await op('#ui .cap');
    land.push(`${i + 1}→${t.toFixed(3)}`);
    if (!((await text('.pl-chap b')) === String(i + 1) && Math.abs(t - landing(CH[i])) < 1e-6 && t > shot(CH[i]).t0 + SHOT_FADE && capA > 0.95)) { ok(`按 ${i + 1} 跳到第 ${i + 1} 章，字幕已完全显示`, false, `第 ${t.toFixed(3)} 秒，字幕不透明度 ${capA.toFixed(2)}`); }
  }
  ok('数字键 1–8 各跳到自己那一章，落在第一条字幕完全显示的那一帧', land.length === 8, land.join('，'));
  // 点时间条上每一章的最左边（段首 1 像素）：和按数字键落在同一帧，不停在黑场或半透明的字幕上
  const segAt = [];
  for (const [i, seg] of (await page.$$('.pl-seg')).entries()) {
    const r = await seg.boundingBox();
    await page.mouse.click(r.x + 1, r.y + r.height / 2); await wait(250);
    const t = await T(), capA = await op('#ui .cap');
    segAt.push(`${i + 1}→${t.toFixed(3)}`);
    if (!(Math.abs(t - landing(CH[i])) < 1e-6 && capA > 0.95)) ok(`点第 ${i + 1} 章的段首：落在字幕完全显示的那一帧`, false, `第 ${t.toFixed(3)} 秒，字幕不透明度 ${capA.toFixed(2)}`);
  }
  ok('点时间条上每一章的段首：和数字键落在同一帧，没有开始播放', segAt.length === 8 && !(await playing()), segAt.join('，'));
  await page.mouse.move(900, 400); await wait(150); // 指针留在时间条上时，章名位说的是指针下那一章；挪开，后面看的是当前章
  await page.keyboard.press('Digit6'); await wait(250);
  ok('按 6：“论文报告”从 P90 数据卡起', (await text('.pl-chap b')) === '6' && (await T()) > shot('p90').t0 && (await T()) < shot('p90').t1, `第 ${(await T()).toFixed(3)} 秒`);
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); await wait(250);
  ok('镜 9（240 轮）收在第 5 章“节律”里', (await text('.pl-chap b')) === '5' && (await T()) > shot('rounds').t0, `第 ${(await T()).toFixed(2)} 秒：${await text('.pl-chap')}`);
  await page.keyboard.press('Digit5'); await wait(250);
  const t2 = await seconds();
  await page.keyboard.down('Control'); await page.keyboard.press('Digit2'); await page.keyboard.up('Control'); await wait(250);
  ok('按住 Ctrl 的数字键不跳章（留给浏览器）', (await seconds()) === t2);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await wait(250);
  ok('右键前进 2 秒', (await seconds()) === t2 + 2);
  await page.mouse.move(900, 400);
  await page.keyboard.press('Space'); await wait(2300);
  const t3 = await seconds();
  ok('空格开始播放', t3 >= t2 + 3 && t3 <= t2 + 5, `2.3 秒后在第 ${t3} 秒`);
  // 按住空格（自动重复）只算一下
  await page.keyboard.down('Space'); await page.keyboard.down('Space'); await page.keyboard.down('Space'); await page.keyboard.up('Space'); await wait(300);
  ok('按住空格的自动重复不来回切', !(await playing()));
  await page.keyboard.press('Space'); await wait(200);

  // 播放时指针离开控件、不再动：控件淡出，播放 / 暂停键留半亮（常驻暂停键）；淡掉的控件不接指针
  await page.mouse.move(900, 400); await wait(3300);
  const playOp = await op('.pl-play');
  ok('播放时闲置约 3 秒后控件淡出', (await op('.pl-track')) < 0.05 && (await op('.pl-corner')) < 0.05 && (await op('.pl-chap')) < 0.05);
  ok('播放 / 暂停键常驻，留半亮', playOp >= 0.4 && playOp <= 0.6, `不透明度 ${playOp}`);
  await page.screenshot({ path: 'out/stills/player-5-playing.png' });
  // 控件淡出时画面上的光标也藏起来，动一下鼠标就回来
  const cursor = () => page.evaluate(() => getComputedStyle(document.elementFromPoint(900, 400)).cursor);
  const cur0 = await cursor();
  await page.mouse.move(905, 400); await wait(200);
  const cur1 = await cursor();
  ok('控件淡出时画面上不显示光标，动一下鼠标就回来', cur0 === 'none' && cur1 !== 'none' && (await op('.pl-track')) > 0.5, `淡出时 ${cur0}，动了以后 ${cur1}`);
  await page.mouse.move(900, 400); await wait(3300);
  const tTap = await T();
  await page.touchscreen.tap(tr.x + tr.width * 0.2, tr.y + tr.height / 2); await wait(300);
  ok('淡出时点时间条：只把控件叫回来，不跳、不停', (await op('.pl-track')) > 0.95 && (await playing()) && (await T()) > tTap && (await T()) < tTap + 1, `点之前 ${tTap.toFixed(2)} 秒，点之后 ${(await T()).toFixed(2)} 秒`);
  await page.touchscreen.tap(tr.x + tr.width * 0.2, tr.y + tr.height / 2); await wait(300);
  ok('控件回来以后再点时间条：跳转', Math.abs((await seconds()) - 0.2 * dur) < 6, `第 ${await seconds()} 秒`);
  // 淡出时点右上角的按钮（触屏）：同样只叫回控件，不切语言、不开声音；控件回来以后再点才算。常驻的播放键淡出时照样一点就停
  const center = async (h) => { const b = await h.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const [enX, enY] = await center(await langBtn(1)), [sX, sY] = await center(await page.$('.pl-sound')), [pX, pY] = await center(await page.$('.pl-play'));
  await page.mouse.move(900, 400); await wait(3300);
  const idle0 = await page.$eval('#player', (e) => e.classList.contains('idle'));
  await page.touchscreen.tap(enX, enY); await wait(300);
  ok('淡出时点 EN（触屏）：只把控件叫回来，不切语言', idle0 && !(await hasClass('lang-en')) && (await htmlLang()) === 'zh-CN' && (await op('.pl-corner')) > 0.95 && (await playing()), `点之前淡掉了：${idle0}`);
  await page.mouse.move(900, 400); await wait(3300);
  await page.touchscreen.tap(sX, sY); await wait(300);
  ok('淡出时点声音按钮（触屏）：只把控件叫回来，不开声音', (await text('.pl-sound')) === '声音：关　Sound: off' && (await snd()) === null && (await op('.pl-corner')) > 0.95, await text('.pl-sound'));
  await page.touchscreen.tap(enX, enY); await wait(400);
  ok('控件回来以后再点 EN：切到英文', await hasClass('lang-en'));
  await page.mouse.move(900, 400); await wait(3300);
  await page.touchscreen.tap(pX, pY); await wait(300);
  ok('淡出时点常驻的播放键（触屏）：一点就暂停', !(await playing()));
  await page.touchscreen.tap(pX, pY); await wait(200);
  await (await langBtn(2)).click(); await wait(400);
  ok('再点播放键接着放；切回双语', (await playing()) && !(await hasClass('lang-en')) && !(await hasClass('lang-zh')));
  await page.mouse.move(900, 400); await wait(3300);
  await page.mouse.move(920, 500); await wait(250);
  ok('指针一动控件回来', (await op('.pl-track')) > 0.95);
  // 键盘焦点停在控件里也算在用，控件不淡出；用键盘移到按钮上，空格按的是那个按钮
  const onZh = () => page.evaluate(() => document.activeElement?.textContent === '中');
  for (let k = 0; k < 8 && !(await onZh()); k++) await page.keyboard.press('Tab');
  ok('Tab 移到“中”按钮', await page.evaluate(() => document.activeElement?.textContent === '中' && document.activeElement.matches(':focus-visible')));
  await page.screenshot({ path: 'out/stills/player-6-focus.png' });
  await page.keyboard.press('Space'); await wait(300);
  ok('焦点在按钮上时，空格按的是按钮（切到中文），不切播放', (await hasClass('lang-zh')) && (await playing()));
  await page.keyboard.press('Tab'); await page.keyboard.press('Tab'); await page.keyboard.press('Enter'); await wait(300);
  ok('回车同样按下焦点所在的按钮（切回双语）', !(await hasClass('lang-zh')) && !(await hasClass('lang-en')) && (await playing()));
  await page.mouse.move(900, 400); await wait(3300);
  ok('键盘焦点在控件里时不淡出', (await op('.pl-track')) > 0.95);
  // 点画面：暂停（只认主键；右键不切）
  await page.mouse.click(920, 500, { button: 'right' }); await wait(300);
  ok('右键点画面不暂停', await playing());
  await page.mouse.click(920, 500); await wait(300);
  const t4 = await seconds(); await wait(1200);
  ok('点画面暂停', (await seconds()) === t4 && !(await playing()));

  // 声音：默认关；打开以后跟着画面的时间走
  ok('声音默认关', (await text('.pl-sound')).includes('关') && (await snd()) === null);
  await page.click('.pl-sound'); await until(async () => (await snd())?.paused === true);
  ok('点一下打开；暂停着就不出声', (await text('.pl-sound')) === '声音：开　Sound: on' && (await attr('.pl-sound', 'aria-pressed')) === 'true' && (await snd())?.paused === true);
  ok('焦点留在声音按钮上', await page.evaluate(() => document.activeElement?.classList.contains('pl-sound')));
  await page.mouse.move(920, 500); await page.keyboard.press('Space'); await wait(2200);
  let a = await snd();
  ok('鼠标点过声音按钮以后，空格仍是播放 / 暂停（声音还开着）', (await playing()) && (await text('.pl-sound')).includes('开'));
  ok('播放时声音在放，和画面差不到 0.15 秒', !a.paused && !a.err && Math.abs(a.t - a.T) < 0.15, `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒 ${a.err}`);
  ok('声轨和片子一样长（差不到 0.1 秒）', Math.abs(a.dur - a.film) < 0.1, `声轨 ${a.dur.toFixed(2)} 秒，片子 ${a.film.toFixed(2)} 秒`);
  const m0 = await media(); await wait(2000); const m1 = await media();
  ok('放着的时候不每帧调 play()、不每帧拨声音的时间', m1.play === m0.play && m1.seeks === m0.seeks, `2 秒里 play() ${m1.play - m0.play} 次，拨时间 ${m1.seeks - m0.seeks} 次`);
  await page.keyboard.press('Digit7'); await wait(1500);
  a = await snd();
  ok('跳章以后声音从那里接着放', !a.paused && Math.abs(a.t - a.T) < 0.15 && a.T > 100, `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  // 切到别的标签页：画面和声音都停，回来以后不自动接着放
  // 这一页先当前台（前面开过别的页），否则切走、切回时浏览器不发失焦、聚焦事件，和真人用的时候不一样
  await page.bringToFront(); await wait(300);
  const other = await browser.newPage(); await other.bringToFront(); await wait(1500);
  const hidden = await page.evaluate(() => document.hidden);
  // 先回到这一页再关掉另一页：这样浏览器会把焦点还给刚才用鼠标点过的声音按钮（和真人切回来一样），Chrome 这时给它报 :focus-visible
  await page.bringToFront(); await other.close(); await wait(600);
  a = await snd();
  ok('切走标签页时画面和声音都停，回来不自动接着放', hidden && !(await playing()) && a.paused && Math.abs(a.t - a.T) < 0.15, `切走时 hidden=${hidden}，声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  await page.keyboard.press('Space'); await wait(1200);
  a = await snd();
  ok('再按空格：画面和声音一起接着放（焦点还回鼠标点过的按钮，不算键盘焦点）', (await playing()) && !a.paused && Math.abs(a.t - a.T) < 0.15 && (await text('.pl-sound')).includes('开') && !(await page.evaluate(() => document.getElementById('player').classList.contains('kbd'))), `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  // 声音被播放器以外的东西停下（系统媒体键、来电打断）：画面跟着停，不没声地往下放；再按空格两样一起接着放
  await page.evaluate(() => window.__audio.pause()); await wait(500);
  a = await snd();
  ok('声音被别处停下：画面跟着停，声音按钮仍是“开”', !(await playing()) && a.paused && Math.abs(a.t - a.T) < 0.15 && (await text('.pl-sound')).includes('开'), `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  await page.keyboard.press('Space'); await wait(1200);
  a = await snd();
  ok('然后按空格：画面和声音一起接着放', (await playing()) && !a.paused && Math.abs(a.t - a.T) < 0.15, `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  // 声轨比画面先放到头（它自己会发 pause、ended）不算被别处停下：画面照样放到最后一帧；片尾再按空格从头放，声音跟着。
  // 让声音领先 0.4 秒（不到重新对齐的 0.5 秒），声轨就一定先到头
  await page.keyboard.press('Digit8'); for (let k = 0; k < 14; k++) await page.keyboard.press('ArrowRight');
  await wait(300); await page.evaluate(() => { window.__audio.currentTime = window.__perf.t + 0.4; });
  const audioEnded = await until(() => page.evaluate(() => window.__audio.ended), 4000);
  const tAudioEnd = await T();
  await until(async () => !(await playing()), 4000); await wait(200);
  const tEnd = await T(), durExact = await page.evaluate(() => window.__perf.duration);
  ok('开着声音放到片尾，声轨先到头：画面照样停在最后一帧', audioEnded && tAudioEnd < durExact && !(await playing()) && tEnd === durExact, `声轨到头时画面在 ${tAudioEnd.toFixed(3)} 秒，画面停在 ${tEnd.toFixed(3)} 秒，全长 ${durExact.toFixed(3)} 秒`);
  await page.keyboard.press('Space'); await wait(1000);
  a = await snd();
  ok('片尾按空格：从头放，声音跟着', (await playing()) && a.T < 2 && !a.paused && Math.abs(a.t - a.T) < 0.15, `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  await page.keyboard.press('Space'); await wait(400);
  ok('暂停时声音停', (await snd()).paused === true);
  await page.click('.pl-sound'); await page.keyboard.press('Space'); await wait(700);
  ok('关掉以后播放不出声', (await text('.pl-sound')) === '声音：关　Sound: off' && (await snd()).paused === true);
  await page.keyboard.press('Space');
  ok('页面没有报错', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ———————————— 第二页：Safari / iOS 的规矩——只有点击、按键里发起的 play() 才放得出来 ————————————
{
  const { page, errors, text, attr, playing, snd, media } = await open('?t=40', true);
  await page.click('.pl-sound'); await until(async () => (await snd())?.paused === true);
  let a = await snd(), m = await media();
  ok('（手势规矩）点声音按钮：在点击里解锁，画面暂停着就随即停下', a && a.paused && m.play === 1 && m.rejected === 0 && (await text('.pl-sound')).includes('开'), `play() ${m.play} 次，被拒 ${m.rejected} 次`);
  await page.mouse.move(920, 500); await page.keyboard.press('Space'); await wait(2000);
  a = await snd(); m = await media();
  ok('（手势规矩）按空格：声音放出来，和画面差不到 0.15 秒', (await playing()) && !a.paused && Math.abs(a.t - a.T) < 0.15 && m.rejected === 0, `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒，被拒 ${m.rejected} 次`);
  await page.click('.pl-play'); await wait(300);
  ok('（手势规矩）点播放键暂停：声音停', !(await playing()) && (await snd()).paused);
  await page.click('.pl-play'); await wait(1200);
  a = await snd(); m = await media();
  ok('（手势规矩）再点播放键：声音接着放', (await playing()) && !a.paused && Math.abs(a.t - a.T) < 0.15 && m.rejected === 0, `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  await page.mouse.click(920, 500); await wait(300); await page.mouse.click(920, 500); await wait(1200);
  a = await snd(); m = await media();
  ok('（手势规矩）点画面暂停再播放：声音跟着', (await playing()) && !a.paused && Math.abs(a.t - a.T) < 0.15 && m.rejected === 0, `声音 ${a.t.toFixed(2)} 秒，画面 ${a.T.toFixed(2)} 秒`);
  // 浏览器拒绝放声音：按钮改回“关”，画面照常走，不在每帧里重试
  await page.keyboard.press('Space'); await wait(300);
  await page.evaluate(() => { window.__denyPlay = true; });
  const before = await media();
  await page.keyboard.press('Space'); await wait(1500);
  m = await media(); a = await snd();
  ok('（手势规矩）play() 被拒：声音自动关掉，按钮改回“关”，画面照常放', (await text('.pl-sound')).includes('关') && (await attr('.pl-sound', 'aria-pressed')) === 'false' && a.paused && (await playing()), `被拒 ${m.rejected - before.rejected} 次`);
  ok('（手势规矩）被拒以后不再重试', m.play - before.play === 1, `1.5 秒里 play() ${m.play - before.play} 次`);
  ok('（手势规矩）页面没有报错', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ———————————— 第三页：焦点不是在网页里按 Tab 来的（从地址栏按 Tab 进来、读屏软件、脚本移过来） ————————————
{
  const { page, errors, text, playing } = await open('?t=40');
  const ring = () => page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle);
  await page.evaluate(() => document.querySelector('.pl-sound').focus()); await wait(200);
  ok('焦点直接落到声音按钮上：画出焦点框', (await ring()) === 'solid', await ring());
  await page.screenshot({ path: 'out/stills/player-7-focus-entry.png' });
  await page.keyboard.press('Space'); await wait(400);
  ok('这时空格按的是声音按钮（打开声音），不切播放', (await text('.pl-sound')).includes('开') && !(await playing()), await text('.pl-sound'));
  await page.keyboard.press('Enter'); await wait(300);
  ok('回车也按声音按钮（关掉声音），不切播放', (await text('.pl-sound')).includes('关') && !(await playing()), await text('.pl-sound'));
  // 用鼠标点过的按钮：焦点还在，但不画框，之后按什么键都不补框，空格仍是播放 / 暂停
  await page.click('.pl-lang button:nth-child(3)'); await page.keyboard.press('KeyX'); await wait(200);
  ok('用鼠标点过的按钮不画框（之后按了别的键也不补）', (await ring()) === 'none', await ring());
  await page.mouse.move(920, 500); await page.keyboard.press('Space'); await wait(400);
  ok('这时空格是播放', await playing());
  await page.keyboard.press('Space');
  ok('（焦点）页面没有报错', errors.length === 0, errors.join(' | '));
  await page.close();
}

// ———————————— 样片（不分章）：时间条只有一段 ————————————
{
  const { page } = await open('?clip=m1b&t=3');
  ok('定妆样片的时间条只有一段', (await page.$$('.pl-seg')).length === 1);
  ok('定妆样片没有声音开关（没有配它的整条声轨）', (await page.$$('.pl-sound')).length === 0);
  await page.close();
}
// ———————————— 手机和平板（模拟移动设备：触屏、高像素密度）：整幅画面都在屏幕里，不是黑屏、不只露一角 ————————————
// 控件在小屏上的大小、触屏的点按区域这里不查（还没有做）
for (const [name, w, h] of [['手机竖屏', 390, 844], ['手机横屏', 844, 390], ['平板竖屏', 768, 1024]]) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await page.goto(base + '?t=40', { waitUntil: 'networkidle0' }); await wait(800);
  const m = await page.evaluate(() => {
    const r = document.getElementById('stage').getBoundingClientRect(), v = window.visualViewport;
    return { iw: innerWidth, cw: document.documentElement.clientWidth, x: r.x, y: r.y, w: r.width, h: r.height, vw: v.width, vh: v.height };
  });
  const inside = m.x >= -0.5 && m.y >= -0.5 && m.x + m.w <= m.vw + 0.5 && m.y + m.h <= m.vh + 0.5;
  const fills = Math.max(m.w / m.vw, m.h / m.vh) > 0.99; // 一边贴满屏幕（另一边留黑边）
  ok(`${name}（${w}×${h}）：画面整幅在屏幕里`, m.iw === m.cw && inside && fills, `布局宽 ${m.iw}，可见 ${m.vw}×${m.vh}，画面 ${m.w.toFixed(0)}×${m.h.toFixed(0)} 在 (${m.x.toFixed(0)}, ${m.y.toFixed(0)})`);
  await page.close();
}

await browser.close(); srv.close();
console.log(fail ? `\n${fail} 项未通过` : '\n播放页检查全部通过');
process.exit(fail ? 1 : 0);
