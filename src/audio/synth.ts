// 声音合成：全部由代码生成，不用任何外部素材。
// 和画面一样是确定的：同样的事件表永远给出同样的采样（随机数只用 rand(seed, stream, index)）。
import { rand } from '../core/rand.ts';

export const SR = 48000;
export interface Mix { L: Float32Array; R: Float32Array }
export const newMix = (seconds: number): Mix => ({ L: new Float32Array(Math.round(seconds * SR)), R: new Float32Array(Math.round(seconds * SR)) });

const SEED = 20250315;
// 每个用途一条独立的随机流
const S_AIR = 9100, S_GRAIN_F = 9200, S_GRAIN_A = 9300, S_GRAIN_N = 9400;

/** 等功率声像：pan 从 -1（左）到 1（右） */
const panLR = (pan: number): [number, number] => {
  const a = ((Math.min(1, Math.max(-1, pan)) + 1) * Math.PI) / 4;
  return [Math.cos(a), Math.sin(a)];
};
const smooth = (u: number) => { u = u < 0 ? 0 : u > 1 ? 1 : u; return u * u * (3 - 2 * u); };

/** 环境底声：一层很轻的“空气”，没有音高的柔和噪声，像安静房间里的底噪。level(t) 给出随时间的整体音量。
 *  M2-v2 起不再有持续的低音：原来那几个 55–440 Hz 的固定音高（A、E 两个音名），加上左右声道略微错开产生的拍频，
 *  听起来像电器的嗡声和低频共振，听久了不舒服。现在：
 *  - 没有任何固定音高，也就没有拍频；左右两路噪声互不相关，只给宽度
 *  - 180 Hz 以下用两级高通切掉（每倍频程 12 dB），不留低频的压迫感；2.4 kHz 以上用两级低通压下去，不发“嘶”
 *  - 音量很慢地起伏（20 秒一个来回，±15%），不是死的一条 */
export const AIR = 0.35; // 空气这一层的音量（乘在 level(t) 上）
export function bed(m: Mix, level: (t: number) => number): void {
  const n = m.L.length;
  const pole = (f: number) => 1 - Math.exp((-2 * Math.PI * f) / SR); // 一阶滤波的系数
  const LP = pole(2400), HP = pole(180);
  const st = [new Float64Array(4), new Float64Array(4)]; // 每个声道：两级低通、两级高通的状态
  for (let i = 0; i < n; i++) {
    const t = i / SR, g = level(t) * AIR * (0.85 + 0.15 * Math.sin(2 * Math.PI * 0.05 * t));
    for (let c = 0; c < 2; c++) {
      const z = st[c], w = rand(SEED, S_AIR + c, i) * 2 - 1;
      z[0] += LP * (w - z[0]); z[1] += LP * (z[0] - z[1]);
      z[2] += HP * (z[1] - z[2]); const h1 = z[1] - z[2];
      z[3] += HP * (h1 - z[3]); const h2 = h1 - z[3];
      (c ? m.R : m.L)[i] += g * h2;
    }
  }
}

/** M1b 阶段 10 秒试听小样用的底声，原样冻结在这里，只用来重做那 10 秒小样（scripts/build-audio.ts --sample），全片不再用。
 *  很低的持续音加一层“空气”。level(t) 给出随时间的整体音量 */
