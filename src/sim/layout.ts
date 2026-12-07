// 组织与芯片的几何。单位：毫米。芯片感应区居中于原点，位于 y=0 平面，x 向右，z 向“下”（俯视时屏幕下方）。
import { rand, randn } from '../core/rand.ts';

// —— 论文给出的设备参数（SPEC）——
export const SENSE_W = 3.85; // mm
export const SENSE_H = 2.1; // mm
export const PITCH = 0.0175; // mm，电极间距 17.5 µm
export const COLS = 220; // 3.85 / 0.0175
export const ROWS = 120; // 2.10 / 0.0175，220 × 120 = 26,400

// —— 牌局布局（示意）——
export interface Zone { id: 'A' | 'B' | 'C'; x: number; z: number }
export const ZONES: Zone[] = [
  { id: 'A', x: -1.2, z: 0 },
  { id: 'B', x: 0, z: 0 },
  { id: 'C', x: 1.2, z: 0 },
];
export const ZONE_HALF = 0.24;
export const SITE_OFFSET = 0.44;
export const SITE_HALF = 0.061; // 刺激位标记的半宽（3.5 个电极）
/** 牌面点数 → 刺激位方位：上=4、左=3、右=2、下=1（论文 Fig 3a；Methods 中对应 red2 > red1 > black2 > black1） */
// 注意：这里的读出区和刺激位是为讲清牌局摆放的示意布局；论文里是反过来，按组织的活跃分布选区。
export const CARD_DIR: Record<number, [number, number]> = {
  4: [0, -1],
  3: [-1, 0],
  2: [1, 0],
  1: [0, 1],
};
export function sitePos(zone: number, card: number): [number, number] {
  const z = ZONES[zone];
  const d = CARD_DIR[card];
  return [z.x + d[0] * SITE_OFFSET, z.z + d[1] * SITE_OFFSET];
}

// —— 组织切片外形：带起伏的椭圆 ——
export const TISSUE = { rx: 1.8, rz: 0.97, a3: 0.035, p3: 0.7, a5: 0.022, p5: 2.1, a2: 0.03, p2: 1.3 };
export function tissueLevel(x: number, z: number): number {
  // <1 在组织内，=1 在边缘
  const th = Math.atan2(z / TISSUE.rz, x / TISSUE.rx);
  const w = 1 + TISSUE.a2 * Math.sin(2 * th + TISSUE.p2) + TISSUE.a3 * Math.sin(3 * th + TISSUE.p3) + TISSUE.a5 * Math.sin(5 * th + TISSUE.p5);
  const r = Math.hypot(x / TISSUE.rx, z / TISSUE.rz);
  return r / w;
}

export interface Layout {
  n: number;
  pos: Float32Array; // 3n
  rad: Float32Array; // n，胞体半径 mm
  bright: Float32Array; // n，静息亮度的个体差异 0..1
  base: Float32Array; // n，自发放电率 Hz
  m: number;
  epre: Int32Array;
  epost: Int32Array; // 装饰性短突起为 -1
  ectrl: Float32Array; // 3m，二次贝塞尔控制点
  eend: Float32Array; // 3m，终点（传导边为突触后胞体位置）
  ekind: Uint8Array; // 0 传导边，1 装饰短突起
  out: number[][]; // 每个神经元的传出传导边
}

// 每个用途一条独立的随机流，互不借用编号
const S_CLUSTER = 11, S_POS = 12, S_RAD = 13, S_RATE = 14, S_EDGE = 15, S_STUB_ANG = 16, S_STUB_LEN = 17, S_STUB_Y = 18, S_STUB_BEND = 19,
  S_EDGE_BEND = 21, S_EDGE_Y = 22, S_BRIGHT = 23, S_HEIGHT = 212;

