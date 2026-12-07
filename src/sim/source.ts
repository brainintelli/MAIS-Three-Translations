// 渲染层只通过这个接口读取放电活动。两种实现：
//  BakedLog：构建期烘焙的记录，可随机访问（视频与故事模式）；
//  LiveRing：交互时实时追加的事件（M0 在主线程计算，之后可换成 Worker 推送）。
import type { Layout } from './layout.ts';
import type { SimResult, Stim } from './model.ts';

/** 亮度包络：env(dt) 给出放电之后 dt 影片秒时的亮度，tail 之后视为 0 */
export interface GlowShape { env(dt: number): number; tail: number }
export interface ActivitySource {
  /** 把 tau 时刻每个神经元的亮度累加进 out。rate = 生物秒 / 影片秒。k 是整体倍率。 */
  addGlow(tau: number, rate: number, out: Float32Array, shape?: GlowShape, k?: number): void;
  /** 每条边最近一次传递：out[2e]=波头位置(0..1)，out[2e+1]=亮度。取较亮者。 */
  /** k：这一层的亮度比例（和 addGlow 的 k 同一个意思）。不给就是 1 */
  addPulses(tau: number, rate: number, out: Float32Array, k?: number): void;
  /** 时刻落在 (tau-back, tau] 内的刺激 */
  stims(tau: number, back: number): Stim[];
  /** 指定神经元集合在 [t0, t1) 内的放电次数 */
  count(mask: Uint8Array, t0: number, t1: number): number;
}

// 亮度包络，以影片秒计：一帧点亮，之后慢慢衰减（“组织的笔迹”）。
export const GLOW_TAIL = 1.6;
export function glowEnv(dt: number): number {
  return dt < 0 ? 0 : 1.6 * Math.exp(-dt / 0.05) + 0.55 * Math.exp(-dt / 0.36);
}
export const FLASH: GlowShape = { env: glowEnv, tail: GLOW_TAIL };
/** 平缓的包络：升起和落下都慢，密集的放电叠成稳定的亮度，不逐次闪（镜 8 主画面用） */
export const SOFT: GlowShape = {
  env: (dt) => (dt < 0 ? 0 : 0.34 * Math.min(1, dt / 0.22) * Math.exp(-Math.max(0, dt - 0.22) / 0.42)),
  tail: 2.2,
};
const PULSE_TAIL = 0.24;

function lowerBound(a: ArrayLike<number>, x: number, lo = 0, hi = a.length): number {
  while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; }
  return lo; // 第一个 > x 的下标
}

export class BakedLog implements ActivitySource {
  private perNeuron: Float32Array[];
  private perEdge: { p0: Float32Array; p1: Float32Array }[];
  private L: Layout; private res: SimResult; private stimList: Stim[];
  constructor(L: Layout, res: SimResult, stimList: Stim[]) {
    this.L = L; this.res = res; this.stimList = stimList;
    const bn: number[][] = Array.from({ length: L.n }, () => []);
    for (let i = 0; i < res.st.length; i++) bn[res.sn[i]].push(res.st[i]);
    this.perNeuron = bn.map((a) => Float32Array.from(a));
    const be: { p0: number[]; p1: number[] }[] = Array.from({ length: L.m }, () => ({ p0: [], p1: [] }));
    for (let i = 0; i < res.pe.length; i++) { be[res.pe[i]].p0.push(res.p0[i]); be[res.pe[i]].p1.push(res.p1[i]); }
    this.perEdge = be.map((b) => ({ p0: Float32Array.from(b.p0), p1: Float32Array.from(b.p1) }));
  }
  // 余辉叠加不设次数上限（和实时来源 LiveRing 同一条规则）；亮度上限由胞体着色器统一截断
  addGlow(tau: number, rate: number, out: Float32Array, shape: GlowShape = FLASH, k = 1): void {
    for (let n = 0; n < this.L.n; n++) {
      const a = this.perNeuron[n];
      let i = lowerBound(a, tau) - 1, g = 0;
      for (; i >= 0; i--) {
        const dt = (tau - a[i]) / rate;
        if (dt > shape.tail) break;
        g += shape.env(dt);
      }
      out[n] += g * k;
    }
  }
  addPulses(tau: number, rate: number, out: Float32Array, k = 1): void {
    for (let e = 0; e < this.L.m; e++) {
      const b = this.perEdge[e];
      if (!b.p0.length) continue;
      const i = lowerBound(b.p0, tau) - 1;
      if (i < 0) continue;
      writePulse(out, e, tau, rate, b.p0[i], b.p1[i], k);
    }
  }
  stims(tau: number, back: number): Stim[] {
    return this.stimList.filter((s) => s.t <= tau && s.t > tau - back);
  }
  count(mask: Uint8Array, t0: number, t1: number): number {
    const { st, sn } = this.res;
    let c = 0;
    for (let i = lowerBound(st, t0 - 1e-9); i < st.length && st[i] < t1; i++) if (mask[sn[i]]) c++;
    return c;
  }
}

