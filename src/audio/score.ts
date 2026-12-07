// 声音的“总谱”：把画面里发生的事（放电、刺激、计数、扫描）排成声音事件。
// 全片的声轨（filmScore）直接从画面推出来：每隔 1/240 秒问一次“这一刻画面的三维部分是什么”，
// 画面里新出现的每一次放电给一粒、每一次刺激给一声；画面压暗、淡出、放进小窗时，声音跟着变轻。所以声画对得上不靠手工对表。
// 画面的三维部分推不出来的（计数、扫描、原速画面里稳定亮着的刺激位）由各镜自己列出（FinalShot.sound）。
// openingSample('m1b') 是 M1b 阶段那 10 秒试听小样的原样做法（老的底声 bedM1b、−14 LUFS）；
// openingSample('now') 是同一段开头换上现在的底声，--compare 拿它和全片声轨的开头比：两者应当是同一段声音（底声以外的放电、发牌、计数、扫描逐个采样对得上）。
import { easeInOut, ramp, smooth } from '../core/ease.ts';
import { COLS, ROWS, neuronsInZone, type Layout } from '../sim/layout.ts';
import { COLD, COLD_RATE } from '../sim/scenarios.ts';
import { COUNT_DELAY_S, FACTS } from '../data/paper.ts';
import { SHOT_FADE, type Shot } from '../timeline/film-schedule.ts';
import { HERO, HERO2, TOP, mixKey, screenX, soundSize } from '../timeline/cams.ts';
import { OPENING } from '../timeline/final.ts';
import { camScreenX } from '../timeline/cams.ts';
import type { Film, FilmEnv } from '../timeline/types.ts';
import { bed, bedM1b, blip, fades, grain, loudnessOf, master, masterFilm, newMix, tick, type FilmMaster, type MasterReport, type Mix } from './synth.ts';

export const SAMPLE_SECONDS = 10;
/** 整体响度目标。M2-v1 是 −14；M2-v2 把持续低音的底声换成很轻的空气底声以后，
 *  底声在响度里占的份额小了，还按 −14 调的话，放电、刺激这些声音要被整体抬高 2.6 dB，网页压缩版的真峰值也过不了 −1 dBTP 那道关。
 *  改按 −16（流媒体和手机播放常用的目标）：放电声和 M2-v1 基本一样响（响 0.3 dB），只是底声轻了 */
export const TARGET_LUFS = -16;
/** 全片限幅的上限（−2.5 dBFS）。M1b 小样用自己的 0.84，不受影响。
 *  M2-v1 是 0.79（−2.05 dBFS）；M2-v2 换了底声以后，镜 13 发牌后那一阵放电压成 AAC 后冒到 −0.7 dBTP，收到 0.75。
 *  压成 AAC 以后冒多少要看码率和那一处是什么声音：成片里用的就是网页那一份 192k（mux-film.mjs 原样拷进去，不再另压），
 *  所以只有那一份要过 −1 dBTP 的关（build-audio.ts 量）。另压 256k 时，25.2 秒处一粒孤立放电的噪声起头会冒 3.5 dB，过不了关（M2-v2 审查） */
const FILM_CEILING = 0.75;
const GRAIN = 0.15; // 单独一粒放电的音量

export interface SampleReport extends MasterReport { seconds: number; grains: number; countTicks: number; scanTicks: number }