export function bedM1b(m: Mix, level: (t: number) => number): void {
  const n = m.L.length;
  // 几个分音（只有 A 和 E 两个音名，没有三度，听不出“大调小调”），慢慢起伏。
  // 小喇叭放不出 110 Hz 以下的，所以往上带到 440 Hz；110 Hz 及以下左右声道完全一样（并成单声道不会忽大忽小），往上才略微错开
  // 音量的分配：最低的两个分音压轻（它们占了大半能量、小喇叭又放不出来），重心放在 110–330 Hz
  const parts = [[55, 0.12, 0.071, 0.0], [82.41, 0.12, 0.113, 1.3], [110, 0.2, 0.047, 2.1], [164.81, 0.16, 0.089, 0.7], [220, 0.14, 0.061, 4.0], [329.63, 0.11, 0.053, 2.9], [440, 0.08, 0.079, 5.2]];
  let lpL = 0, lpR = 0, hpL = 0, hpR = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, g = level(t);
    let l = 0, r = 0;
    for (const [f, a, lfo, ph] of parts) {
      const env = a * (0.72 + 0.28 * Math.sin(2 * Math.PI * lfo * t + ph));
      l += env * Math.sin(2 * Math.PI * f * t + ph);
      r += f > 120 ? env * Math.sin(2 * Math.PI * f * 1.0031 * t + ph * 1.7) : env * Math.sin(2 * Math.PI * f * t + ph);
    }
    // 空气：白噪声过一个低通再减去更低的低通，留下中频的一层薄雾
    const wl = rand(SEED, S_AIR, i) * 2 - 1, wr = rand(SEED, S_AIR + 1, i) * 2 - 1;
    lpL += 0.09 * (wl - lpL); lpR += 0.09 * (wr - lpR);
    hpL += 0.012 * (lpL - hpL); hpR += 0.012 * (lpR - hpR);
    const air = 0.55 * (0.8 + 0.2 * Math.sin(2 * Math.PI * 0.05 * t));
    m.L[i] += g * (l * 0.5 + (lpL - hpL) * air);
    m.R[i] += g * (r * 0.5 + (lpR - hpR) * air);
  }
}

/** 一次放电的粒响（组织的声音：暖、软、落点随机，起得快、收得慢）。id 决定这个细胞的音高 */
export function grain(m: Mix, t: number, id: number, k: number, pan: number, amp: number): void {
  const f = 520 * Math.pow(2.6, rand(SEED, S_GRAIN_F, id)); // 520–1350 Hz，每个细胞固定一个
  const a = amp * (0.55 + 0.45 * rand(SEED, S_GRAIN_A, k));
  const [gl, gr] = panLR(pan), i0 = Math.round(t * SR), len = Math.round(0.26 * SR);
  for (let j = 0; j < len && i0 + j < m.L.length; j++) {
    if (i0 + j < 0) continue;
    const x = j / SR;
    const env = Math.min(1, x / 0.0012) * Math.exp(-x / 0.055);
    const body = Math.sin(2 * Math.PI * f * x) + 0.32 * Math.sin(2 * Math.PI * f * 2.01 * x) * Math.exp(-x * 50);
    const click = x < 0.004 ? (rand(SEED, S_GRAIN_N, k * 256 + j) * 2 - 1) * (1 - x / 0.004) * 0.5 : 0;
    const v = a * (body * env + click);
    m.L[i0 + j] += v * gl; m.R[i0 + j] += v * gr;
  }
}

/** 芯片的一次刺激（机器的声音：冷、直、等长）。一个平直的纯音，起止各 4 毫秒，没有尾巴 */
export function blip(m: Mix, t: number, dur: number, pan: number, amp: number, f = 1320): void {
  const [gl, gr] = panLR(pan), i0 = Math.round(t * SR), len = Math.round(dur * SR);
  for (let j = 0; j < len && i0 + j < m.L.length; j++) {
    if (i0 + j < 0) continue;
    const x = j / SR, env = Math.min(1, x / 0.004, (dur - x) / 0.004);
    const v = amp * env * (Math.sin(2 * Math.PI * f * x) + 0.22 * Math.sin(2 * Math.PI * f * 2 * x));
    m.L[i0 + j] += v * gl; m.R[i0 + j] += v * gr;
  }
}

/** 计算机的一次计数或电极的一步扫描：极短的高频小点 */
export function tick(m: Mix, t: number, pan: number, amp: number, f = 4200): void {
  const [gl, gr] = panLR(pan), i0 = Math.round(t * SR), len = Math.round(0.0035 * SR);
  for (let j = 0; j < len && i0 + j < m.L.length; j++) {
    if (i0 + j < 0) continue;
    const x = j / len, v = amp * Math.sin(Math.PI * x) ** 2 * Math.sin(2 * Math.PI * f * (j / SR));
    m.L[i0 + j] += v * gl; m.R[i0 + j] += v * gr;
  }
}

/** 整体淡入淡出 */
export function fades(m: Mix, tIn: number, tOut: number): void {
  const n = m.L.length, dur = n / SR;
  for (let i = 0; i < n; i++) {
    const t = i / SR, g = smooth(t / tIn) * smooth((dur - t) / tOut);
    m.L[i] *= g; m.R[i] *= g;
  }
}

