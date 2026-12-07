// 启动、模式路由。整个工程里只有这个文件可以读墙钟（performance.now）。
import * as THREE from 'three';
import './ui/style.css';
import { PALETTE, lin } from './core/color.ts';
import { neuronsInZone, SENSE_H, SENSE_W, ZONES } from './sim/layout.ts';
import { runQueue, stimEvents, type Stim } from './sim/model.ts';
import { BakedLog, LiveRing, loadBaked } from './sim/source.ts';
import { MAX_STIM, World, type StimDraw } from './world/world.ts';
import { Post } from './post/post.ts';
import { UI, type Lang } from './ui/ui.ts';
import { Player } from './ui/player.ts';
import * as M0 from './timeline/m0.ts';
import { createFilm, type FilmEnv } from './timeline/animatic.ts';
import { createReel } from './timeline/reel.ts';
import { Sketch } from './ui/sketch.ts';
import { STR } from './ui/strings.ts';
import { FACTS } from './data/paper.ts';
import captionsFull from './data/captions.json';
import captionsShort from './data/captions.short.json';

const q = new URLSearchParams(location.search);
const EXPORT = q.has('export');
const LIVE = q.has('live');
// clip=film（默认）：全片（look=sketch 时全部退回灰模）；
// clip=m1b：M1b 定妆样片（镜 1–2、8、10、11 和落版接成一段）；clip=m0：M0 技术验证片段。实时模式只在 m0 里有
const CLIP = LIVE ? 'm0' : q.get('clip') ?? 'film';
// 定妆样片的落版照 M1b 存档时的样子（不带全片结尾那段拉起），留作回归对照
const WHOLE = CLIP === 'film' || CLIP === 'm1b' ? createFilm(q.get('cut') === 'short' ? captionsShort : captionsFull, q.get('look') === 'sketch' ? 'sketch' : 'final', CLIP === 'm1b' ? 'plain' : 'pull') : null;
const FILM = WHOLE && CLIP === 'm1b' ? createReel(WHOLE, [['open', 'chip'], ['rhythm'], ['p90'], ['sttc']], true) : WHOLE;
const { evaluate, drawUI, RATE } = M0;
const FPS = FILM ? FILM.fps : M0.FPS, DURATION = FILM ? FILM.duration : M0.DURATION, STILLS = FILM ? FILM.stills : M0.STILLS;
const TM = ({ shoulder: 0, neutral: 1, agx: 2 } as Record<string, number>)[q.get('tm') ?? 'shoulder'] ?? 0;
const LANG = (q.get('lang') ?? 'both') as Lang;
if (!['both', 'en', 'zh', 'none'].includes(LANG)) throw new Error('lang must be one of both / en / zh / none');
const GRAIN = q.has('grain') ? Number(q.get('grain')) : 0.022;
const STRIP = 8; // 导出时画布底部多出的校验条高度（像素）

