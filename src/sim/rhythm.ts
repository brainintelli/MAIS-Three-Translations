// 镜 8 用的两种刺激和两段示意放电（“奖励”“惩罚”各一段）。
//
// 刺激的参数来自论文（已对照 PDF 复核，出处见 src/data/paper.ts）：
//   “奖励” = 各刺激位同步、固定节律的 50 Hz 刺激；“惩罚” = 间隔（10–3000 ms）和强度（10–300 mV）都随机的刺激。
//   间隔和强度具体按什么分布取、奖惩打到哪些刺激位，这里的取法只是示意，不代表论文的具体做法。
//
// 放电是示意，不是模型算出来的反应：论文没有报告刺激期间放电多少，
// 所以两段里每个细胞的放电次数完全一样，只有排列不同——“奖励”段排在刺激的节拍上，“惩罚”段把同样多的放电随机散开。
// “一样”做到每一整秒：任取同一个整秒（比如第 2–3 秒），每个细胞在两段里的放电次数都相同，
// 所以画面上截出来的两幅 1 秒栅格图，逐行条数相同。自发放电的背景两段用同一份。
// 没有任何学习：这里没有一个量会因为“奖励”“惩罚”或轮次而改变。
import { rand } from '../core/rand.ts';
import { FACTS } from '../data/paper.ts';
import { CARD_DIR, ZONES, ZONE_HALF, sitePos, type Layout } from './layout.ts';
import { simulate, type Scenario, type SimResult } from './model.ts';

const SEED = 20250315;
// 每个用途一条独立的随机流（基数间隔 1000，同一用途内部的偏移都小于 1000）
const S_ON = 41000, S_JIT = 42000, S_AT = 43000, S_TRAIN = 44000;

export const REWARD_HZ = Number(FACTS.rewardHz.value); // 50 Hz，和字幕里的是同一个数
export const REWARD_MV = Number(FACTS.rewardMv.value); // 毫伏
export const [MV_MIN, MV_MAX] = FACTS.punishMv.value.split('–').map(Number);
export const [GAP_MIN, GAP_MAX] = FACTS.punishGapMs.value.split('–').map((ms) => Number(ms) / 1000); // 秒
export const RHYTHM_DURATION = 7.5; // 每一段烘焙多长（秒）；镜 8 的每一半都比它短
/** 每隔几个刺激脉冲排一列放电（示意）：50 Hz 时每 5 个脉冲一列，即每秒 10 列 */
export const RHYTHM_EVERY = 5;
const P_FIRE = 0.8, LATENCY = 0.012;

/** 12 个刺激位：A、B、C 三区，各有上、左、右、下四处 */
export const SITES: { zone: number; card: number; x: number; z: number }[] =
  ZONES.flatMap((_, zone) => [4, 3, 2, 1].map((card) => { const [x, z] = sitePos(zone, card); return { zone, card, x, z }; }));
if (Object.keys(CARD_DIR).length * ZONES.length !== SITES.length) throw new Error('site list out of step with the layout');

/** 刺激强度 → 画面亮度。50 mV（发牌和“奖励”用的强度）记为 1，和镜 1 的发牌一样亮 */
export const brightness = (mv: number) => Math.pow(mv / REWARD_MV, 0.4);

export interface Pulse { t: number; mv: number }
/** 一串随机刺激：间隔在 10–3000 ms 之间对数均匀，强度在 10–300 mV 之间均匀（取法为示意） */
export function randomTrain(stream: number, t1: number): Pulse[] {
  const gap = (k: number) => GAP_MIN * Math.pow(GAP_MAX / GAP_MIN, rand(SEED, stream, k));
  const out: Pulse[] = [];
  let t = gap(0) * rand(SEED, stream + 1, 0); // 第一个脉冲落在第一个间隔里的随机位置
  for (let k = 0; t < t1; k++) {
    out.push({ t, mv: MV_MIN + (MV_MAX - MV_MIN) * rand(SEED, stream + 2, k) });
    t += gap(k + 1);
  }
  return out;
}
/** “惩罚”：每个刺激位各按各的随机时刻和强度 */
export const PUNISH_TRAINS: Pulse[][] = SITES.map((_, i) => randomTrain(S_TRAIN + i * 10, RHYTHM_DURATION));

