// 计数器式哈希随机数：同样的 (seed, stream, index) 永远给出同一个数。
// 渲染与模拟目录内不允许使用 Math.random / Date.now / performance.now。

export function hash32(a: number, b: number, c: number): number {
  let h = (a | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = (h + Math.imul(b | 0, 0xc2b2ae35)) | 0;
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f);
  h = (h + Math.imul(c | 0, 0x165667b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return h >>> 0;
}

/** 均匀分布 [0,1) */
export function rand(seed: number, stream: number, index: number): number {
  return hash32(seed, stream, index) / 4294967296;
}

/** 标准正态（Box–Muller，占用 index 与 index+1 两个计数） */
export function randn(seed: number, stream: number, index: number): number {
  const u = Math.max(rand(seed, stream, index * 2), 1e-9);
  const v = rand(seed, stream, index * 2 + 1);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/** 指数分布，均值为 mean */
export function randExp(seed: number, stream: number, index: number, mean: number): number {
  return -Math.log(Math.max(1 - rand(seed, stream, index), 1e-9)) * mean;
}