// —— 响度（ITU-R BS.1770 的算法：K 加权、400 毫秒分块、两道门限）——
function kWeight(x: Float32Array): Float32Array {
  // 48 kHz 下的两级滤波系数（标准给出的数值）
  const stages = [
    [1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585],
    [1.0, -2.0, 1.0, -1.99004745483398, 0.99007225036621],
  ];
  let y = Float64Array.from(x);
  for (const [b0, b1, b2, a1, a2] of stages) {
    const o = new Float64Array(y.length);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < y.length; i++) {
      const v = b0 * y[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = y[i]; y2 = y1; y1 = v; o[i] = v;
    }
    y = o;
  }
  return Float32Array.from(y);
}
/** 整段的综合响度（LUFS） */
export function loudness(m: Mix): number {
  const l = kWeight(m.L), r = kWeight(m.R), block = Math.round(0.4 * SR), hop = Math.round(0.1 * SR);
  const z: number[] = [];
  for (let s = 0; s + block <= l.length; s += hop) {
    let a = 0;
    for (let i = s; i < s + block; i++) a += l[i] * l[i] + r[i] * r[i];
    z.push(a / block);
  }
  const lk = (v: number) => -0.691 + 10 * Math.log10(Math.max(v, 1e-12));
  const mean = (a: number[]) => a.reduce((p, c) => p + c, 0) / Math.max(1, a.length);
  const abs = z.filter((v) => lk(v) > -70);
  const rel = lk(mean(abs)) - 10;
  return lk(mean(abs.filter((v) => lk(v) > rel)));
}
export function peak(m: Mix): number {
  let p = 0;
  for (let i = 0; i < m.L.length; i++) p = Math.max(p, Math.abs(m.L[i]), Math.abs(m.R[i]));
  return p;
}
export interface MasterReport { lufs: number; peak: number; rawLufs: number; gainDb: number; prePeak: number; limited: number; maxReductionDb: number }
/** 调到目标响度（一个整体增益）。峰值若还超过上限，把超出的部分柔和地压回去——只压一次，并如实报出压之前的峰值和最多压了多少。
 *  这不是限幅器：压得多了会失真，所以构建脚本在压之前的峰值超出上限太多时直接报错，回总谱里去改 */
export function master(m: Mix, targetLufs: number, ceiling = 0.84): MasterReport {
  const rawLufs = loudness(m), g = Math.pow(10, (targetLufs - rawLufs) / 20);
  for (let i = 0; i < m.L.length; i++) { m.L[i] *= g; m.R[i] *= g; }
  const prePeak = peak(m);
  let limited = 0, maxRed = 1;
  if (prePeak > ceiling) {
    const knee = ceiling * 0.8, span = ceiling - knee;
    for (let i = 0; i < m.L.length; i++) {
      // 左右声道用同一个增益，声像不会在这一下往中间跳
      const top = Math.max(Math.abs(m.L[i]), Math.abs(m.R[i]));
      if (top <= knee) continue;
      const k = (knee + span * Math.tanh((top - knee) / span)) / top;
      m.L[i] *= k; m.R[i] *= k; limited++; maxRed = Math.min(maxRed, k);
    }
  }
  return { lufs: loudness(m), peak: peak(m), rawLufs, gainDb: 20 * Math.log10(g), prePeak, limited, maxReductionDb: -20 * Math.log10(maxRed) };
}

/** 预读限幅器：提前 look 秒看到要超限的峰，把增益平滑地压下去，过了峰再用 release 秒慢慢放回来；左右声道同一个增益。
 *  和上面 master 里那个“柔和压回去”不同，这个不改波形的形状（不产生削波失真），所以全片的声轨用它 */
