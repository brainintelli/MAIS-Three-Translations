// 示意放电模型：距离调制的泊松发放 + 沿预设方向的短程带动。
// 没有任何学习或可塑性：没有一个参数会因为“奖励”“惩罚”或轮次而改变。
import { rand, randExp } from '../core/rand.ts';
import { type Layout, ZONES } from './layout.ts';

export interface Stim {
  t: number; // 秒（生物时间）
  x: number; z: number; // mm
  amp: number; // 发牌的强度记为 1
  zone: number; // 这次刺激所在的读出区序号，-1 表示无
  card: number; // 这次刺激代表的牌（1–4），-1 表示不是发牌
  kind: number; // 0 发牌；1 测绘用的刺激（镜 4，演示放电的先后）。镜 8 的两种刺激不进这个模型（见 rhythm.ts：那里的放电是脚本排的）
}
export interface Scenario { id: string; seed: number; duration: number; stims: Stim[] }
export interface SimResult {
  st: Float32Array; sn: Uint16Array; // 放电：时刻、神经元
  pe: Int32Array; p0: Float32Array; p1: Float32Array; // 沿突起的传递：边、起、止
}

export const P = {
  refractory: 0.006, // 不应期 6 ms
  edgeP: 0.12, edgeLambda: 0.5, // 传给下游的概率，随距离衰减
  synDelay: 0.0022, velocity: 300, jitter: 0.0008, // 突触延迟、传导速度 mm/s、抖动
  stimSigma: 0.085, stimGain: 0.9, stimLatency: 0.012, // 刺激直接激活的范围 mm、强度、潜伏期 s
  boostHz: 1.4, boostSiteSigma: 0.13, boostZoneSigma: 0.2, boostTau: 0.3, boostDelay: 0.025, // 刺激后放电率的短暂升高
};

interface Ev { t: number; n: number; e: number; tp: number; q: number }

function edgeLen(L: Layout, e: number): number {
  const i = L.epre[e];
  return Math.hypot(L.eend[e * 3] - L.pos[i * 3], L.eend[e * 3 + 2] - L.pos[i * 3 + 2]);
}

/** 刺激直接激活 + 之后一小段时间的放电率升高。salt 用来区分不同的刺激。 */
export function stimEvents(L: Layout, s: Stim, seed: number, salt: number, tEnd: number): Ev[] {
  const ev: Ev[] = [];
  const zn = s.zone >= 0 ? ZONES[s.zone] : null;
  const sA = 30000 + salt * 4000;
  for (let i = 0; i < L.n; i++) {
    const x = L.pos[i * 3], z = L.pos[i * 3 + 2];
    const d2 = (x - s.x) ** 2 + (z - s.z) ** 2;
    // 直接激活：离刺激位越近越可能放电，按距离略有先后
    const p = s.amp * Math.exp(-d2 / (2 * P.stimSigma * P.stimSigma));
    if (p > 0.01 && rand(seed, sA, i) < Math.min(1, p * P.stimGain)) {
      ev.push({ t: s.t + P.stimLatency + Math.sqrt(d2) / 400 + randExp(seed, sA + 1, i, 0.002), n: i, e: -1, tp: 0, q: 0 });
    }
    // 放电率升高：刺激位附近与对应读出区
    let g = Math.exp(-d2 / (2 * P.boostSiteSigma * P.boostSiteSigma));
    if (zn) g += 0.9 * Math.exp(-((x - zn.x) ** 2 + (z - zn.z) ** 2) / (2 * P.boostZoneSigma * P.boostZoneSigma));
    const lmax = s.amp * P.boostHz * g;
    if (lmax < 0.15) continue;
    let t = s.t + P.boostDelay, k = 0;
    const stop = Math.min(tEnd, t + P.boostTau * 5);
    while (true) {
      t += randExp(seed, sA + 1000 + i, k, 1 / lmax);
      if (t > stop) break;
      if (rand(seed, sA + 2000 + i, k) < Math.exp(-(t - s.t - P.boostDelay) / P.boostTau)) ev.push({ t, n: i, e: -1, tp: 0, q: 0 });
      k++;
    }
  }
  return ev;
}

/** 自发放电：每个神经元一条独立的泊松过程 */
export function spontaneousEvents(L: Layout, seed: number, duration: number): Ev[] {
  const ev: Ev[] = [];
  for (let i = 0; i < L.n; i++) {
    let t = 0, k = 0;
    while (true) {
      t += randExp(seed, 1000 + i, k++, 1 / L.base[i]);
      if (t > duration) break;
      ev.push({ t, n: i, e: -1, tp: 0, q: 0 });
    }
  }
  return ev;
}

/** 按时间顺序处理候选放电：尊重不应期，并沿传导边带动下游。 */
export function runQueue(L: Layout, initial: Ev[], seed: number, duration: number): SimResult {
  const heap: Ev[] = [];
  let seq = 0;
  const less = (a: Ev, b: Ev) => a.t < b.t || (a.t === b.t && a.q < b.q);
  const push = (e: Ev) => {
    e.q = seq++;
    let i = heap.length; heap.push(e);
    while (i > 0) { const p = (i - 1) >> 1; if (!less(heap[i], heap[p])) break; [heap[i], heap[p]] = [heap[p], heap[i]]; i = p; }
  };
  const pop = (): Ev => {
    const top = heap[0], last = heap.pop()!;
    if (heap.length) {
      heap[0] = last; let i = 0;
      while (true) {
        const l = i * 2 + 1, r = l + 1; let m = i;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m;
      }
    }
    return top;
  };
  initial.slice().sort((a, b) => a.t - b.t || a.n - b.n).forEach(push);

  const last = new Float64Array(L.n).fill(-1);
  const count = new Int32Array(L.n);
  const st: number[] = [], sn: number[] = [], pe: number[] = [], p0: number[] = [], p1: number[] = [];
  while (heap.length) {
    const ev = pop();
    if (ev.t > duration) continue;
    if (ev.t - last[ev.n] < P.refractory) continue;
    last[ev.n] = ev.t;
    const c = count[ev.n]++;
    st.push(ev.t); sn.push(ev.n);
    if (ev.e >= 0) { pe.push(ev.e); p0.push(ev.tp); p1.push(ev.t); }
    for (const e of L.out[ev.n]) {
      const len = edgeLen(L, e);
      if (rand(seed, 10000 + e, c) < P.edgeP * Math.exp(-len / P.edgeLambda)) {
        const t = ev.t + P.synDelay + len / P.velocity + randExp(seed, 20000 + e, c, P.jitter);
        push({ t, n: L.epost[e], e, tp: ev.t, q: 0 });
      }
    }
  }
  // 传递事件按起始时刻排序，便于回放时二分查找
  const order = pe.map((_, i) => i).sort((a, b) => p0[a] - p0[b] || a - b);
  return {
    st: Float32Array.from(st), sn: Uint16Array.from(sn),
    pe: Int32Array.from(order.map((i) => pe[i])), p0: Float32Array.from(order.map((i) => p0[i])), p1: Float32Array.from(order.map((i) => p1[i])),
  };
}

export function simulate(L: Layout, sc: Scenario): SimResult {
  // 随机流按“用途基数 + 神经元或边的序号”编号，规模超过下面的上限就会串流
  if (L.n >= 1000 || L.m >= 10000) throw new Error('模拟规模超出随机流编号的设计上限');
  const ev = spontaneousEvents(L, sc.seed, sc.duration);
  sc.stims.forEach((s, si) => ev.push(...stimEvents(L, s, sc.seed, si, sc.duration)));
  return runQueue(L, ev, sc.seed, sc.duration);
}