async function boot(): Promise<void> {
  if (EXPORT) document.body.classList.add('export');
  /** 网页的语言跟着画面文字走（读屏软件按它选发音）：英文版是 en，中文版和双语版是 zh-CN。打开时设一次，播放页换语言时再设 */
  const pageLang = (l: Lang): void => { document.documentElement.lang = l === 'en' ? 'en' : 'zh-CN'; };
  pageLang(LANG);
  const stage = document.getElementById('stage')!;
  const canvas = document.getElementById('gl') as HTMLCanvasElement;
  const mark = document.getElementById('mark')!;

  const baked = loadBaked(await (await fetch('./baked/sim.json')).json());
  const { L } = baked;
  const sc = baked.scenarios[LIVE ? 'idle' : 'm0'];
  const src = new BakedLog(L, sc.res, sc.stims);
  const live = new LiveRing();
  const zoneMask = ZONES.map((_, zi) => { const m = new Uint8Array(L.n); neuronsInZone(L, zi).forEach((n) => (m[n] = 1)); return m; });

  await Promise.all(['500 40px "Noto Sans SC"', '400 20px "Noto Sans SC"', '400 28px Inter', '500 20px Inter', '500 20px "IBM Plex Mono"'].map((f) => document.fonts.load(f, '脑Aa0')));
  await document.fonts.ready;

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: EXPORT });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // 终端合成里自己做 sRGB 编码
  renderer.setPixelRatio(1);
  const voidLin = new THREE.Color(...lin(PALETTE.void));
  const uiRoot = document.getElementById('ui')!;
  let ui = new UI(uiRoot, LANG);
  const stripColor = new THREE.Color();
  /** 导出时的帧号校验条：画布和 DOM 各一块，导出脚本读回确认两层都到了这一帧 */
  const strip = (frame: number): void => {
    renderer.setScissorTest(true); renderer.setScissor(0, 0, 64, STRIP);
    renderer.setClearColor(stripColor.setRGB((frame & 255) / 255, ((frame >> 8) & 255) / 255, 90 / 255), 1);
    renderer.clear(true, false, false);
    renderer.setScissorTest(false);
    mark.style.background = `rgb(${frame & 255},${(frame >> 8) & 255},165)`;
  };
  let fitS = 1, fitX = 0, fitY = 0;
  const fit = (): void => {
    fitS = Math.min(innerWidth / 1920, innerHeight / 1080);
    fitX = (innerWidth - 1920 * fitS) / 2; fitY = (innerHeight - 1080 * fitS) / 2;
    stage.style.transform = `translate(${fitX}px, ${fitY}px) scale(${fitS})`;
  };

  if (FILM) {
    // —— 全片：成片质量的镜头渲染三维世界（固定 1920×1080）；灰模镜头只留底色，画面由 2D 绘图层画 ——
    const world = new World(L);
    const env: FilmEnv = {
      sk: Object.assign(new Sketch(uiRoot), { lang: LANG }), ui, L, lang: LANG, zoneMask, project: world.project,
      src: Object.fromEntries(Object.entries(baked.scenarios).map(([id, s]) => [id, new BakedLog(L, s.res, s.stims)])),
      raw: Object.fromEntries(Object.entries(baked.scenarios).map(([id, s]) => [id, s.res])),
    };
    renderer.setSize(1920, 1080 + (EXPORT ? STRIP : 0), false);
    const post = new Post(renderer, 1920, 1080);
    const glow = new Float32Array(L.n), pulses = new Float32Array(L.m * 2);
    const voidRaw = new THREE.Color().setRGB(...(PALETTE.void.match(/\w\w/g)!.map((h) => parseInt(h, 16) / 255) as [number, number, number]));
    /** 把场景渲染目标的视口设到画面的某一块（参考像素，左上角起算） */
    const aim = (x: number, y: number, w: number, h: number, clip: boolean): void => {
      const rt = post.scene;
      rt.viewport.set(x, 1080 - y - h, w, h); rt.scissor.set(x, 1080 - y - h, w, h); rt.scissorTest = clip;
      renderer.setRenderTarget(rt);
    };
    const render = (T: number, frame: number): void => {
      const plan = FILM.world(T, env);
      if (plan) {
        renderer.setClearColor(voidLin, 1);
        // 第一遍是整幅主画面；之后的每一遍是画在一小块里的小窗（各自的相机、各自的放电时刻）
        for (const p of plan.passes) {
          const [x, y, w, h] = p.rect ?? [0, 0, 1920, 1080];
          glow.fill(0); pulses.fill(0);
          for (const l of p.layers) {
            const s = env.src[l.key];
            if (!s) throw new Error('no scenario ' + l.key);
            s.addGlow(l.tau, l.rate, glow, l.shape, l.k);
            if (l.pulses !== false) s.addPulses(l.tau, l.rate, pulses, l.pulseK ? l.k : 1);
          }
          if (p.stims.length > MAX_STIM) throw new Error(`a pass draws ${p.stims.length} stimulation sites; the shader holds ${MAX_STIM}`);
          world.update({ cam: p.cam, glow, pulses, stims: p.stims, stimHold: p.stimHold, ringMax: p.ringMax, scan: p.scan }, h, w);
          aim(x, y, w, h, !!p.rect);
          renderer.render(world.scene, world.camera);
        }
        aim(0, 0, 1920, 1080, false);
        world.setCamera(plan.passes[0].cam, 1080, 1920); // 界面层的标注跟着主画面的相机走
        post.render({ frame, gain: plan.gain, fade: plan.fade, tm: TM, grain: GRAIN, bloom: plan.bloom ?? 1.5, vignette: plan.vignette ?? 0.32 }, EXPORT ? STRIP : 0);
      } else {
        renderer.setRenderTarget(null); renderer.setViewport(0, 0, 1920, 1080 + (EXPORT ? STRIP : 0));
        renderer.setClearColor(voidRaw, 1); renderer.clear();
      }
      if (EXPORT) strip(frame);
      FILM.draw(T, env);
    };
    if (EXPORT) { await exportHook(render); return; }
    fit();
    /** 播放页切换语言：换一层新的界面上来（数据卡和落版是按语言生成的），画布层和时间线跟着改口。画面仍然只取决于“时间 + 语言” */
    const setLang = (l: Lang): void => {
      if (l === env.lang) return;
      ui.dispose(); ui = new UI(uiRoot, l);
      env.ui = ui; env.lang = l; env.sk.lang = l;
      pageLang(l);
      const u = new URL(location.href); u.searchParams.set('lang', l); history.replaceState(null, '', u);
    };
    player(render, setLang);
    addEventListener('resize', fit);
    return;
  }

  const world = new World(L);

  // —— 尺寸：一切按 1080 参考像素 × 像素比 ——
  let post!: Post; let RW = 1920, RH = 1080;
  const layout = () => {
    let pr = 1;
    if (!EXPORT) {
      fit();
      pr = Math.min(2, Math.max(0.5, fitS * devicePixelRatio));
    }
    const w = Math.round(1920 * pr), h = Math.round(1080 * pr);
    if (post && w === RW && h === RH) return; // 尺寸没变就不重建
    RW = w; RH = h;
    renderer.setSize(RW, RH + (EXPORT ? STRIP : 0), false);
    post?.dispose();
    post = new Post(renderer, RW, RH);
  };
  layout();

  const glow = new Float32Array(L.n), pulses = new Float32Array(L.m * 2);
  const toDraw = (s: Stim, tau: number, rate: number): StimDraw => ({ x: s.x, z: s.z, age: (tau - s.t) / rate, amp: s.amp });

  /** 画出影片时刻 T 的一帧。liveTau 仅交互待机模式使用。 */
  const renderFrame = (T: number, frame: number, liveTau = -1): void => {
    const f = evaluate(LIVE ? 4.0 : T);
    const tau = LIVE ? liveTau % sc.duration : f.tau;
    glow.fill(0); pulses.fill(0);
    src.addGlow(tau, f.rate, glow); src.addPulses(tau, f.rate, pulses);
    const back = 2.2 * f.rate;
    const stims = src.stims(tau, back).map((s) => toDraw(s, tau, f.rate));
    if (liveTau >= 0) {
      live.addGlow(liveTau, f.rate, glow); live.addPulses(liveTau, f.rate, pulses);
      stims.push(...live.stims(liveTau, back).map((s) => toDraw(s, liveTau, f.rate)));
    }
    world.update({ cam: f.cam, glow, pulses, stims: stims.slice(-8), stimHold: Number(FACTS.dealS.value) / f.rate }, RH, RW);
    renderer.setRenderTarget(post.scene);
    renderer.setClearColor(voidLin, 1);
    renderer.render(world.scene, world.camera);
    post.render({ frame, gain: LIVE ? 1 : f.gain, tm: TM, grain: GRAIN, bloom: 1.5, vignette: 0.32 }, EXPORT ? STRIP : 0);
    if (EXPORT) strip(frame);
    if (LIVE) { ui.reset(); ui.sim(1); ui.slow('×1/8', 1); }
    else drawUI(T, ui, world.project, src, zoneMask, LANG);
  };

  if (EXPORT) { await exportHook(renderFrame); return; }

  /** 导出模式：把“画第几帧”的入口交给导出脚本 */
  async function exportHook(render: (T: number, frame: number) => void): Promise<void> {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    render(0, 0); render(0, 0); // 预热：编译着色器、上传纹理
    await Promise.all([...document.images].map((im) => im.decode().catch(() => undefined))); // logo 解码完再开始
    (window as any).__film = {
      fps: FPS, frames: Math.round(DURATION * FPS), duration: DURATION, stills: STILLS,
      marks: FILM ? FILM.marks : [2.4, 8.8], // 可复现性检查要抽查的时刻（镜头交接、刺激发生）
      gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : 'unknown',
      seek: (frame: number) => {
        render(frame / FPS, frame);
        return new Promise<number>((res) => requestAnimationFrame(() => requestAnimationFrame(() => res(frame))));
      },
    };
  }

  /** 故事网页的播放器：章节时间条、播放 / 暂停、语言切换（src/ui/player.ts）；空格、左右键、逗号句号逐帧、数字键跳章；点画面也是播放 / 暂停 */
  function player(render: (T: number, frame: number) => void, setLang: (l: Lang) => void): void {
    let T = Math.min(DURATION, Math.max(0, Number(q.get('t') ?? 0)));
    let playing = !q.has('t') || q.has('play');
    let last = performance.now();
    const perf = { frames: 0, t: 0, duration: DURATION, shots: FILM?.shots ?? [], endCard: FILM?.endCard ?? DURATION, outro: FILM?.outro }; (window as any).__perf = perf; // 画了多少帧、片子放到第几秒：帧率检查（scripts/fps.mjs）和播放页检查读它
    // 声音：默认关。打开后放预先做好的整条声轨（npm run audio 生成）；拖动、跳章以后从对应的地方接着放
    const HAS_SOUND = CLIP === 'film' && q.get('cut') !== 'short' && q.get('look') !== 'sketch';
    let audio: HTMLAudioElement | null = null, soundOn = false, gen = 0;
    /** 让声音从画面这一秒放起。只在用户的点击、按键里调用：Safari / iOS 只认在这里面发起的 play()，在别处发起会被拒。
     *  画面暂停着（刚打开声音时）就在放起来以后随即停下：有了这一下，声音元素以后就被允许出声，之后按空格就能出声。
     *  play() 被拒（网页不被允许出声、文件放不了）就把声音关掉，按钮改回“关”，不在每帧里重试 */
    const startAudio = (): void => {
      if (!soundOn) return;
      if (!audio) {
        const el = audio = new Audio('audio/film.m4a'); el.preload = 'auto'; (window as any).__audio = el;
        // 声音被播放器以外的东西停下（系统的播放键、来电等打断）：画面跟着停，不让它没声地往下放。
        // 播放器自己停声音时，总是先把 playing 或 soundOn 设成 false 再停，所以这里分得出来；声轨放到头（ended）不算
        el.addEventListener('pause', () => { if (soundOn && playing && !el.ended) playing = false; });
      }
      const a = audio, g = ++gen;
      if (Math.abs(a.currentTime - T) > 0.04) a.currentTime = T;
      a.play().then(() => { if (g === gen && (!playing || !soundOn)) a.pause(); }, (err: unknown) => {
        // 还没放起来就被自己的 pause() 打断（AbortError）不算放不出来
        if (g !== gen || (err instanceof DOMException && err.name === 'AbortError')) return;
        soundOn = false; a.pause(); pl.setSound(false);
      });
    };
    const setSound = (on: boolean): void => { soundOn = on; if (on) startAudio(); else audio?.pause(); };
    const seek = (t: number): void => { T = Math.min(DURATION, Math.max(0, t)); if (audio && soundOn && playing) audio.currentTime = T; };
    const toggle = (): void => {
      if (T >= DURATION) seek(0);
      playing = !playing;
      if (playing) startAudio(); else audio?.pause();
    };
    /** 声音开着并且在播放时，画面跟着声音走：声音还没准备好（刚打开、刚拖动过）就等它，最多等 2 秒；放起来以后每帧向它靠一点。
     *  这里不调 play()（只有点击、按键里的 play() 才算数），也不每帧改声音的时间：差出 0.5 秒以上、并且声音不在跳转中，才改一次。
     *  返回这一帧画面的时间要不要往前走 */
    let stalled = 0;
    const withSound = (dt: number): boolean => {
      if (!audio || !soundOn || audio.error) return true;
      if (!playing) { if (!audio.paused) audio.pause(); return true; }
      if (audio.paused) return true; // 声音停了（放到头了；被别处停下时，上面的 pause 事件已经让画面也停了）：画面自己走
      if (audio.seeking || audio.readyState < 3) { stalled += dt; return stalled > 2; }
      stalled = 0;
      const err = audio.currentTime - T;
      if (Math.abs(err) > 0.5) audio.currentTime = T; else T += Math.max(-0.002, Math.min(0.002, err * 0.1));
      return true;
    };
    const pl: Player = new Player(stage, { duration: DURATION, chapters: FILM?.chapters ?? [], lang: LANG, seek, toggle, setLang: (l) => { setLang(l); pl.setLang(l); }, setSound: HAS_SOUND ? setSound : undefined });
    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000); last = now;
      if (withSound(dt) && playing) { T += dt; if (T >= DURATION) { T = DURATION; playing = false; } }
      render(T, Math.round(T * FPS));
      pl.update(T, playing, now / 1000);
      perf.frames++; perf.t = T;
      requestAnimationFrame(tick);
    };
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return; // 网页外面的组合键（Cmd/Ctrl + 数字切标签页等）不归播放器
      // 焦点不是用指针点到某个按钮上时（按 Tab 移到、从网页外面进来），空格、Enter 按的是那个按钮；用指针点过的按钮焦点还在，但空格仍是播放 / 暂停
      if ((e.code === 'Space' || e.code === 'Enter') && pl.keyFocus()) return;
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) toggle(); }
      if (e.code === 'ArrowLeft') seek(T - 1);
      if (e.code === 'ArrowRight') seek(T + 1);
      if (e.code === 'Comma') seek(T - 1 / FPS);
      if (e.code === 'Period') seek(T + 1 / FPS);
      if (/^Digit[1-9]$/.test(e.code)) { const t = pl.chapterStart(Number(e.code.slice(5)) - 1); if (t !== null) seek(t); }
    });
    // 点画面：播放 / 暂停。听 click（只有主键才有；触屏上也算用户自己点的，开着声音时 play() 才不被拒）；点在控件上的 click 由控件自己挡下
    stage.addEventListener('click', (e) => { if (e.button === 0) toggle(); });
    // 切到别的标签页、最小化：画面停（rAF 不再跑），声音也停；回来以后不自动接着放
    document.addEventListener('visibilitychange', () => { if (document.hidden && playing) { playing = false; audio?.pause(); } });
    requestAnimationFrame(tick);
  }

  // —— 播放器（开发与预览用；全片的播放控件在 src/ui/player.ts）——
  const hud = document.createElement('div'); hud.className = 'hud'; hud.innerHTML = `<span>${STR.hint}</span><i></i>`;
  document.getElementById('ui')!.append(hud);
  let T = Math.min(DURATION, Math.max(0, Number(q.get('t') ?? 0)));
  let playing = !q.has('t') || q.has('play');
  let last = performance.now(), liveTau = 0, clicks = 0;
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (playing) { T += dt; if (T >= DURATION) { T = DURATION; playing = false; } }
    liveTau += dt * RATE;
    renderFrame(T, Math.round(T * FPS), LIVE ? liveTau : playing ? T * RATE : -1);
    (hud.lastElementChild as HTMLElement).style.width = ((T / DURATION) * 100).toFixed(2) + '%';
    requestAnimationFrame(tick);
  };
  const seek = (t: number) => { T = Math.min(DURATION, Math.max(0, t)); live.clear(); };
  addEventListener('keydown', (e) => {
    if (e.code === 'Space') { e.preventDefault(); if (T >= DURATION) seek(0); playing = !playing; }
    if (e.code === 'ArrowLeft') seek(T - 1);
    if (e.code === 'ArrowRight') seek(T + 1);
    if (e.code === 'Comma') seek(T - 1 / FPS);
    if (e.code === 'Period') seek(T + 1 / FPS);
  });
  hud.addEventListener('pointerdown', (e) => { seek(((e.clientX - fitX) / (1920 * fitS)) * DURATION); e.stopPropagation(); });
  canvas.addEventListener('pointerdown', (e) => {
    // 点一下芯片：一次青色刺激，随后是组织的琥珀色回应
    const p = world.pick((e.clientX - fitX) / fitS, (e.clientY - fitY) / fitS);
    if (!p || Math.abs(p[0]) > SENSE_W / 2 || Math.abs(p[1]) > SENSE_H / 2) return;
    const tau = LIVE ? liveTau : T * RATE;
    let zone = -1, zd = 0.75;
    ZONES.forEach((z, i) => { const d = Math.hypot(z.x - p[0], z.z - p[1]); if (d < zd) { zd = d; zone = i; } });
    const stim: Stim = { t: tau, x: p[0], z: p[1], amp: 1, zone, card: -1, kind: 0 };
    live.push(runQueue(L, stimEvents(L, stim, 9001, clicks, tau + 2), 9001 + clicks, tau + 2), stim);
    clicks++;
    if (!LIVE && T < DURATION) playing = true;
  });
  let rz = 0;
  addEventListener('resize', () => { clearTimeout(rz); rz = window.setTimeout(layout, 120); });
  requestAnimationFrame(tick);
}

boot().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="position:fixed;left:16px;top:16px;color:#E6EDF5;font:14px monospace">${String(e)}</pre>`); });