export function limit(m: Mix, ceiling = 0.84, look = 0.005, release = 0.12): { limited: number; maxReductionDb: number } {
  const n = m.L.length, N = Math.max(1, Math.round(look * SR));
  const need = new Float32Array(n);
  let limited = 0;
  for (let i = 0; i < n; i++) {
    const top = Math.max(Math.abs(m.L[i]), Math.abs(m.R[i]));
    need[i] = top > ceiling ? ceiling / top : 1;
    if (top > ceiling) limited++;
  }
  if (!limited) return { limited: 0, maxReductionDb: 0 };
  // 第一步：每个采样取“从现在到往后 N 个采样里最小的增益”（单调队列）
  const ahead = new Float32Array(n), q = new Int32Array(n);
  let qh = 0, qt = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (qt > qh && need[q[qt - 1]] >= need[i]) qt--;
    q[qt++] = i;
    while (q[qh] > i + N) qh++;
    ahead[i] = need[q[qh]];
  }
  // 第二步：往回放的时候慢慢来（只会比上一步更小，不会更大）
  const c = 1 - Math.exp(-1 / (release * SR));
  for (let i = 1; i < n; i++) { const up = ahead[i - 1] + (1 - ahead[i - 1]) * c; if (ahead[i] > up) ahead[i] = up; }
  // 第三步：对前 N 个采样取平均，把压下去的那一下抹平。峰所在的采样，前 N 个值都不大于它需要的增益，平均以后也不会超
  let sum = 0, minG = 1;
  for (let i = 0; i < n; i++) {
    sum += ahead[i]; if (i >= N) sum -= ahead[i - N];
    const g = Math.min(need[i], sum / Math.min(i + 1, N));
    m.L[i] *= g; m.R[i] *= g; if (g < minG) minG = g;
  }
  return { limited, maxReductionDb: -20 * Math.log10(minG) };
}

export interface FilmMaster { lufs: number; peak: number; rawLufs: number; gainDb: number; prePeak: number; limited: number; maxReductionDb: number }
/** 全片的母带：整条声轨一个增益，调到目标响度；超过上限的峰用预读限幅器压住。限幅会让响度略降，所以补一次增益再限一次 */
export function masterFilm(m: Mix, targetLufs: number, ceiling = 0.84): FilmMaster {
  const rawLufs = loudness(m);
  let gainDb = targetLufs - rawLufs, prePeak = 0, limited = 0, maxReductionDb = 0;
  const L0 = Float32Array.from(m.L), R0 = Float32Array.from(m.R);
  for (let pass = 0; pass < 3; pass++) {
    const g = Math.pow(10, gainDb / 20);
    for (let i = 0; i < m.L.length; i++) { m.L[i] = L0[i] * g; m.R[i] = R0[i] * g; }
    prePeak = peak(m);
    ({ limited, maxReductionDb } = limit(m, ceiling));
    const off = targetLufs - loudness(m);
    if (Math.abs(off) < 0.05) break;
    gainDb += off;
  }
  return { lufs: loudness(m), peak: peak(m), rawLufs, gainDb, prePeak, limited, maxReductionDb };
}

/** 一段时间里的响度（LUFS，不设门限），用来看各镜之间的平衡 */
export function loudnessOf(m: Mix, t0: number, t1: number): number {
  const i0 = Math.max(0, Math.round(t0 * SR)), i1 = Math.min(m.L.length, Math.round(t1 * SR));
  const l = kWeight(m.L.subarray(i0, i1)), r = kWeight(m.R.subarray(i0, i1));
  let a = 0;
  for (let i = 0; i < l.length; i++) a += l[i] * l[i] + r[i] * r[i];
  return -0.691 + 10 * Math.log10(Math.max(a / Math.max(1, l.length), 1e-12));
}

/** 24 位立体声 WAV */
export function wav(m: Mix): Uint8Array {
  const n = m.L.length, out = new Uint8Array(44 + n * 6), v = new DataView(out.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) out[o + i] = s.charCodeAt(i); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n * 6, true); str(8, 'WAVE'); str(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 2, true); v.setUint32(24, SR, true); v.setUint32(28, SR * 6, true); v.setUint16(32, 6, true); v.setUint16(34, 24, true);
  str(36, 'data'); v.setUint32(40, n * 6, true);
  for (let i = 0; i < n; i++) for (const [c, ch] of [[0, m.L], [1, m.R]] as [number, Float32Array][]) {
    const s = Math.max(-8388608, Math.min(8388607, Math.round(ch[i] * 8388607))), o = 44 + i * 6 + c * 3;
    out[o] = s & 255; out[o + 1] = (s >> 8) & 255; out[o + 2] = (s >> 16) & 255;
  }
  return out;
}