function writePulse(out: Float32Array, e: number, tau: number, rate: number, p0: number, p1: number, k = 1): void {
  const head = Math.min(1, (tau - p0) / Math.max(p1 - p0, 1e-6));
  const inten = (tau <= p1 ? 1 : Math.exp(-((tau - p1) / rate) / PULSE_TAIL)) * k;
  if (inten > out[e * 2 + 1]) { out[e * 2] = head; out[e * 2 + 1] = inten; }
}

export class LiveRing implements ActivitySource {
  private st: number[] = []; private sn: number[] = [];
  private pe: number[] = []; private p0: number[] = []; private p1: number[] = [];
  private stimList: Stim[] = [];
  push(res: SimResult, stim: Stim): void {
    for (let i = 0; i < res.st.length; i++) { this.st.push(res.st[i]); this.sn.push(res.sn[i]); }
    for (let i = 0; i < res.pe.length; i++) { this.pe.push(res.pe[i]); this.p0.push(res.p0[i]); this.p1.push(res.p1[i]); }
    this.stimList.push(stim);
  }
  clear(): void { this.st = []; this.sn = []; this.pe = []; this.p0 = []; this.p1 = []; this.stimList = []; }
  addGlow(tau: number, rate: number, out: Float32Array, shape: GlowShape = FLASH, k = 1): void {
    for (let i = 0; i < this.st.length; i++) {
      const dt = (tau - this.st[i]) / rate;
      if (dt >= 0 && dt <= shape.tail) out[this.sn[i]] += shape.env(dt) * k;
    }
  }
  addPulses(tau: number, rate: number, out: Float32Array, k = 1): void {
    for (let i = 0; i < this.pe.length; i++) {
      if (this.p0[i] <= tau && (tau - this.p1[i]) / rate < 1.2) writePulse(out, this.pe[i], tau, rate, this.p0[i], this.p1[i], k);
    }
  }
  stims(tau: number, back: number): Stim[] { return this.stimList.filter((s) => s.t <= tau && s.t > tau - back); }
  count(mask: Uint8Array, t0: number, t1: number): number {
    let c = 0;
    for (let i = 0; i < this.st.length; i++) if (this.st[i] >= t0 && this.st[i] < t1 && mask[this.sn[i]]) c++;
    return c;
  }
}

/** 从烘焙文件还原布局与记录 */
export function loadBaked(json: any): { L: Layout; scenarios: Record<string, { res: SimResult; stims: Stim[]; duration: number }> } {
  const l = json.layout;
  const out: number[][] = Array.from({ length: l.n }, () => []);
  for (let e = 0; e < l.m; e++) if (l.ekind[e] === 0) out[l.epre[e]].push(e);
  const L: Layout = {
    n: l.n, m: l.m, pos: Float32Array.from(l.pos), rad: Float32Array.from(l.rad), bright: Float32Array.from(l.bright), base: Float32Array.from(l.base),
    epre: Int32Array.from(l.epre), epost: Int32Array.from(l.epost), ectrl: Float32Array.from(l.ectrl), eend: Float32Array.from(l.eend),
    ekind: Uint8Array.from(l.ekind), out,
  };
  const scenarios: Record<string, { res: SimResult; stims: Stim[]; duration: number }> = {};
  for (const id of Object.keys(json.scenarios)) {
    const s = json.scenarios[id];
    scenarios[id] = {
      duration: s.duration, stims: s.stims,
      res: { st: Float32Array.from(s.st), sn: Uint16Array.from(s.sn), pe: Int32Array.from(s.pe), p0: Float32Array.from(s.p0), p1: Float32Array.from(s.p1) },
    };
  }
  return { L, scenarios };
}
