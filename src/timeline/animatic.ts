// 全片时间线。M1a 灰模：13 个镜头的草稿画面，只有线、框、点和字；
// M1b 起，做到成片质量的镜头（见 final.ts 等）逐个替换掉对应的草稿。look = 'sketch' 时全部退回草稿。
// 青色 = 芯片写入的刺激，琥珀色 = 组织自己的放电，其余一律灰白。
// 和成片一样：某个时刻画面是什么，只由时间决定，这里不保存任何状态。
import { easeInOut, easeOut, fade, lerp, ramp, smooth } from '../core/ease.ts';
import { rand } from '../core/rand.ts';
import { CARD_DIR, COLS, ROWS, SENSE_H, SENSE_W, SITE_HALF, TISSUE, ZONES, ZONE_HALF, sitePos } from '../sim/layout.ts';
import { GAP_MAX, GAP_MIN, MV_MAX, MV_MIN, REWARD_MV } from '../sim/rhythm.ts';
import { COLD, COLD_RATE, IDLE, MAP, MAP_RATE, MAP_TRIGGER, PLAY, PLAY_RATE, PLAY_T0 } from '../sim/scenarios.ts';
import { COUNT_DELAY_S, COUNT_WINDOW_S, FACTS, PAPER } from '../data/paper.ts';
import { INK, type Pt, type Sketch } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { END_CARD, END_LEAD, FADE_IN, FADE_OUT, FILM_FPS, SHOT_FADE, buildSchedule, type Caption, type Shot } from './film-schedule.ts';
import { endWorld, opening, p90, slowLabel } from './final.ts';
import { sttc } from './shot11.ts';
import { rhythm as rhythmShot, rhythmRoom } from './shot8.ts';
import { shot3 } from './shot3.ts';
import { shot4 } from './shot4.ts';
import { shot56 } from './shot56.ts';
import { shot7 } from './shot7.ts';
import { shot9 } from './shot9.ts';
import { shot12 } from './shot12.ts';
import { outro, shot13 } from './shot13.ts';
import type { Film, FilmEnv, FinalShot, SoundCue, WorldPlan } from './types.ts';
export type { Film, FilmEnv } from './types.ts';

const K = STR.sk;
// 每个用途一条独立的随机流
// 基数间隔 100：同一用途内部再加的偏移（刺激位序号、栅格行号、salt）都小于 100，不会串到别的用途
const S_TDOT = 7000, S_SITE_ON = 7100, S_SITE_AMP = 7200, S_GAP = 7300, S_AMP = 7400, S_RASTER = 7500, S_RASTER_X = 7600, S_DOT = 7700, S_PAIR = 7800, S_BOX = 7900, S_RCOL = 8000;
const SEED = 20250315;

// —— 俯视图：毫米 → 参考像素 ——
interface View { cx: number; cz: number; s: number; ox: number; oy: number }
const FULL: View = { cx: 0, cz: 0, s: 380, ox: 960, oy: 450 };
const NEAR_A: View = { cx: ZONES[0].x, cz: 0, s: 640, ox: 960, oy: 450 };
const OPEN: View = { cx: -1.05, cz: 0, s: 640, ox: 960, oy: 450 };
const MINI: View = { cx: 0, cz: 0, s: 190, ox: 470, oy: 450 };
const mixView = (a: View, b: View, u: number): View => ({
  cx: lerp(a.cx, b.cx, u), cz: lerp(a.cz, b.cz, u), s: Math.exp(lerp(Math.log(a.s), Math.log(b.s), u)), ox: lerp(a.ox, b.ox, u), oy: lerp(a.oy, b.oy, u),
});
const P = (v: View, x: number, z: number): Pt => [v.ox + (x - v.cx) * v.s, v.oy + (z - v.cz) * v.s];

const OUTLINE: [number, number][] = Array.from({ length: 96 }, (_, i) => {
  const th = (i / 96) * Math.PI * 2;
  const w = 1 + TISSUE.a2 * Math.sin(2 * th + TISSUE.p2) + TISSUE.a3 * Math.sin(3 * th + TISSUE.p3) + TISSUE.a5 * Math.sin(5 * th + TISSUE.p5);
  return [TISSUE.rx * w * Math.cos(th), TISSUE.rz * w * Math.sin(th)];
});

/** 预先画好的电极栅格：220 × 120 个小点 */
function makeGrid(color: string): HTMLCanvasElement {
  const c = document.createElement('canvas'); c.width = COLS * 8; c.height = ROWS * 8;
  const g = c.getContext('2d')!; g.fillStyle = color;
  for (let r = 0; r < ROWS; r++) for (let k = 0; k < COLS; k++) g.fillRect(k * 8 + 2, r * 8 + 2, 3, 3);
  return c;
}

const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-13, -13], [13, 13]], 3: [[-15, -15], [0, 0], [15, 15]], 4: [[-13, -13], [13, -13], [-13, 13], [13, 13]],
};
const num = (k: string) => Number(FACTS[k].value.replace(/,/g, ''));
const pairOf = (k: string) => FACTS[k].value.split(/\s*\/\s*/).map((v) => Number(v.replace(/,/g, '')));
/** 由“两两配对数”反推单元数：n(n-1)/2 = pairs */
function unitsFor(pairs: number): number {
  const n = Math.round((1 + Math.sqrt(1 + 8 * pairs)) / 2);
  if ((n * (n - 1)) / 2 !== pairs) throw new Error('pair count is not n choose 2');
  return n;
}

/** ending：'pull' = 全片的结尾（镜 13 定格后镜头拉起、接落版，M2-v2）；'plain' = 原来的结尾（镜 13 淡到黑场，落版另起）。
 *  定妆样片用 'plain'，和 M1b 存档逐帧对照；灰模没有三维画面，总是 'plain' */