/** 开头 10 秒：环境底声 + 每次放电一粒 + 发牌的一声 + 计数和扫描的小点 */
/** M1b 试听小样的响度目标（全片现在是 TARGET_LUFS） */
export const M1B_LUFS = -14;
export function openingSample(L: Layout, cold: { st: Float32Array; sn: Uint16Array }, open: Shot, chip: Shot, era: 'm1b' | 'now' = 'm1b'): { mix: Mix; report: SampleReport } {
  const m = newMix(SAMPLE_SECONDS);
  const filmT = (tau: number) => open.t0 + tau / COLD_RATE; // 模拟里的时刻 → 影片时刻
  // 声像跟着画面：用和画面同一套机位，算出这一点此刻落在画面左右的什么位置。画外的声音压低 12 dB，不丢（仍然一次放电一粒）
  const len1 = open.t1 - open.t0;
  const camAt = (t: number) => (t < chip.t0 ? mixKey(HERO, HERO2, ramp(t - open.t0, 0, len1)) : mixKey(HERO2, TOP, easeInOut(ramp(t - chip.t0, 0, OPENING.PULL))));
  const place = (t: number, x: number, z: number): [number, number] => { const sx = screenX(camAt(t), x, 0, z); return [0.8 * Math.max(-1, Math.min(1, sx)), Math.abs(sx) > 1 ? 0.25 : 1]; };
  // 画面的两个淡入淡出，声音跟着走：开场从黑场淡入；计数柱在镜 2 开头淡出
  const picture = (t: number) => smooth(ramp(t - open.t0, 0, SHOT_FADE)); // 和画面同一段淡入（镜头开头的 SHOT_FADE 秒）
  const counter = (t: number) => smooth(ramp(t - open.t0, OPENING.U_COUNT, OPENING.U_COUNT + 0.3)) * (1 - smooth(ramp(t - chip.t0, OPENING.COUNT_OUT[0], OPENING.COUNT_OUT[1])));
  const d = COLD.stims[0], inA = new Uint8Array(L.n);
  neuronsInZone(L, d.zone).forEach((n) => (inA[n] = 1));

  // 底声：开场 0.3 秒是黑场，随后和画面一起进来；发牌那一下让开一点
  const tDeal = filmT(d.t);
  (era === 'm1b' ? bedM1b : bed)(m, (t) => 0.3 * Math.min(1, Math.max(0, (t - open.t0 + 0.2) / 1.2)) * (1 - 0.35 * Math.exp(-(((t - tDeal - 0.1) / 0.35) ** 2))));

  // 放电：每一次一粒。很多粒挤在一起时（发牌后的那一阵），每粒按当时的密度放轻一些（指数 0.35：放轻得比“总能量不变”少），
  // 所以那一阵合起来仍是组织这一层最响的一下，又不顶破上限
  let grains = 0, countTicks = 0, lo = 0, hi = 0;
  const W = (25 / 1000) * COLD_RATE; // 影片里前后 25 毫秒，换成模拟里的时间
  for (let i = 0; i < cold.st.length; i++) {
    const t = filmT(cold.st[i]), n = cold.sn[i];
    if (t >= SAMPLE_SECONDS) break;
    while (cold.st[lo] < cold.st[i] - W) lo++;
    while (hi < cold.st.length && cold.st[hi] <= cold.st[i] + W) hi++;
    const [pan, inFrame] = place(t, L.pos[n * 3], L.pos[n * 3 + 2]);
    grain(m, t, n, i, pan, (GRAIN / Math.pow(hi - lo, 0.35)) * inFrame * picture(t)); grains++;
    // 计数：读出区里的放电，从发牌后 0.1 秒起，每数到一次点一下；计数柱在画面上淡出时，这个声音跟着淡出，柱子没了就不再响
    const c = counter(t);
    if (inA[n] && cold.st[i] >= d.t + COUNT_DELAY_S && c > 1 / 50) { tick(m, t + 0.012, pan, 0.1 * c); countTicks++; }
  }
  // 发牌：一声平直的短音，长度就是画面上青色核心亮着的时间
  // 音高放在放电粒响的音区（520–1350 Hz）之外，芯片和组织听得出是两种声音；音量压在随后那一阵放电之下：画面上这一下是个小青点，后面那片琥珀才是主角
  blip(m, tDeal, OPENING.STIM_HOLD, place(tDeal, d.x, d.z)[0], 0.09, 2640);

  // 电极逐行扫亮：每扫一行点一下，匀速
  let scanTicks = 0;
  for (let r = 0; r < ROWS; r++) {
    const t = chip.t0 + OPENING.SCAN0 + ((r + 1) / ROWS) * (OPENING.SCAN1 - OPENING.SCAN0);
    if (t >= SAMPLE_SECONDS) break;
    tick(m, t, 0, 0.08, 5600); scanTicks++;
  }
  if (COLS * ROWS !== Number(FACTS.electrodes.value.replace(/,/g, ''))) throw new Error('electrode grid changed; check the scan sound');

  fades(m, 0.05, 0.6);
  const r = master(m, era === 'm1b' ? M1B_LUFS : TARGET_LUFS);
  return { mix: m, report: { seconds: SAMPLE_SECONDS, ...r, grains, countTicks, scanTicks } };
}