export function buildLayout(seed: number, n = 820): Layout {
  // 1) 团簇中心：读出区、刺激位各放一个，其余随机
  const centers: { x: number; z: number; s: number; w: number }[] = [];
  for (const zn of ZONES) centers.push({ x: zn.x, z: zn.z, s: 0.15, w: 2.4 });
  for (let zi = 0; zi < 3; zi++) for (const c of [1, 2, 3, 4]) {
    const [x, z] = sitePos(zi, c);
    centers.push({ x, z, s: 0.085, w: 0.85 });
  }
  let k = 0;
  while (centers.length < 44) {
    const x = (rand(seed, S_CLUSTER, k * 3) * 2 - 1) * TISSUE.rx;
    const z = (rand(seed, S_CLUSTER, k * 3 + 1) * 2 - 1) * TISSUE.rz;
    const s = 0.06 + rand(seed, S_CLUSTER, k * 3 + 2) * 0.1;
    k++;
    if (tissueLevel(x, z) < 0.9) centers.push({ x, z, s, w: 1 });
  }
  const wsum = centers.reduce((a, c) => a + c.w, 0);

  // 2) 胞体位置：拒绝采样，保持最小间距
  const pos = new Float32Array(n * 3);
  const rad = new Float32Array(n);
  const bright = new Float32Array(n);
  const base = new Float32Array(n);
  const MIN_D = 0.024;
  let placed = 0, attempt = 0;
  while (placed < n && attempt < n * 400) {
    const a = attempt++;
    let x: number, z: number;
    if (rand(seed, S_POS, a * 5) < 0.2) {
      x = (rand(seed, S_POS, a * 5 + 1) * 2 - 1) * TISSUE.rx * 1.05;
      z = (rand(seed, S_POS, a * 5 + 2) * 2 - 1) * TISSUE.rz * 1.05;
    } else {
      let pick = rand(seed, S_POS, a * 5 + 3) * wsum, ci = 0;
      while (ci < centers.length - 1 && pick > centers[ci].w) { pick -= centers[ci].w; ci++; }
      const c = centers[ci];
      x = c.x + randn(seed, S_POS + 100, a * 2) * c.s;
      z = c.z + randn(seed, S_POS + 100, a * 2 + 1) * c.s;
    }
    if (tissueLevel(x, z) > 0.965) continue;
    let ok = true;
    for (let j = 0; j < placed; j++) {
      const dx = pos[j * 3] - x, dz = pos[j * 3 + 2] - z;
      if (dx * dx + dz * dz < MIN_D * MIN_D) { ok = false; break; }
    }
    if (!ok) continue;
    pos[placed * 3] = x;
    pos[placed * 3 + 1] = 0.02 + rand(seed, S_HEIGHT, placed) * 0.13; // 切片内的高度
    pos[placed * 3 + 2] = z;
    rad[placed] = 0.0072 + rand(seed, S_RAD, placed) * 0.0048; // 半径 7–12 µm
    bright[placed] = rand(seed, S_BRIGHT, placed);
    // 自发放电率：对数正态，多数安静、少数活跃
    const ln = Math.exp(randn(seed, S_RATE, placed) * 0.85);
    base[placed] = Math.min(4, Math.max(0.03, 0.08 * ln));
    placed++;
  }
  if (placed < n) throw new Error(`layout: only placed ${placed}/${n}`);

  // 3) 传导边：偏向“流向最近读出区”的邻居
  const epre: number[] = [], epost: number[] = [], ectrl: number[] = [], eend: number[] = [], ekind: number[] = [];
  const out: number[][] = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) {
    const xi = pos[i * 3], zi = pos[i * 3 + 2];
    let zb = 0, zd = 1e9;
    for (let q = 0; q < 3; q++) { const d = Math.hypot(ZONES[q].x - xi, ZONES[q].z - zi); if (d < zd) { zd = d; zb = q; } }
    let fx = ZONES[zb].x - xi, fz = ZONES[zb].z - zi;
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const inward = zd > 0.08 ? 1 : 0; // 到了读出区中心就不再有方向偏好
    const cand: { j: number; s: number; d: number }[] = [];
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const dx = pos[j * 3] - xi, dz = pos[j * 3 + 2] - zi;
      const d = Math.hypot(dx, dz);
      if (d < 0.03 || d > 0.4) continue;
      const align = (dx * fx + dz * fz) / d;
      const s = inward * align * 1.1 - d / 0.2 + rand(seed, S_EDGE, i * 1024 + (j & 1023)) * 0.7;
      cand.push({ j, s, d });
    }
    cand.sort((p, q) => q.s - p.s || p.j - q.j);
    const deg = 3;
    for (let c = 0; c < Math.min(deg, cand.length); c++) {
      const j = cand[c].j, e = epre.length;
      const xj = pos[j * 3], yj = pos[j * 3 + 1], zj = pos[j * 3 + 2];
      const mx = (xi + xj) / 2, mz = (zi + zj) / 2;
      const px = -(zj - zi), pz = xj - xi; // 垂直方向
      const bend = (rand(seed, S_EDGE_BEND, e) - 0.5) * 0.55;
      ectrl.push(mx + px * bend, (pos[i * 3 + 1] + yj) / 2 + (rand(seed, S_EDGE_Y, e) - 0.3) * 0.05, mz + pz * bend);
      eend.push(xj, yj, zj);
      epre.push(i); epost.push(j); ekind.push(0);
      out[i].push(e);
    }
    // 4) 装饰性短突起：不传导，只让画面像组织
    for (let sIdx = 0; sIdx < 3; sIdx++) {
      const e = epre.length;
      const ang = rand(seed, S_STUB_ANG, i * 4 + sIdx) * Math.PI * 2;
      const len = 0.04 + Math.pow(rand(seed, S_STUB_LEN, i * 4 + sIdx), 2) * 0.2;
      const ex = xi + Math.cos(ang) * len, ez = zi + Math.sin(ang) * len;
      const ey = Math.max(0.01, pos[i * 3 + 1] + (rand(seed, S_STUB_Y, i * 4 + sIdx) - 0.5) * 0.06);
      const b = (rand(seed, S_STUB_BEND, i * 4 + sIdx) - 0.5) * 1.1;
      ectrl.push((xi + ex) / 2 - Math.sin(ang) * len * b, (pos[i * 3 + 1] + ey) / 2, (zi + ez) / 2 + Math.cos(ang) * len * b);
      eend.push(ex, ey, ez);
      epre.push(i); epost.push(-1); ekind.push(1);
    }
  }
  return {
    n, pos, rad, bright, base, m: epre.length,
    epre: Int32Array.from(epre), epost: Int32Array.from(epost),
    ectrl: Float32Array.from(ectrl), eend: Float32Array.from(eend), ekind: Uint8Array.from(ekind), out,
  };
}

export function neuronsInZone(L: Layout, zone: number): number[] {
  const z = ZONES[zone], r: number[] = [];
  for (let i = 0; i < L.n; i++) {
    if (Math.abs(L.pos[i * 3] - z.x) <= ZONE_HALF && Math.abs(L.pos[i * 3 + 2] - z.z) <= ZONE_HALF) r.push(i);
  }
  return r;
}