export function createFilm(captions: Caption[], look: 'final' | 'sketch' = 'final', ending: 'pull' | 'plain' = 'pull'): Film {
  const PULL_END = look === 'final' && ending === 'pull';
  const S = buildSchedule(captions, PULL_END ? END_LEAD + END_CARD : END_CARD);
  const CAP = new Map(captions.map((c) => [c.id, c]));
  const shot = (key: string): Shot => { const s = S.shots.find((x) => x.key === key); if (!s) throw new Error('no shot ' + key); return s; };
  /** 全片结尾（M2-v2）：镜 13 结束后不经黑场，镜头拉起接落版；片名在拉起开始 END_LEAD 秒后浮出。落版起点照旧落在整帧上 */
  const OUT = PULL_END ? outro(shot('code'), END_LEAD) : null;
  const endCard = OUT ? Math.round((S.endCard + END_LEAD) * FILM_FPS) / FILM_FPS : S.endCard;
  // 灰模用的电极栅格图，用到时才画（没有页面的地方——比如构建声音时——也能建出影片）
  let gridDim: HTMLCanvasElement | undefined, gridBright: HTMLCanvasElement | undefined;
  const grid = () => (gridDim ??= makeGrid(INK.dim)), gridHi = () => (gridBright ??= makeGrid(INK.gray));
  if ((COLS * ROWS).toLocaleString('en-US') !== FACTS.electrodes.value) throw new Error('electrode grid does not match the paper value');

  // 发牌与计数：全部从烘焙场景里读，画面和模拟不会对不上
  const DEAL1 = PLAY.stims[0], DEAL3 = PLAY.stims.slice(1);
  const U_SINGLE = (DEAL1.t - PLAY_T0) / PLAY_RATE, U_TRIPLE = (DEAL3[0].t - PLAY_T0) / PLAY_RATE;
  const WIN0 = DEAL3[0].t + COUNT_DELAY_S, WIN1 = WIN0 + COUNT_WINDOW_S; // 发牌后多久起数、数多长（FACTS）
  const T5 = shot('deal').t0;
  const U_WIN_END = (WIN1 - PLAY_T0) / PLAY_RATE; // 从镜 5 开头起算
  // 计数窗结束后还要：牌移进读出区、“打出”淡入、停留、镜头淡出
  if (T5 + U_WIN_END + 3.0 > shot('play').t1) throw new Error('shot 6 is too short for the counting window');
  if (T5 + (WIN0 - PLAY_T0) / PLAY_RATE < shot('play').t0) throw new Error('counting window should open inside shot 6');
  if (PLAY_T0 + (shot('play').t1 - T5) * PLAY_RATE > PLAY.duration) throw new Error('play scenario is shorter than shots 5-6');
  if ((shot('chip').t1 - shot('open').t0) * COLD_RATE > COLD.duration) throw new Error('cold scenario is shorter than shots 1-2');
  // 成片镜头的长度跟着字幕走：垫在下面的示意数据够不够放，建片时一次查清，不等放到那一帧才报错
  if (look === 'final') {
    for (const r of rhythmRoom(shot('rhythm'))) if (r.room < 0) throw new Error(`shot 8 is ${(-r.room).toFixed(2)}s too long for its ${r.what}`);
    if ((shot('sttc').t1 - shot('p90').t0) * COLD_RATE > IDLE.duration) throw new Error('idle scenario is shorter than shots 10-11');
  }

  // 镜 11 的示意点图：单元数由论文的配对总数反推，连线数就是论文报告的配对数
  const [pairsB, totalB] = pairOf('sttcBefore'), [pairsA, totalA] = pairOf('sttcAfter');
  // 两幅用同一套点位（第 13 天多出来的几个点接在后面），只有配对不同
  const field = (n: number, pairs: number, salt: number) => {
    const pts: Pt[] = [];
    for (let i = 0; i < n; i++) { const r = Math.sqrt(rand(SEED, S_DOT, i * 2)), th = rand(SEED, S_DOT, i * 2 + 1) * Math.PI * 2; pts.push([r * Math.cos(th), r * Math.sin(th) * 0.86]); }
    const seen = new Set<number>(), lines: [number, number][] = [];
    for (let k = 0; lines.length < pairs && k < pairs * 400; k++) {
      const i = Math.floor(rand(SEED, S_PAIR + salt, k * 3) * n), j = Math.floor(rand(SEED, S_PAIR + salt, k * 3 + 1) * n);
      if (i === j) continue;
      const d = Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]);
      if (rand(SEED, S_PAIR + salt, k * 3 + 2) > Math.exp(-d / 0.28)) continue; // 近的更容易成对，纯属画面取舍
      const key = Math.min(i, j) * 1000 + Math.max(i, j);
      if (seen.has(key)) continue;
      seen.add(key); lines.push([i, j]);
    }
    if (lines.length !== pairs) throw new Error('could not place all pairs');
    return { pts, lines };
  };
  // 只有灰模的镜 11 用得到这两幅点图；成片不用，就不算
  const [FIELD_B, FIELD_A] = look === 'sketch' ? [field(unitsFor(totalB), pairsB, 0), field(unitsFor(totalA), pairsA, 50)] : [null, null];

  // 镜 8 的示意刺激序列：2 秒的时间窗
  const WIN_MS = 2000;
  // 高度按论文的刺激强度画在同一把尺上：奖励 50 mV；惩罚 10–300 mV 随机（满格 = 300 mV）
  const COMB = Array.from({ length: Math.floor(WIN_MS / (1000 / num('rewardHz'))) }, (_, i) => ({ t: (i + 0.5) * (1000 / num('rewardHz')), h: REWARD_MV / MV_MAX }));
  const SCATTER: { t: number; h: number }[] = [];
  for (let t = 60, k = 0; ; k++) {
    SCATTER.push({ t, h: (MV_MIN + (MV_MAX - MV_MIN) * rand(SEED, S_AMP, k)) / MV_MAX });
    t += GAP_MIN * 1000 * Math.pow(GAP_MAX / GAP_MIN, rand(SEED, S_GAP, k)); // 间隔在 10–3000 ms 之间取（对数均匀），示意
    if (t > WIN_MS - 20) break;
  }

  function stillList(): { id: string; t: number }[] {
    const at = (key: string, u: number, tag = '') => ({ id: `${String(shot(key).n).padStart(2, '0')}${tag}-${key}`, t: Math.round((shot(key).t0 + u) * FILM_FPS) / FILM_FPS });
    const part = (key: string, i: number) => shot(key).parts[i] - shot(key).t0;
    return [
      at('open', 4.9), at('chip', 5.2), at('loops', 6.2), at('map', 5.6, 'a'), at('map', part('map', 1) + 2.475, 'b'),
      at('deal', U_SINGLE + 0.4, 'a'), at('deal', U_TRIPLE + 0.05, 'b'), at('play', 3.2, 'a'), at('play', 7.4, 'b'), at('rule', 5.5),
      at('rhythm', 4.6, 'a'), at('rhythm', part('rhythm', 1) + 4.2, 'b'), at('rounds', 3.9), at('p90', 5), at('sttc', 1.9, 'a'), at('sttc', 3.0, 'b'), at('sttc', 6, 'c'),
      at('multi', part('multi', 1) - 0.6, 'a'), at('multi', part('multi', 2) - 0.6, 'b'), at('multi', shot('multi').t1 - shot('multi').t0 - 1, 'c'),
      at('code', 8.0), ...(OUT ? [{ id: '13b-outro', t: Math.round((S.endCard + 1.2) * FILM_FPS) / FILM_FPS }] : []),
      { id: '14-end', t: Math.round((endCard + 3) * FILM_FPS) / FILM_FPS },
    ];
  }

  /** 可复现性检查要抽查的时刻：每个镜头的起点、（全片结尾）拉起的起点、落版起点 */
  // 拉起那段多抽一帧：0.9 秒时三个词刚退完、补偿层还在退（审查发现过这里一帧跳变）
  const marks = [...S.shots.map((x) => x.t0), ...(OUT ? [S.endCard, Math.round((S.endCard + 0.9) * FILM_FPS) / FILM_FPS] : []), endCard];

  // 已经做到成片质量的镜头。没列在这里的仍画灰模草稿
  const FINAL: Record<string, FinalShot> = look === 'sketch' ? {} : {
    ...opening(shot('open'), shot('chip')), rhythm: rhythmShot, p90, sttc: sttc(shot('p90')),
    // M2 新做的镜头：各自一个文件，还没做好的返回空表（仍画灰模）
    ...shot3(shot), ...shot4(shot), ...shot56(shot), ...shot7(shot), ...shot9(shot), ...shot12(shot), ...shot13(shot),
  };
  const current = (T: number) => S.shots.find((x) => T >= x.t0 && T < x.t1);
  /** 相邻镜头之间短暂淡出淡入；镜头连着的地方不断开：1→2、5→6 是连续推拉，成片里 10→11 背后是同一层世界 */
  const JOINS = look === 'final' ? [['open', 'chip'], ['deal', 'play'], ['p90', 'sttc'], ...(OUT ? [['code', 'outro']] : [])] : [['open', 'chip'], ['deal', 'play']];
  const alphaOf = (sh: Shot, T: number): number => {
    const a0 = JOINS.some((j) => j[1] === sh.key) ? 1 : smooth(ramp(T, sh.t0, sh.t0 + SHOT_FADE));
    const a1 = JOINS.some((j) => j[0] === sh.key) ? 1 : 1 - smooth(ramp(T, sh.t1 - SHOT_FADE, sh.t1));
    return Math.min(a0, a1);
  };
  function world(T: number, e: FilmEnv): WorldPlan | null {
    const sh = current(T);
    if (sh) return FINAL[sh.key] ? FINAL[sh.key].world(T - sh.t0, sh, T, e, alphaOf(sh, T)) : null;
    if (OUT && T >= S.endCard) return OUT.world(T, e);
    return look === 'final' && T >= S.endCard ? endWorld(T - S.endCard) : null;
  }

  function draw(T: number, e: FilmEnv): void {
    const { sk, ui } = e;
    sk.clear(); ui.reset(); sk.ga = 1;
    for (const q of S.cues) {
      const a = fade(T, q.in, q.in + FADE_IN, q.out - FADE_OUT, q.out);
      if (a > 0) { const c = CAP.get(q.id)!; ui.caption(c.zh, c.en, a, e.lang, q.id === 's10' && sk.dual ? 880 : 1240); }
    }
    const sh = current(T), fin = sh ? FINAL[sh.key] : undefined;
    if (sh) {
      const A = alphaOf(sh, T);
      sk.ga = A;
      if (fin) fin.ui(T - sh.t0, sh, T, e, A); else SHOTS[sh.key](T - sh.t0, sh, T, e, A);
      sk.ga = 1;
    }
    if (OUT && !sh && T >= S.endCard) OUT.ui(T, e);
    const aEnd = smooth(ramp(T, endCard + 0.1, endCard + 0.8));
    ui.endCard(aEnd);
    // 落版后面那层世界也是示意模拟，角标照样在。全片结尾（拉起）时角标一直满着，从落版开始的那一帧原地换字（shot13.ts 的 outro）
    if (look !== 'sketch' && (OUT ? T >= endCard : aEnd > 0)) ui.sim(OUT ? 1 : aEnd, true);
    // 草稿水印：灰模镜头的每一帧都在；成片质量的镜头和落版不带
    if (fin || (look === 'final' && !sh)) return;
    const mark = sh ? `${K.shot[0]} ${sh.n} / ${S.shots.length}　` : '';
    sk.text(mark + K.draft[0], 1824, 50, { align: 'right', size: 22, fill: INK.gray });
    sk.text((sh ? `${K.shot[1]} ${sh.n} / ${S.shots.length}  ` : '') + K.draft[1], 1824, 77, { align: 'right', size: 20, fill: INK.gray });
  }

  // ———————————— 俯视图里反复用到的零件 ————————————
  function chip(e: FilmEnv, v: View, gridA = 0.5, scanRows = 0, scanA = 0): void {
    const [x, y] = P(v, -SENSE_W / 2, -SENSE_H / 2), w = SENSE_W * v.s, h = SENSE_H * v.s;
    e.sk.image(grid(), x, y, w, h, gridA);
    if (scanRows > 0) e.sk.image(gridHi(), x, y, w, h, scanA, (h * scanRows) / ROWS);
    e.sk.rect(x, y, w, h, { stroke: INK.dim, lw: 1.5 });
  }
  function tissue(e: FilmEnv, v: View, a = 1): void {
    e.sk.poly(OUTLINE.map(([x, z]) => P(v, x, z)), { stroke: INK.gray, lw: 1.5, fill: 'rgba(132,147,166,0.07)', a });
  }
  const glow = { buf: new Float32Array(0) };
  /** 神经元：灰点；放电时变琥珀色。key 为空时只画灰点 */
  function neurons(e: FilmEnv, v: View, key: string | null, tau: number, rate: number, a = 1): void {
    const { L, sk } = e;
    if (glow.buf.length !== L.n) glow.buf = new Float32Array(L.n);
    const g = glow.buf; g.fill(0);
    if (key) e.src[key].addGlow(tau, rate, g);
    for (let i = 0; i < L.n; i++) {
      const [x, y] = P(v, L.pos[i * 3], L.pos[i * 3 + 2]);
      if (x < -20 || x > 1940 || y < -20 || y > 1100) continue;
      const r = Math.max(1.5, L.rad[i] * v.s * 0.85);
      sk.circle(x, y, r, { fill: INK.dim, a });
      if (g[i] > 0.04) sk.circle(x, y, r * (1.15 + 0.35 * Math.min(g[i], 2)), { fill: INK.amber, a: a * Math.min(1, g[i] * 1.4) });
    }
  }
  /** 刺激：青色小方块，随后一圈方框向外散开（发牌和镜 4 的测绘刺激都画） */
  function stims(e: FilmEnv, v: View, key: string, tau: number, rate: number): void {
    for (const s of e.src[key].stims(tau, 1.8 * rate)) {
      const age = (tau - s.t) / rate, [x, y] = P(v, s.x, s.z), hw = SITE_HALF * v.s, k = Math.exp(-age / 0.4);
      e.sk.rect(x - hw, y - hw, hw * 2, hw * 2, { fill: INK.cyan, a: k });
      const r = hw + 10 + age * 70;
      e.sk.rect(x - r, y - r, r * 2, r * 2, { stroke: INK.cyan, lw: 2, a: k * 0.7 });
    }
  }
  function zone(e: FilmEnv, v: View, zi: number, a: number, strong = false): void {
    const z = ZONES[zi], [x, y] = P(v, z.x - ZONE_HALF, z.z - ZONE_HALF), w = ZONE_HALF * 2 * v.s;
    e.sk.rect(x, y, w, w, { stroke: INK.white, lw: strong ? 3.5 : 1.75, a });
    e.sk.text(z.id, x + 2, y - 10, { mono: true, weight: 500, size: 26, a });
  }
  function site(e: FilmEnv, v: View, zi: number, card: number, a: number, active = false): void {
    const [sx, sz] = sitePos(zi, card), d = CARD_DIR[card], z = ZONES[zi], [x, y] = P(v, sx, sz), hw = SITE_HALF * v.s;
    const p0 = P(v, z.x + d[0] * ZONE_HALF, z.z + d[1] * ZONE_HALF), p1 = P(v, sx - d[0] * SITE_HALF, sz - d[1] * SITE_HALF);
    e.sk.line(p0[0], p0[1], p1[0], p1[1], { stroke: INK.gray, lw: 1, a: a * 0.8 });
    e.sk.rect(x - hw, y - hw, hw * 2, hw * 2, { stroke: active ? INK.white : INK.gray, lw: active ? 2.25 : 1.25, a: a * (active ? 1 : 0.85) });
  }
  function allSites(e: FilmEnv, v: View, a: number, active: (zi: number, c: number) => boolean = () => false): void {
    for (let zi = 0; zi < 3; zi++) for (const c of [4, 3, 2, 1]) site(e, v, zi, c, a, active(zi, c));
  }
  /** 一张牌：冷白线框加 1–4 个点。(x, y) 是牌的中心 */
  function card(sk: Sketch, x: number, y: number, value: number, a: number, sc = 1, hot = false): void {
    const w = 84 * sc, h = 118 * sc;
    sk.rect(x - w / 2, y - h / 2, w, h, { fill: INK.panel, stroke: hot ? INK.cyan : INK.white, lw: hot ? 4 : 2, r: 7 * sc, a });
    sk.text(String(value), x - w / 2 + 9 * sc, y - h / 2 + 27 * sc, { mono: true, weight: 500, size: Math.max(20, 24 * sc), a });
    for (const [px, py] of PIPS[value]) sk.circle(x + px * sc, y + (py + 10) * sc, 6.5 * sc, { fill: INK.white, a });
  }
  /** 计数柱：(x, yBottom) 是柱子左下角；满格 = max */
  function bar(sk: Sketch, x: number, yBottom: number, value: number, max: number, a: number, locked = false): void {
    const H = 150, fh = Math.round((Math.min(value, max) / max) * H);
    sk.rect(x, yBottom - H, 16, H, { fill: INK.panel, stroke: INK.gray, lw: 1.25, a });
    sk.rect(x, yBottom - fh, 16, fh, { fill: locked ? INK.white : INK.gray, a });
    sk.text(String(value), x, yBottom - H - 12, { mono: true, weight: 500, size: locked ? 38 : 30, a });
  }
  /** 刺激节律的小图形：regular = 等距梳齿，否则疏密高低都不规则 */
  function rhythm(sk: Sketch, x: number, y: number, w: number, h: number, regular: boolean, a: number, salt = 0): void {
    sk.line(x, y, x + w, y, { stroke: INK.cyan, lw: 1.25, a: a * 0.6 });
    // 小图标只表示节律；高度不暗示奖励更强（论文里奖励 50 mV，惩罚 10–300 mV）
    if (regular) { for (let i = 0; i < 9; i++) { const px = x + ((i + 0.5) / 9) * w; sk.line(px, y, px, y - h * 0.4, { stroke: INK.cyan, lw: 2.5, a }); } return; }
    for (let i = 0; i < 5; i++) {
      const px = x + (0.06 + 0.88 * rand(SEED, S_BOX + salt, i * 2)) * w;
      sk.line(px, y, px, y - h * (0.12 + 0.88 * rand(SEED, S_BOX + salt, i * 2 + 1)), { stroke: INK.cyan, lw: 2.5, a });
    }
  }
  /** 镜 4 用：每个神经元在触发之后第一次放电的时刻（只算一次，结果只取决于烘焙数据） */
  const firstMemo: { v: Float32Array | null } = { v: null };
  function firstAfterTrigger(e: FilmEnv): Float32Array {
    if (firstMemo.v) return firstMemo.v;
    const f = new Float32Array(e.L.n).fill(Infinity), { st, sn } = e.raw.map;
    for (let i = 0; i < st.length; i++) if (st[i] >= MAP_TRIGGER && st[i] < f[sn[i]]) f[sn[i]] = st[i];
    return (firstMemo.v = f);
  }
  const counts = (e: FilmEnv, key: string, t0: number, t1: number) => e.zoneMask.map((m) => (t1 > t0 ? e.src[key].count(m, t0, t1) : 0));
  /** 镜 5 结尾和镜 6 里三张牌停放的位置：刺激位外侧；外侧挨着邻区放不下时改放上方 */
  function dealtCardPos(v: View, zi: number, c: number): Pt {
    const [x, y] = P(v, ...sitePos(zi, c));
    const crowded = (c === 3 && zi > 0) || (c === 2 && zi < 2);
    const d = crowded ? [0, -1] : CARD_DIR[c];
    return [x + d[0] * 78, y + d[1] * 92];
  }

  /** 镜 1 结尾停在画面上的东西：牌、计数柱和说明。镜 2 开头接着画，再淡出，不在交接处一帧消失 */
  function openExtras(e: FilmEnv, v: View, tau: number, k: number, aCard: number, aCount: number, hot: boolean): void {
    const d = COLD.stims[0], [sx, sy] = P(v, ...sitePos(d.zone, d.card));
    card(e.sk, lerp(sx + 520, sx + 120, k), sy + 10, d.card, aCard, 1, hot);
    const zp = P(v, ZONES[d.zone].x + ZONE_HALF, ZONES[d.zone].z + ZONE_HALF);
    bar(e.sk, zp[0] + 12, zp[1], counts(e, 'cold', d.t + COUNT_DELAY_S, tau)[d.zone], 40, aCount);
    e.sk.label([STR.countZh, STR.countEn], zp[0] + 44, zp[1] - 30, { size: 22, a: aCount });
    e.sk.label(K.finalNote, 1824, 132, { size: 22, align: 'right', fill: INK.gray, a: 0.9 * aCard });
  }
  /** 带深色底的标注，压在网格和轮廓上也读得清 */
  function tag(sk: Sketch, pair: readonly string[], x: number, y: number, a: number, size = 24, align: CanvasTextAlign = 'left'): void {
    const w = Math.max(sk.width(pair[0], { size, weight: 500 }), sk.width(pair[1], { size: Math.round(size * 0.82) })) + 16;
    const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w + 8 : x - 8;
    sk.rect(x0, y - size - 4, w, size * 2 + 14, { fill: INK.void, a: a * 0.8 });
    sk.label(pair, x, y, { size, align, a });
  }

  // ———————————— 13 个镜头 ————————————
  type ShotFn = (u: number, sh: Shot, T: number, e: FilmEnv, A: number) => void;
  const SHOTS: Record<string, ShotFn> = {
    // 镜 1：冷开场。一张牌 → 一次青色刺激 → 琥珀色回应 → 计数
    open(u, _sh, _T, e, A) {
      const { sk, ui } = e, v = OPEN, tau = u * COLD_RATE, d = COLD.stims[0], uDeal = d.t / COLD_RATE;
      chip(e, v, 0.45); tissue(e, v); neurons(e, v, 'cold', tau, COLD_RATE); stims(e, v, 'cold', tau, COLD_RATE);
      const aN = fade(u, 0.4, 0.9, 5.4, 5.8);
      sk.rect(80, 150, 520, 150, { fill: INK.void, a: aN * 0.82 });
      sk.label([STR.tissueZh, STR.tissueEn], 96, 190, { size: 25, a: aN });
      sk.label([STR.flashZh, STR.flashEn], 96, 262, { size: 22, a: aN });
      site(e, v, d.zone, d.card, smooth(ramp(u, 1.5, 1.9)), u >= uDeal);
      const aC = smooth(ramp(u, 3.0, 3.4));
      zone(e, v, d.zone, aC);
      openExtras(e, v, tau, easeOut(ramp(u, 1.2, 2.1)), smooth(ramp(u, 1.2, 1.5)), aC, u >= uDeal - 0.1 && u < uDeal + 0.7);
      ui.sim(A); ui.slow(slowLabel(COLD_RATE), A);
    },

    // 镜 2：拉开到整片芯片，电极一行一行扫亮，数到 26,400
    chip(u, _sh, T, e, A) {
      const { sk, ui } = e, v = mixView(OPEN, FULL, easeInOut(ramp(u, 0, 1.6))), tau = (T - shot('open').t0) * COLD_RATE;
      const rows = Math.floor(ROWS * ramp(u, 1.5, 4.7)), done = smooth(ramp(u, 4.7, 5.4));
      chip(e, v, 0.45, rows, lerp(0.95, 0.35, done)); tissue(e, v); neurons(e, v, 'cold', tau, COLD_RATE); stims(e, v, 'cold', tau, COLD_RATE);
      const d = COLD.stims[0], aOld = 1 - smooth(ramp(u, 0.2, 1.0));
      zone(e, v, d.zone, aOld); site(e, v, d.zone, d.card, aOld, true);
      openExtras(e, v, tau, 1, aOld, aOld, false);
      const aL = smooth(ramp(u, 1.3, 1.7));
      sk.rect(80, 112, 640, 196, { fill: INK.void, a: aL * 0.85 });
      const n = (rows * COLS).toLocaleString('en-US');
      sk.text(n, 96, 186, { mono: true, weight: 500, size: 64, a: aL });
      sk.label(K.electrodes, 96 + sk.width(FACTS.electrodes.value, { mono: true, weight: 500, size: 64 }) + 22, 160, { size: 24, a: aL });
      sk.label([STR.chipZh, STR.chipEn], 96, 242, { size: 24, a: aL });
      ui.scale(0.5 * v.s, A * smooth(ramp(u, 1.7, 2.1)));
      ui.sim(A); ui.slow(slowLabel(COLD_RATE), A);
    },

    // 镜 3：剖面示意。两个回路依次画出
    loops(u, _sh, _T, e) {
      const { sk } = e, a0 = smooth(ramp(u, 0.1, 0.6));
      sk.ellipse(960, 232, 430, 76, { stroke: INK.gray, lw: 2, fill: 'rgba(132,147,166,0.08)', a: a0 });
      for (let i = 0; i < 46; i++) {
        const r = Math.sqrt(rand(SEED, S_TDOT, i * 2)) * 0.9, th = rand(SEED, S_TDOT, i * 2 + 1) * Math.PI * 2;
        sk.circle(960 + r * 430 * Math.cos(th), 232 + r * 76 * Math.sin(th), 4, { fill: INK.dim, a: a0 });
      }
      sk.rect(520, 384, 880, 34, { stroke: INK.dim, lw: 1.5, a: a0 });
      for (let i = 0; i < 26; i++) sk.rect(548 + i * 33, 392, 14, 14, { fill: INK.gray, a: a0 });
      sk.rect(700, 572, 520, 150, { stroke: INK.white, lw: 2, r: 6, a: a0 });
      sk.label(K.rules, 960, 644, { size: 28, align: 'center', a: a0 });
      sk.label(K.tissue, 200, 228, { size: 26, a: a0 });
      sk.label(K.electrodeRow, 200, 398, { size: 26, a: a0 });
      sk.label(K.computer, 200, 644, { size: 26, a: a0 });
      // 回路 1：组织 ⇄ 电极
      const s1 = ramp(u, 1.3, 2.0), l1 = ramp(u, 2.2, 2.9);
      sk.arrow(840, 380, 840, 314, { stroke: INK.cyan, lw: 3, prog: s1 });
      sk.label(K.speak, 818, 342, { size: 24, align: 'right', a: smooth(s1) });
      sk.arrow(1080, 314, 1080, 380, { stroke: INK.amber, lw: 3, prog: l1 });
      sk.label(K.listen, 1102, 342, { size: 24, a: smooth(l1) });
      // 回路 2：电极 ⇄ 计算机
      const s2 = ramp(u, 3.5, 4.3), l2 = ramp(u, 4.5, 5.3);
      sk.arrow(1080, 424, 1080, 566, { stroke: INK.white, lw: 3, prog: s2 });
      sk.label(K.records, 1102, 492, { size: 24, a: smooth(s2) });
      sk.arrow(840, 566, 840, 424, { stroke: INK.white, lw: 3, prog: l2 });
      sk.label(K.commands, 818, 492, { size: 24, align: 'right', a: smooth(l2) });
      sk.label(K.schematic, 1824, 132, { size: 22, align: 'right', fill: INK.gray });
    },

    // 镜 4：慢放。一次测绘刺激后，近处先放电、周围一片随后响应；再交代读出区和刺激位落在哪。
    // 测绘点故意放在离牌局区域远的地方：怎么从这张图选刺激位和读出区，本片不作表述
    map(u, sh, _T, e, A) {
      const { sk, ui } = e, v = FULL, tau = u * MAP_RATE, uTrig = MAP_TRIGGER / MAP_RATE, p2 = sh.parts[1] - sh.t0, trig = MAP.stims[0];
      chip(e, v, 0.45); tissue(e, v); neurons(e, v, 'map', tau, MAP_RATE); stims(e, v, 'map', tau, MAP_RATE);
      const [fx, fy] = P(v, trig.x, trig.z), r1 = 0.14 * v.s, r2 = 0.37 * v.s;
      const aF = fade(u, uTrig + 0.5, uTrig + 0.9, p2 - 0.5, p2), aL = fade(u, uTrig + 1.5, uTrig + 1.9, p2 - 0.5, p2);
      // 慢放里一闪就过，所以放过电的点留一圈细环，先后顺序才看得出来。
      // 细环带到后半（调淡、不再新增）：刺激位和读出区是落在这张图上的
      const first = firstAfterTrigger(e), aRing = lerp(1, 0.4, smooth(ramp(u, p2 - 0.5, p2))), tauR = Math.min(tau, p2 * MAP_RATE);
      for (let i = 0; i < e.L.n; i++) {
        if (first[i] > tauR) continue;
        const [x, y] = P(v, e.L.pos[i * 3], e.L.pos[i * 3 + 2]);
        sk.circle(x, y, Math.max(1.5, e.L.rad[i] * v.s * 0.85) + 3.5, { stroke: INK.amber, lw: 1.5, a: aRing * 0.8 * smooth(ramp(tauR, first[i], first[i] + 0.2 * MAP_RATE)) });
      }
      sk.circle(fx, fy, r1, { stroke: INK.white, lw: 1.5, dash: [6, 6], a: aF });
      sk.line(fx - r1 * 0.7, fy - r1 * 0.7, fx - r2 - 24, fy - r2 * 0.55, { stroke: INK.white, lw: 1.25, a: aF * 0.7 });
      tag(sk, K.first, fx - r2 - 30, fy - r2 * 0.55 + 8, aF, 24, 'right');
      sk.circle(fx, fy, r2, { stroke: INK.white, lw: 1.5, dash: [6, 6], a: aL });
      tag(sk, K.later, fx + r2 + 26, fy + 8, aL);
      tag(sk, K.mapStim, fx - r2 - 30, fy + r2 * 0.6, fade(u, uTrig - 0.2, uTrig + 0.2, p2 - 0.5, p2), 22, 'right');
      const aZ = smooth(ramp(u, p2 + 0.2, p2 + 0.9));
      for (let zi = 0; zi < 3; zi++) zone(e, v, zi, aZ);
      allSites(e, v, aZ);
      // 标注直接压在所指的东西上：读出区写在 B 框里面，刺激位指向 C 上方那一个
      const zb = P(v, ZONES[1].x - ZONE_HALF, ZONES[1].z - ZONE_HALF);
      sk.label(K.zone, zb[0] + 12, zb[1] + 34, { size: 24, a: aZ });
      const [cx, cy] = P(v, ...sitePos(2, 4)), hw = SITE_HALF * v.s;
      sk.line(cx - hw - 4, cy, cx - hw - 40, cy, { stroke: INK.white, lw: 1.25, a: aZ * 0.8 });
      tag(sk, K.site, cx - hw - 48, cy + 4, aZ, 24, 'right');
      ui.sim(A); ui.slow(slowLabel(MAP_RATE), A);
    },

    // 镜 5：四张牌对四个方位；一张牌 = 一处电脉冲；拉开，A、B、C 各发一张
    deal(u, _sh, _T, e, A) {
      const { sk, ui } = e, v = mixView(NEAR_A, FULL, easeInOut(ramp(u, 3.9, 5.0))), tau = PLAY_T0 + u * PLAY_RATE;
      chip(e, v, 0.45); tissue(e, v); neurons(e, v, 'play', tau, PLAY_RATE); stims(e, v, 'play', tau, PLAY_RATE);
      for (let zi = 0; zi < 3; zi++) zone(e, v, zi, 1);
      allSites(e, v, 0.85, (zi, c) => (u >= U_SINGLE && u < 4.4 && zi === DEAL1.zone && c === DEAL1.card) || (u >= U_TRIPLE && DEAL3.some((d) => d.zone === zi && d.card === c)));
      // 四张牌滑到上、左、右、下四个刺激位旁边
      const aFour = 1 - smooth(ramp(u, 3.6, 4.0)), [zx, zy] = P(v, ZONES[0].x, ZONES[0].z);
      [4, 3, 2, 1].forEach((c, i) => {
        const [x, y] = P(v, ...sitePos(0, c)), d = CARD_DIR[c];
        // 右边那张放到刺激位正下方，免得看起来夹在 A、B 两区中间
        const tx = c === 2 ? x : d[0] ? x + d[0] * 100 : x + 104, ty = c === 2 ? y + 104 : y, t0 = 0.3 + i * 0.5, k = easeOut(ramp(u, t0, t0 + 0.6));
        card(sk, lerp(zx, tx, k), lerp(zy, ty, k), c, aFour * smooth(ramp(u, t0, t0 + 0.25)), lerp(0.7, 1, k), c === DEAL1.card && u >= U_SINGLE - 0.15 && u < U_SINGLE + 0.7);
      });
      const aOne = fade(u, U_SINGLE - 0.5, U_SINGLE - 0.1, 3.5, 3.9), [ux, uy] = P(v, ...sitePos(DEAL1.zone, DEAL1.card));
      sk.label(K.dealOne, ux - 60, uy - 6, { size: 24, align: 'right', a: aOne });
      // 拉开后：A、B、C 各发一张
      DEAL3.forEach((d, i) => {
        const [tx, ty] = dealtCardPos(v, d.zone, d.card), [cx, cy] = P(v, ZONES[d.zone].x, ZONES[d.zone].z);
        const t0 = U_TRIPLE - 1.2 + i * 0.12, k = easeOut(ramp(u, t0, t0 + 0.6));
        card(sk, lerp(cx, tx, k), lerp(cy, ty, k), d.card, smooth(ramp(u, t0, t0 + 0.25)), lerp(0.6, 0.86, k), u >= U_TRIPLE - 0.1 && u < U_TRIPLE + 0.6);
      });
      ui.chapter(0, A); ui.sim(A); ui.slow(slowLabel(PLAY_RATE), A);
    },

    // 镜 6：数各读出区的放电次数；最多的区，就算打出它那张牌
    play(u, sh, T, e, A) {
      const { sk, ui } = e, v = FULL, tau = PLAY_T0 + (T - T5) * PLAY_RATE, uEnd = T5 + U_WIN_END - sh.t0;
      chip(e, v, 0.45); tissue(e, v); neurons(e, v, 'play', tau, PLAY_RATE); stims(e, v, 'play', tau, PLAY_RATE);
      const now = counts(e, 'play', WIN0, Math.min(tau, WIN1)), final = counts(e, 'play', WIN0, WIN1), top = final.indexOf(Math.max(...final));
      const lock = smooth(ramp(u, uEnd + 0.2, uEnd + 0.7));
      allSites(e, v, 0.85, (zi, c) => DEAL3.some((d) => d.zone === zi && d.card === c));
      const aBar = smooth(ramp(u, 0, 0.3));
      for (let zi = 0; zi < 3; zi++) {
        zone(e, v, zi, zi === top ? 1 : lerp(1, 0.5, lock), zi === top && lock > 0.5);
        const zp = P(v, ZONES[zi].x + ZONE_HALF, ZONES[zi].z + ZONE_HALF);
        bar(sk, zp[0] + 10, zp[1], now[zi], 60, aBar * (zi === top ? 1 : lerp(1, 0.45, lock)), zi === top && lock > 0.5);
      }
      // 计数窗的进度
      const aW = fade(u, 0, 0.4, uEnd + 0.2, uEnd + 0.7), prog = ramp(tau, WIN0, WIN1);
      sk.rect(770, 92, 380, 78, { fill: INK.void, a: aW * 0.85 });
      sk.label(K.window, 960, 122, { size: 22, align: 'center', a: aW });
      sk.rect(790, 160, 340, 5, { fill: INK.dim, a: aW }); sk.rect(790, 160, 340 * prog, 5, { fill: INK.white, a: aW });
      DEAL3.forEach((d) => {
        const [x0, y0] = dealtCardPos(v, d.zone, d.card), [cx, cy] = P(v, ZONES[d.zone].x, ZONES[d.zone].z);
        const k = d.zone === top ? easeInOut(ramp(u, uEnd + 0.7, uEnd + 1.5)) : 0;
        card(sk, lerp(x0, cx, k), lerp(y0, cy, k), d.card, d.zone === top ? 1 : lerp(1, 0.45, lock), lerp(0.86, 1.05, k), k > 0.98);
      });
      const zt = P(v, ZONES[top].x - ZONE_HALF, ZONES[top].z - ZONE_HALF);
      sk.label(K.played, zt[0] + 44, zt[1] - 36, { size: 24, a: smooth(ramp(u, uEnd + 1.4, uEnd + 1.8)) });
      ui.chapter(1, A); ui.sim(A); ui.slow(slowLabel(PLAY_RATE), A);
    },

    // 镜 7：计算机一侧。打出的牌和这一轮最大的牌比一比
    rule(u, _sh, _T, e, A) {
      const { sk, ui } = e, final = counts(e, 'play', WIN0, WIN1), top = final.indexOf(Math.max(...final));
      const played = DEAL3.find((d) => d.zone === top)!.card, best = Math.max(...DEAL3.map((d) => d.card)), ok = played === best;
      const a0 = smooth(ramp(u, 0.1, 0.5));
      sk.rect(240, 150, 1440, 600, { stroke: INK.gray, lw: 1.5, r: 8, a: a0 });
      sk.label(K.computer, 272, 200, { size: 26, a: a0 });
      sk.label(K.dealt, 590, 276, { size: 24, align: 'center', a: a0 });
      DEAL3.forEach((d, i) => {
        const x = 430 + i * 160, isTop = d.zone === top, dim = isTop ? 1 : lerp(1, 0.5, smooth(ramp(u, 1.0, 1.5)));
        sk.text(ZONES[d.zone].id, x, 360, { mono: true, weight: 500, size: 26, align: 'center', a: a0 * dim });
        card(sk, x, 446, d.card, a0 * dim, 1, isTop && u > 1.2);
        sk.text(String(final[d.zone]), x, 552, { mono: true, weight: 500, size: 30, align: 'center', a: a0 * dim });
        sk.text(K.spikes[0], x, 582, { size: 20, align: 'center', a: a0 * dim * 0.85 });
        sk.text(K.spikes[1], x, 606, { size: 20, align: 'center', a: a0 * dim * 0.85 });
        if (isTop) sk.label(K.firesMost, x, 650, { size: 22, align: 'center', a: smooth(ramp(u, 1.0, 1.5)) });
      });
      const aP = smooth(ramp(u, 1.7, 2.2));
      sk.arrow(840, 446, 920, 446, { stroke: INK.white, lw: 2, prog: ramp(u, 1.5, 1.9) });
      sk.label(K.playedCard, 1010, 276, { size: 24, align: 'center', a: aP });
      card(sk, 1010, 446, played, aP, 1.15);
      const aH = smooth(ramp(u, 2.5, 3.0));
      sk.label(K.highest, 1390, 276, { size: 24, align: 'center', a: aH });
      card(sk, 1390, 446, best, aH, 1.15);
      const aV = smooth(ramp(u, 3.4, 3.9));
      sk.line(1172, 436, 1228, 436, { stroke: INK.white, lw: 5, a: aV }); sk.line(1172, 458, 1228, 458, { stroke: INK.white, lw: 5, a: aV });
      if (!ok) sk.line(1184, 478, 1216, 416, { stroke: INK.white, lw: 5, a: aV });
      sk.label(ok ? K.verdictRight : K.verdictWrong, 1200, 618, { size: 28, align: 'center', a: aV });
      sk.label(K.picked, 1200, 706, { size: 22, align: 'center', fill: INK.gray, a: aV * 0.9 });
      ui.sim(A);
    },

    // 镜 8：同一机位，前半“奖励”、后半“惩罚”
    rhythm(u, sh, _T, e, A) {
      const { sk, ui } = e, p2 = sh.parts[1] - sh.t0, second = u >= p2, u2 = u - p2, v = MINI;
      const aNote = smooth(ramp(u, 0.3, 0.8));
      sk.label([STR.namingZh, STR.namingEn], 470, 120, { size: 22, a: aNote * 0.95 });
      // 左：芯片小俯视图，12 个刺激位
      chip(e, v, 0.4); tissue(e, v); neurons(e, v, null, 0, 1, 0.8);
      for (let zi = 0, k = 0; zi < 3; zi++) for (const c of [4, 3, 2, 1]) {
        const [x, y] = P(v, ...sitePos(zi, c)), hw = 9;
        let lit: number;
        if (!second) lit = 0.92 * fade(u, 0.6, 1.1, p2 - 0.4, p2 - 0.1); // 稳定亮着，不闪
        else { // 每个刺激位各按各的时间亮，强弱不一；起落平缓
          const q = u2 / 0.7 + rand(SEED, S_SITE_ON + k, 9999), slot = Math.floor(q), ph = q - slot, on = rand(SEED, S_SITE_ON + k, slot) < 0.45;
          lit = on ? (0.3 + 0.7 * rand(SEED, S_SITE_AMP + k, slot)) * fade(ph, 0.05, 0.3, 0.7, 0.95) * smooth(ramp(u2, 0.3, 0.6)) : 0;
        }
        sk.rect(x - hw, y - hw, hw * 2, hw * 2, { fill: INK.cyan, a: lit });
        sk.rect(x - hw, y - hw, hw * 2, hw * 2, { stroke: INK.gray, lw: 1.25, a: 0.9 });
        k++;
      }
      // 右：上下两栏，各有一条刺激时间条和一幅放电栅格图
      const X0 = 930, W = 890;
      const block = (y: number, reward: boolean, a: number, prog: number) => {
        sk.label(reward ? [STR.rewardZh, STR.rewardEn] : [STR.punishZh, STR.punishEn], X0, y + 26, { size: 24, a });
        sk.label(reward ? K.fixed : K.random, X0 + W, y + 26, { size: 22, align: 'right', a });
        // 刺激条：高度 = 刺激强度（同一把尺，满格 300 mV）
        const yS = y + 152, xMax = X0 + W * prog, HS = 90;
        sk.line(X0, yS, X0 + W, yS, { stroke: INK.dim, lw: 1.5, a });
        for (const p of reward ? COMB : SCATTER) { const x = X0 + (p.t / WIN_MS) * W; if (x <= xMax) sk.line(x, yS, x, yS - HS * p.h, { stroke: INK.cyan, lw: reward ? 2 : 3, a }); }
        // 放电栅格（示意）：两栏每行的放电数一样多，只有排列不同——奖励时排成竖列，惩罚时散开。
        // 论文没有报告刺激期间放电多少，所以这里不画多少之分
        const yR = y + 166, rows = 9, cols = Math.floor(COMB.length / 4);
        sk.rect(X0, yR, W, rows * 10 + 6, { stroke: INK.line, lw: 1, a });
        for (let r = 0; r < rows; r++) {
          for (let j = 0; j < cols; j++) {
            if (rand(SEED, S_RASTER + r, j) > 0.85) continue;
            const x = reward ? X0 + (COMB[j * 4 + 1].t / WIN_MS) * W + 3 + (rand(SEED, S_RASTER_X + r, j) - 0.5) * 3 : X0 + 6 + rand(SEED, S_RCOL + r, j) * (W - 12);
            if (x <= xMax) sk.line(x, yR + 5 + r * 10, x, yR + 12 + r * 10, { stroke: INK.amber, lw: 2, a });
          }
        }
        sk.text(`${K.fireRow[0]}　${K.fireRow[1]}`, X0, yR + rows * 10 + 34, { size: 20, fill: INK.gray, a });
      };
      block(170, true, second ? lerp(1, 0.4, smooth(ramp(u2, 0, 0.5))) : smooth(ramp(u, 0.5, 0.9)), ramp(u, 0.9, 3.4));
      if (second) block(474, false, smooth(ramp(u2, 0.2, 0.6)), ramp(u2, 0.6, 3.1));
      ui.chapter(2, A); ui.sim(A);
    },

    // 镜 9：轮次 001 → 240，每一轮留下一道细环
    rounds(u, sh, _T, e) {
      const { sk } = e, total = num('rounds'), k = ramp(u, 0.5, sh.t1 - sh.t0 - 1.4), n = Math.min(total, Math.max(1, Math.round(1 + (total - 1) * k * k * k)));
      sk.text(String(n).padStart(3, '0'), 200, 480, { mono: true, weight: 500, size: 170 });
      sk.text(`/ ${total}`, 536, 480, { mono: true, weight: 500, size: 44, fill: INK.gray });
      sk.label(K.roundUnit, 540, 388, { size: 26 });
      sk.label(K.eachRound, 204, 570, { size: 26 });
      for (let i = 0; i < n; i++) sk.circle(1290, 440, 30 + i * 1.3, { stroke: i === n - 1 ? INK.white : INK.gray, lw: i === n - 1 ? 1.75 : 1, a: i === n - 1 ? 1 : i % 20 === 19 ? 0.7 : 0.3 });
    },

    // 镜 10：论文数据卡（放电间隔）。背景的放电是示意模拟
    p90(u, _sh, _T, e, A) {
      const { sk, ui } = e, keep = sk.ga;
      sk.ga = keep * 0.4;
      chip(e, FULL, 0.45); tissue(e, FULL); neurons(e, FULL, 'idle', u * COLD_RATE, COLD_RATE);
      sk.ga = keep;
      ui.paperCard(A); ui.sim(A, true);
    },

    // 镜 11：论文数据卡（同步配对）。左右两幅点图只是示意
    sttc(u, _sh, _T, e) {
      const { sk } = e, a0 = smooth(ramp(u, 0.1, 0.6)), a1 = smooth(ramp(u, 1.5, 2.1));
      sk.rect(96, 118, 1728, 672, { fill: INK.panel, stroke: '#2A3542', lw: 1, a: a0 });
      sk.text(`${STR.paperTagZh}　${STR.paperTagEn}`, 136, 168, { size: 22, fill: INK.gray, a: a0 });
      sk.text(PAPER.citation, 1784, 168, { size: 22, fill: INK.gray, align: 'right', a: a0 });
      sk.text(K.sttcTitle[0] + K.sttcThr[0].replace('{v}', FACTS.sttcThreshold.value), 136, 220, { size: 30, weight: 500, a: a0 });
      sk.text(K.sttcTitle[1] + K.sttcThr[1].replace('{v}', FACTS.sttcThreshold.value), 136, 252, { size: 21, fill: 'rgba(230,237,245,0.8)', a: a0 });
      const panel = (f: ReturnType<typeof field> | null, cx: number, title: readonly string[], value: string, a: number) => {
        if (!f) return;
        const R = 150, q = (p: Pt): Pt => [cx + p[0] * R, 464 + p[1] * R];
        sk.label(title, cx, 300, { size: 24, align: 'center', a });
        // 配对线画得很淡、很细：它们是“哪两处放电同步”的统计，不是长出来的线路
        const many = f.lines.length > 100;
        for (const [i, j] of f.lines) { const p = q(f.pts[i]), r = q(f.pts[j]); sk.line(p[0], p[1], r[0], r[1], { stroke: INK.amber, lw: 1, dash: [3, 4], a: a * (many ? 0.14 : 0.9) }); }
        for (const p of f.pts) { const [x, y] = q(p); sk.circle(x, y, 2.6, { fill: INK.gray, a }); }
        sk.text(value, cx, 650, { mono: true, weight: 500, size: 30, align: 'center', a });
      };
      panel(FIELD_B, 400, K.before, FACTS.sttcBefore.value, a0);
      panel(FIELD_A, 880, K.after13, FACTS.sttcAfter.value, a1);
      sk.arrow(590, 464, 690, 464, { stroke: INK.gray, lw: 2, a: a1 });
      sk.label(K.sttcNote1, 640, 712, { size: 24, align: 'center', a: a1 });
      const x = 1150;
      sk.line(x - 40, 290, x - 40, 760, { stroke: '#2A3542', lw: 1, a: a0 });
      sk.label(K.sttcNote2, x, 316, { size: 23, a: a0 });
      sk.label(K.sttcIll, x, 398, { size: 23, a: a0 });
      sk.label(K.unitGloss, x, 480, { size: 22, a: a0 });
      sk.label(K.sttcGloss, x, 562, { size: 22, a: a0 });
      sk.label(K.sttcSrc, x, 644, { size: 22, a: a0 });
      sk.text(`${STR.paperPreZh}　${STR.paperPreEn}`, x, 742, { size: 20, fill: 'rgba(230,237,245,0.8)', a: a0 });
    },

    // 镜 12：从 1 个到 3 个。组织之间没有任何直连，全靠计算机转达
    multi(u, sh, _T, e) {
      const { sk } = e, pa = sh.parts[1] - sh.t0, pb = sh.parts[2] - sh.t0, ub = u - pa, uc = u - pb;
      const box = (cx: number, cy: number, name: string[], a: number) => {
        sk.rect(cx - 150, cy - 85, 300, 170, { stroke: INK.gray, lw: 1.5, r: 6, a });
        sk.ellipse(cx, cy + 12, 104, 44, { stroke: INK.gray, lw: 1.5, fill: 'rgba(132,147,166,0.08)', a });
        sk.text(name[0], cx - 136, cy - 52, { size: 24, weight: 500, a });
        sk.text(name[1], cx + 136, cy - 52, { size: 20, align: 'right', fill: 'rgba(230,237,245,0.8)', a });
      };
      const P1: Pt = [400, 500], P2: Pt = [1520, 500], J: Pt = [960, 585], C: Pt = [960, 205];
      const aC = smooth(ramp(u, 0.1, 0.5)), a1 = aC, a2 = smooth(ramp(u, 2.3, 2.8)), aJ = smooth(ramp(ub, 0.2, 0.8));
      // 计算机
      sk.rect(C[0] - 190, C[1] - 58, 380, 116, { stroke: INK.white, lw: 2, r: 6, a: aC });
      sk.text(K.computer[0], C[0] - 172, C[1] - 22, { size: 24, weight: 500, a: aC });
      sk.text(K.computer[1], C[0] + 172, C[1] - 22, { size: 20, align: 'right', fill: 'rgba(230,237,245,0.8)', a: aC });
      // 两人这一段的节拍跟着这一段的结束时刻走，字幕长短变了也留得住
      const aCards = fade(u, pa - 2.8, pa - 2.4, pa - 0.4, pa), aCmp = fade(u, pa - 2.3, pa - 1.9, pa - 0.4, pa), aRel = smooth(ramp(ub, 0.2, 0.7));
      sk.text(`${K.compares[0]}　${K.compares[1]}`, C[0], C[1] + 30, { size: 20, align: 'center', a: aCmp });
      sk.text(`${K.relays[0]}　${K.relays[1]}`, C[0], C[1] + 30, { size: 22, align: 'center', a: aRel });
      box(P1[0], P1[1], [`${K.player[0]} 1`, `${K.player[1]} 1`], a1);
      box(P2[0], P2[1], [`${K.player[0]} 2`, `${K.player[1]} 2`], a2);
      box(J[0], J[1], [K.judge[0], K.judge[1]], aJ);
      // 计算机 ⇄ 玩家：青色 = 刺激，白色 = 计数
      const wire = (p: Pt, side: number, t0: number, a: number) => {
        const cx = C[0] + side * 190, px = p[0] - side * 30;
        sk.arrow(cx, C[1] - 16, px - side * 26, p[1] - 92, { stroke: INK.cyan, lw: 2.5, prog: ramp(u, t0, t0 + 0.6), a });
        sk.arrow(px + side * 26, p[1] - 92, cx, C[1] + 22, { stroke: INK.white, lw: 2.5, prog: ramp(u, t0 + 0.5, t0 + 1.1), a });
      };
      wire(P1, -1, 0.7, a1); wire(P2, 1, 2.8, a2);
      // 图例
      sk.line(96, 176, 150, 176, { stroke: INK.cyan, lw: 2.5, a: aC }); sk.label(K.legendStim, 166, 170, { size: 20, a: aC });
      sk.line(96, 238, 150, 238, { stroke: INK.white, lw: 2.5, a: aC }); sk.label(K.legendCount, 166, 232, { size: 20, a: aC });
      // 两人：各出一张牌，计算机比较；一方收到固定节律，另一方收到随机节律
      card(sk, 640, 330, 3, aCards, 0.8); card(sk, 1280, 330, 2, aCards, 0.8);
      sk.text('3 > 2', 960, 352, { mono: true, weight: 500, size: 30, align: 'center', a: aCmp });
      const fb = (a: number) => {
        rhythm(sk, P1[0] - 110, P1[1] + 150, 220, 34, true, a); sk.label([STR.rewardZh, STR.rewardEn], P1[0], P1[1] + 186, { size: 20, align: 'center', a });
        rhythm(sk, P2[0] - 110, P2[1] + 150, 220, 34, false, a, 7); sk.label([STR.punishZh, STR.punishEn], P2[0], P2[1] + 186, { size: 20, align: 'center', a });
      };
      fb(Math.max(fade(u, pa - 1.6, pa - 1.2, pa - 0.4, pa), smooth(ramp(ub, 4.6, 5.1))));
      // 三人：计算机把两张牌变成对裁判 A、B 两区的刺激，再把结果转回去
      const s1 = ramp(ub, 1.0, 1.6), aBars = smooth(ramp(ub, 2.0, 2.4));
      sk.arrow(C[0] - 60, C[1] + 60, J[0] - 60, J[1] - 92, { stroke: INK.cyan, lw: 2.5, prog: s1, a: aJ });
      sk.arrow(C[0] - 20, C[1] + 60, J[0] - 20, J[1] - 92, { stroke: INK.cyan, lw: 2.5, prog: s1, a: aJ });
      sk.arrow(J[0] + 60, J[1] - 92, C[0] + 60, C[1] + 60, { stroke: INK.white, lw: 2.5, prog: ramp(ub, 3.4, 4.0), a: aJ });
      const aFlow = 1 - smooth(ramp(uc, 0, 0.4));
      sk.label(K.judgeFlow, J[0], J[1] + 122, { size: 21, align: 'center', a: smooth(s1) * aFlow });
      sk.label(K.judgeFlow2, J[0], J[1] + 184, { size: 21, align: 'center', a: smooth(ramp(ub, 3.4, 3.9)) * aFlow });
      // 裁判的 A 区代表玩家 1 的牌（3：左侧刺激位），B 区代表玩家 2 的牌（2：右侧刺激位），和镜 5 的方位一致
      for (const [k, dx, side] of [['A', -62, -1], ['B', 42, 1]] as [string, number, number][]) {
        sk.rect(J[0] + dx - 20, J[1] - 8, 40, 40, { stroke: INK.white, lw: 1.5, a: aJ });
        sk.text(k, J[0] + dx, J[1] + 58, { mono: true, weight: 500, size: 22, align: 'center', a: aJ });
        sk.rect(J[0] + dx + side * 27 - 7, J[1] + 5, 14, 14, { fill: INK.cyan, a: aJ * fade(ub, 1.5, 1.7, 2.4, 3.0) });
        const hgt = (k === 'A' ? 30 : 18) * ramp(ub, 2.1, 3.2);
        sk.rect(J[0] + dx - 5, J[1] - 14 - hgt, 10, hgt, { fill: INK.gray, a: aBars });
      }
      // 强调：芯片之间没有任何直连线
      const aX = smooth(ramp(uc, 0.5, 1.1));
      for (const [p, q] of [[[P1[0] + 150, P1[1] - 30], [P2[0] - 150, P2[1] - 30]], [[P1[0] + 150, P1[1] + 50], [J[0] - 150, J[1] + 30]], [[P2[0] - 150, P2[1] + 50], [J[0] + 150, J[1] + 30]]] as [Pt, Pt][]) {
        sk.line(p[0], p[1], q[0], q[1], { stroke: INK.gray, lw: 1.5, dash: [5, 9], a: aX * 0.9 });
        const mx = lerp(p[0], q[0], p[1] === q[1] ? 0.3 : 0.5), my = lerp(p[1], q[1], p[1] === q[1] ? 0.3 : 0.5);
        sk.line(mx - 11, my - 11, mx + 11, my + 11, { stroke: INK.white, lw: 3, a: aX }); sk.line(mx - 11, my + 11, mx + 11, my - 11, { stroke: INK.white, lw: 3, a: aX });
      }
      sk.label(K.never, J[0], J[1] + 124, { size: 24, align: 'center', a: aX });
      sk.label(K.through, 750, 122, { size: 24, align: 'right', a: smooth(ramp(uc, 1.6, 2.2)) });
      sk.label(K.schematic, 1824, 132, { size: 22, align: 'right', fill: INK.gray });
    },

    // 镜 13：回到整片俯视。位置、数量、节律三枚标记同时点亮，定格
    code(u, _sh, _T, e, A) {
      const { sk, ui } = e, v = FULL, d = COLD.stims[0], uu = Math.min(u, 4.6), tau = uu * COLD_RATE;
      chip(e, v, 0.45); tissue(e, v); neurons(e, v, 'cold', tau, COLD_RATE); stims(e, v, 'cold', tau, COLD_RATE);
      zone(e, v, d.zone, 1); site(e, v, d.zone, d.card, 1, u >= d.t / COLD_RATE);
      const zp = P(v, ZONES[d.zone].x + ZONE_HALF, ZONES[d.zone].z + ZONE_HALF), [sx, sy] = P(v, ...sitePos(d.zone, d.card));
      const hw = SITE_HALF * v.s; // 定格时这一处保持青色，和旁边的琥珀色计数对照
      sk.rect(sx - hw, sy - hw, hw * 2, hw * 2, { fill: INK.cyan, a: 0.6 * smooth(ramp(u, d.t / COLD_RATE + 0.3, d.t / COLD_RATE + 0.9)) });
      const aB = smooth(ramp(u, 2.6, 3.0));
      bar(sk, zp[0] + 10, zp[1], counts(e, 'cold', d.t + COUNT_DELAY_S, tau)[d.zone], 40, aB);
      const a1 = smooth(ramp(u, 2.5, 2.9)), a2 = smooth(ramp(u, 3.3, 3.7)), a3 = smooth(ramp(u, 4.1, 4.5));
      sk.label(STR.chapters[0], sx + 44, sy - 4, { size: 26, a: a1 });
      sk.label(STR.chapters[1], zp[0] - 196, zp[1] + 44, { size: 26, a: a2 });
      sk.line(zp[0] - 60, zp[1] + 30, zp[0] + 8, zp[1] - 20, { stroke: INK.white, lw: 1.25, a: a2 * 0.7 });
      rhythm(sk, zp[0] + 60, zp[1] + 60, 200, 36, true, a3);
      sk.label(STR.chapters[2], zp[0] + 60, zp[1] + 100, { size: 26, a: a3 });
      ui.chapter(3, A); ui.sim(A); ui.slow(slowLabel(COLD_RATE), A * (1 - smooth(ramp(u, 4.4, 4.8))));
    },
  };

  // 播放页时间条上的八章，各从哪个镜头开始（标题在 strings.ts）。第三、四、五章 = 位置、数量、节律；
  // 镜 9（240 轮）是同一套流程的重复，收在“节律”里；“论文报告”从 P90 数据卡起
  const CHAPTER_STARTS = ['open', 'map', 'deal', 'play', 'rhythm', 'p90', 'multi', 'code'];
  if (CHAPTER_STARTS.length !== STR.player.chapters.length) throw new Error('chapter list out of step with its titles');
  // t = 时间条上这一段的起点（镜头起点）；seek = 按数字键跳到这一章时落在哪一帧：这一章第一条字幕完全显示出来的那一帧
  // （停在那里也读得到字，不落在黑场或半透明的字幕上）。第一章也一样，从头完整地放仍从 0 秒的黑场开始
  const chapters = CHAPTER_STARTS.map((k, i) => {
    const sh = shot(k), seek = Math.ceil((sh.cues[0].in + FADE_IN) * FILM_FPS - 1e-6) / FILM_FPS;
    if (seek < sh.t0 + SHOT_FADE || seek >= sh.t1) throw new Error(`chapter ${i + 1}: lands at ${seek.toFixed(3)} s, outside its shot's faded-in part`);
    return { t: i === 0 ? 0 : sh.t0, seek, title: STR.player.chapters[i] };
  });
  /** 各镜自己列出的声音事件；每一条都要落在它那一镜里 */
  function sound(e: FilmEnv): SoundCue[] {
    return S.shots.flatMap((sh) => {
      const cues = FINAL[sh.key]?.sound?.(sh, e) ?? [];
      for (const c of cues) if (!(c.t >= sh.t0 - 0.05 && c.t <= sh.t1 + 0.05)) throw new Error(`shot ${sh.n}: a sound cue at ${c.t.toFixed(2)} s is outside the shot`);
      return cues;
    });
  }
  return { fps: FILM_FPS, duration: S.duration, stills: stillList(), marks, shots: S.shots, endCard, outro: OUT ? S.endCard : undefined, chapters, world, draw, sound };
}
