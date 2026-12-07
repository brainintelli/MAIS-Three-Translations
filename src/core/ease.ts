export const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
/** 0→1 线性坡：t 从 a 走到 b */
export const ramp = (t: number, a: number, b: number) => clamp01((t - a) / (b - a));
export const smooth = (u: number) => { u = clamp01(u); return u * u * (3 - 2 * u); };
export const easeInOut = (u: number) => { u = clamp01(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };
export const easeOut = (u: number) => 1 - Math.pow(1 - clamp01(u), 3);
/** 淡入淡出包络：in0→in1 升起，out0→out1 落下 */
export const fade = (t: number, in0: number, in1: number, out0: number, out1: number) =>
  Math.min(smooth(ramp(t, in0, in1)), 1 - smooth(ramp(t, out0, out1)));