/** 对两种刺激都有示意放电的细胞：读出区里的，加上刺激位近旁的 */
export function responsive(L: Layout): number[] {
  const out: number[] = [];
  for (let i = 0; i < L.n; i++) {
    const x = L.pos[i * 3], z = L.pos[i * 3 + 2];
    if (ZONES.some((q) => Math.abs(x - q.x) <= ZONE_HALF && Math.abs(z - q.z) <= ZONE_HALF) || SITES.some((s) => Math.hypot(x - s.x, z - s.z) < 0.13)) out.push(i);
  }
  return out;
}

/** 一段示意放电 = 自发放电的背景（模型算的，两段同一份）+ 上面那些细胞的示意放电（脚本排的） */
export function rhythmResult(L: Layout, kind: 'reward' | 'punish'): SimResult {
  const bg = simulate(L, { id: kind, seed: 61, duration: RHYTHM_DURATION, stims: [] });
  const ev: [number, number][] = Array.from(bg.st, (t, i) => [t, bg.sn[i]]);
  const period = RHYTHM_EVERY / REWARD_HZ, cols = Math.floor(RHYTHM_DURATION / period);
  for (const n of responsive(L)) for (let c = 0; c < cols; c++) {
    if (rand(SEED, S_ON, n * 4096 + c) >= P_FIRE) continue; // 两段用同一组“放不放电”，所以次数一样
    const sec = Math.floor(c * period + 1e-9), span = Math.min(1, RHYTHM_DURATION - sec); // 这一列落在第几个整秒里
    const t = kind === 'reward'
      ? c * period + LATENCY + (rand(SEED, S_JIT, n * 4096 + c) - 0.5) * 0.004
      : sec + rand(SEED, S_AT, n * 4096 + c) * span; // 同一个整秒之内随机散开
    ev.push([t, n]);
  }
  ev.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return { st: Float32Array.from(ev, (e) => e[0]), sn: Uint16Array.from(ev, (e) => e[1]), pe: bg.pe, p0: bg.p0, p1: bg.p1 };
}

/** 只有自发放电的一段（模型算的，没有任何刺激），比镜 8 长。镜 8 从头到尾垫着它：刺激开始之前、两段之间，组织也一直在自己放电 */
export const REST: Scenario = { id: 'rest', seed: 65, duration: 14, stims: [] };

// —— “慢放 ×1/20”小窗：把上面同一段示意数据里的一小会儿放大、放慢来看，不另算一份。
//    看相邻的两个刺激位（B 区右侧、C 区左侧），这样“同步”和“各打各的”在一个画面里就分得出来 ——
export const ZOOM_RATE = 1 / 20;
export const ZOOM_SPAN = 0.3; // 每一半的小窗最多放这么长的一段（秒）
export const ZOOM_FIELD = [36, 26]; // 小窗看多大一块：横 36 个、竖 26 个电极，正好装下相邻的两个刺激位（画面和烘焙时的检查共用这个数）
export const ZOOM_SITES = [[1, 2], [2, 3]].map(([zone, card]) => SITES.findIndex((s) => s.zone === zone && s.card === card));
/** “奖励”：第 k 个脉冲在 k / 50 秒（每第 5 个脉冲之后 12 毫秒是一列示意放电）。小窗从第 2 秒前一点开始放 */
export const rewardPulse = (k: number): Pulse => ({ t: k / REWARD_HZ, mv: REWARD_MV });
export const ZOOM_REWARD_T0 = 2 - 0.004;
/** “惩罚”：在这两个刺激位自己的随机刺激里找一小段——两处都有脉冲、彼此错得开、强弱差得出来的地方。
 *  是挑出来的片段：按这里取的间隔分布，多数时候 0.3 秒里一个刺激位只有零到一个脉冲 */
function punishWindow(): number {
  const trains = ZOOM_SITES.map((i) => PUNISH_TRAINS[i]);
  for (const t0 of trains.flat().map((p) => p.t - 0.004).sort((a, b) => a - b)) {
    if (t0 < 0 || t0 + ZOOM_SPAN > RHYTHM_DURATION) continue;
    const w = trains.map((tr) => tr.filter((p) => p.t >= t0 && p.t < t0 + ZOOM_SPAN - 0.02));
    const all = w.flat().sort((p, q) => p.t - q.t), gaps = all.slice(1).map((p, k) => p.t - all[k].t), mv = all.map((p) => p.mv);
    if (w.every((x) => x.length >= 1) && all.length >= 4 && all.length <= 6 && Math.min(...gaps) > 0.02 && Math.max(...mv) > 4 * Math.min(...mv)) return t0;
  }
  throw new Error('no suitable excerpt of random stimulation');
}
export const ZOOM_PUNISH_T0 = punishWindow();