// —— 全片 ——
const STEP = 1 / 240; // 每隔这么久看一次画面
const NEAR = 25 / 1000; // 算“这一粒周围有多挤”时，前后各看这么久（影片秒）
const BLIP = 0.09, BLIP_HZ = 2640; // 芯片的一次刺激：音量、音高（和小样里的发牌同一个声音）
const BED = 0.3;
const END_FADE = 2.5; // 落版的最后这么久，声音淡出

export interface ShotSound { n: number; key: string; t0: number; t1: number; lufs: number; grains: number; blips: number; ticks: number }
export interface FilmSoundReport extends FilmMaster { seconds: number; grains: number; blips: number; ticks: number; shots: ShotSound[];
  /** 全部声音事件（时刻、音量、声像……）排成一串数：画面一改，这串数就变，用来发现“声轨是照旧画面做的” */
  events: Float64Array }

const upper = (a: Float32Array, v: number): number => { let lo = 0, hi = a.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid] <= v) lo = mid + 1; else hi = mid; } return lo; };

/** 全片的声轨。mode = 'raw' 时不做母带（不调响度、不限幅），用来和小样逐段对照；'events' 时只排事件、不合成（很快） */
export function filmScore(film: Film, e: FilmEnv, mode: 'full' | 'raw' | 'events' = 'full'): { mix: Mix; report: FilmSoundReport } {
  const raw = mode !== 'full';
  const dur = film.duration, m = newMix(dur), L = e.L;
  const grains: { t: number; n: number; k: number; pan: number; amp: number }[] = [];
  const blips: { t: number; dur: number; pan: number; amp: number; f: number; duck: boolean }[] = [];
  const ticks: { t: number; pan: number; amp: number; f: number }[] = [];
  // 每个场景在随机流里占一段不重叠的编号（同一次放电在不同场景里不会撞上同一个随机数）；cold 排第一，和小样一致
  const base = new Map<string, number>([['cold', 0]]);
  const baseOf = (key: string): number => { if (!base.has(key)) base.set(key, base.size * 4_000_000); return base.get(key)!; };
  const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
  /** 一遍三维渲染里的一点 → 声像、在不在画内（画外的压低 12 dB，不丢） */
  const place = (p: { cam: Parameters<typeof camScreenX>[0]; rect?: [number, number, number, number] }, x: number, z: number): [number, number] => {
    const [rx, , rw, rh] = p.rect ?? [0, 0, 1920, 1080];
    const sx = camScreenX(p.cam, rw / rh, x, 0, z);
    return [0.8 * clamp1((rx + ((clamp1(sx) + 1) / 2) * rw) / 960 - 1), Math.abs(sx) > 1 ? 0.25 : 1];
  };
  /** 画面有多亮，声音就有多响：镜头的淡入淡出原样跟，整体压暗（数据卡、落版）按平方根跟；小窗、分块按它在画面上面积的 1/4 次方放轻（cams.ts 的 soundSize） */
  const levelOf = (plan: { gain: number; fade: number }) => plan.fade * Math.sqrt(Math.max(0, Math.min(1, plan.gain)));
  const sizeOf = (p: { rect?: [number, number, number, number]; area?: [number, number, number, number] }) => {
    const r = p.area ?? p.rect;
    return r ? soundSize(r) : 1;
  };

  let lastTau = new Map<string, number>(), lastAge = new Map<string, number>();
  const steps = Math.ceil(dur / STEP);
  for (let s = 0; s <= steps; s++) {
    const T = s * STEP, plan = film.world(T, e);
    const nowTau = new Map<string, number>(), nowAge = new Map<string, number>();
    if (plan) {
      const level = levelOf(plan);
      plan.passes.forEach((p, pi) => {
        if (p.silent) return;
        const size = sizeOf(p);
        p.layers.forEach((l, li) => {
          const id = pi + ':' + li + ':' + l.key, was = lastTau.get(id), span = l.rate * STEP;
          nowTau.set(id, l.tau);
          // 这一步里画面的模拟时间从 lo 走到 l.tau：中间的每一次放电给一粒。时间没动（定格）就没有；跳了一大段（换了一段）只取最后一小截
          const lo = was !== undefined && was <= l.tau ? Math.max(was, l.tau - 4 * span) : l.tau - span;
          const k = Math.min(1, l.k ?? 1);
          if (!(l.tau > lo) || k <= 0 || level <= 0) return;
          const r = e.raw[l.key];
          if (!r) throw new Error('no scenario ' + l.key);
          for (let i = upper(r.st, lo); i < r.st.length && r.st[i] <= l.tau; i++) {
            const n = r.sn[i], [pan, inFrame] = place(p, L.pos[n * 3], L.pos[n * 3 + 2]);
            grains.push({ t: T - (STEP * (l.tau - r.st[i])) / (l.tau - lo), n, k: baseOf(l.key) + i, pan, amp: GRAIN * k * inFrame * level * size });
          }
        });
        // 刺激：这个位置上最新的一次刚刚出现（年龄从无到有，或者比上一步更小）就是新的一声。稳定亮着的（年龄为负）不在这里出声
        const young = new Map<string, { age: number; x: number; z: number; amp: number }>();
        for (const sd of p.stims) {
          if (sd.age < 0) continue;
          const id = pi + ':' + sd.x.toFixed(4) + ':' + sd.z.toFixed(4), y = young.get(id);
          if (!y || sd.age < y.age) young.set(id, { age: sd.age, x: sd.x, z: sd.z, amp: sd.amp });
        }
        for (const [id, y] of young) {
          nowAge.set(id, y.age);
          const was = lastAge.get(id);
          if (y.age < 0.03 && (was === undefined || was > y.age) && level > 0 && p.stimHold > 0)
            blips.push({ t: T - y.age, dur: p.stimHold, pan: place(p, y.x, y.z)[0], amp: BLIP * Math.min(1, y.amp) * level * size, f: BLIP_HZ, duck: true });
        }
      });
    }
    lastTau = nowTau; lastAge = nowAge;
  }
  // 各镜自己列出的：计算机的小点只跟镜头的淡入淡出（界面不随画面压暗）；刺激的短音和画面一样跟亮度
  for (const c of film.sound?.(e) ?? []) {
    const plan = film.world(c.t, e);
    if (!plan) continue;
    const p = plan.passes[c.pass ?? 0];
    if (!p) throw new Error(`sound cue at ${c.t.toFixed(3)} s names pass ${c.pass}, but that frame has ${plan.passes.length}`);
    const pan = c.at ? place(p, c.at[0], c.at[1])[0] : 0;
    if (c.kind === 'tick') ticks.push({ t: c.t, pan, amp: c.amp * plan.fade, f: c.f ?? 4200 });
    else blips.push({ t: c.t, dur: c.dur ?? 0.006, pan, amp: c.amp * levelOf(plan), f: c.f ?? BLIP_HZ, duck: false });
  }
  // 同一刻、同一个音高的几处刺激（镜 5 三张牌一起发）是同一个正弦同相叠加，会比一处响 n 倍（三张就是 +9.5 dB）。
  // 画面推出来的这类刺激按 1/n 放轻：合起来和发一张一样响，只是分在几个声像上。各镜自己列的（镜 8 的节律）不动
  const same = new Map<string, number>();
  const keyOf = (b: { t: number; f: number }) => Math.round(b.t * 48000) + ':' + b.f;
  for (const b of blips) if (b.duck) same.set(keyOf(b), (same.get(keyOf(b)) ?? 0) + 1);
  for (const b of blips) if (b.duck) b.amp /= same.get(keyOf(b))!;

  grains.sort((a, b) => a.t - b.t);
  const events = Float64Array.from([dur, ...grains.flatMap((g) => [g.t, g.n, g.k, g.pan, g.amp]), ...blips.flatMap((b) => [b.t, b.dur, b.pan, b.amp, b.f]), ...ticks.flatMap((k) => [k.t, k.pan, k.amp, k.f])]);
  if (mode === 'events') return { mix: m, report: { seconds: dur, lufs: NaN, peak: NaN, rawLufs: NaN, gainDb: 0, prePeak: NaN, limited: 0, maxReductionDb: 0, grains: grains.length, blips: blips.length, ticks: ticks.length, shots: [], events } };

  // 底声：开场的黑场之后和画面一起进来；每一次单独的刺激让开一点（一连串的只让第一下）
  const t0 = film.shots[0].t0;
  // 让开多少跟着那一下刺激有多响：同一刻的几声（三处同时发牌、裁判两区同时）加起来算一下，满音量的一次发牌让开 0.35；
  // 小芯片上、淡入淡出里的轻刺激只让开一点，不在底声里挖一个比刺激本身还显眼的坑（M2 第二轮审查）
  const db = blips.filter((b) => b.duck).sort((a, b) => a.t - b.t);
  const ducks: { t: number; k: number }[] = [];
  db.forEach((b, i) => {
    if (i === 0 || b.t - db[i - 1].t > 1.5) { ducks.push({ t: b.t, k: b.amp }); return; }
    const d = ducks[ducks.length - 1];
    if (Math.abs(b.t - d.t) < 0.002) d.k += b.amp;
  });
  let di = 0;
  bed(m, (t) => {
    while (di < ducks.length - 1 && ducks[di + 1].t + 0.1 - t < t - ducks[di].t - 0.1) di++;
    const dip = ducks.length ? 0.35 * Math.min(1, ducks[di].k / BLIP) * Math.exp(-(((t - ducks[di].t - 0.1) / 0.35) ** 2)) : 0;
    return BED * Math.min(1, Math.max(0, (t - t0 + 0.2) / 1.2)) * (1 - dip);
  });

  // 放电：每一次一粒。很多粒挤在一起时，每粒按当时的密度放轻一些（指数 0.35：放轻得比“总能量不变”少）
  let lo = 0, hi = 0;
  for (let i = 0; i < grains.length; i++) {
    const g = grains[i];
    while (grains[lo].t < g.t - NEAR) lo++;
    while (hi < grains.length && grains[hi].t <= g.t + NEAR) hi++;
    grain(m, g.t, g.n, g.k, g.pan, g.amp / Math.pow(hi - lo, 0.35));
  }
  for (const b of blips) blip(m, b.t, b.dur, b.pan, b.amp, b.f);
  for (const k of ticks) tick(m, k.t, k.pan, k.amp, k.f);

  fades(m, 0.05, END_FADE);
  const within = (a: { t: number }[], sh: { t0: number; t1: number }) => a.filter((x) => x.t >= sh.t0 && x.t < sh.t1).length;
  const mastered: FilmMaster = raw ? { lufs: NaN, peak: NaN, rawLufs: NaN, gainDb: 0, prePeak: NaN, limited: 0, maxReductionDb: 0 } : masterFilm(m, TARGET_LUFS, FILM_CEILING);
  const parts = [...film.shots, ...(film.outro !== undefined ? [{ n: 0, key: 'outro', t0: film.outro, t1: film.endCard }] : []), { n: 0, key: 'end', t0: film.endCard, t1: dur }];
  const shots = parts.map((sh) => ({ n: sh.n, key: sh.key, t0: sh.t0, t1: sh.t1, lufs: loudnessOf(m, sh.t0, sh.t1), grains: within(grains, sh), blips: within(blips, sh), ticks: within(ticks, sh) }));
  return { mix: m, report: { seconds: dur, ...mastered, grains: grains.length, blips: blips.length, ticks: ticks.length, shots, events } };
}
