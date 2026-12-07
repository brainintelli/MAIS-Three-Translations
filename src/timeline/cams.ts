// 机位。相机用“看向哪、从哪个角度、取景多高”描述，推拉时景别单调变化。
import { lerp } from '../core/ease.ts';
import { PITCH } from '../sim/layout.ts';
import type { CamState } from '../world/world.ts';

export interface CamKey { tgt: [number, number, number]; az: number; el: number; fov: number; viewH: number; aperture: number }

/** 主视角：斜俯视近景，看 A 区一带 */
export const HERO: CamKey = { tgt: [-1.0, 0, -0.1], az: 7, el: 31, fov: 32, viewH: 1.5, aperture: 0.034 };
export const HERO2: CamKey = { ...HERO, az: 4, el: 33, viewH: 1.4 };
/** 仪器俯视：正俯视，取景高度让电极间距正好是 8 个参考像素 */
export const TOP: CamKey = { tgt: [0, 0, 0], az: 0, el: 90, fov: 14, viewH: (1080 / 8) * PITCH, aperture: 0 };

export function mixKey(a: CamKey, b: CamKey, u: number): CamKey {
  return {
    tgt: [lerp(a.tgt[0], b.tgt[0], u), lerp(a.tgt[1], b.tgt[1], u), lerp(a.tgt[2], b.tgt[2], u)],
    az: lerp(a.az, b.az, u), el: lerp(a.el, b.el, u), fov: lerp(a.fov, b.fov, u),
    viewH: Math.exp(lerp(Math.log(a.viewH), Math.log(b.viewH), u)), aperture: lerp(a.aperture, b.aperture, u),
  };
}
export function toCam(k: CamKey): CamState {
  const d = k.viewH / 2 / Math.tan((k.fov * Math.PI) / 360);
  const az = (k.az * Math.PI) / 180, el = (k.el * Math.PI) / 180;
  return {
    pos: [k.tgt[0] + d * Math.sin(az) * Math.cos(el), k.tgt[1] + d * Math.sin(el), k.tgt[2] + d * Math.cos(az) * Math.cos(el)],
    tgt: k.tgt, fov: k.fov, aperture: k.aperture,
  };
}

/** 世界里的一点落在画面左右的什么位置：-1 = 左边缘，0 = 正中，+1 = 右边缘（16:9）。声音的声像用它 */
export function screenX(k: CamKey, x: number, y: number, z: number): number {
  return camScreenX(toCam(k), 16 / 9, x, y, z);
}
/** 同上，直接给相机状态和画幅宽高比（小窗的画幅不是 16:9） */
export function camScreenX(c: CamState, aspect: number, x: number, y: number, z: number): number {
  const f = [c.tgt[0] - c.pos[0], c.tgt[1] - c.pos[1], c.tgt[2] - c.pos[2]];
  const fl = Math.hypot(f[0], f[1], f[2]); f[0] /= fl; f[1] /= fl; f[2] /= fl;
  // 相机的“上”默认是 (0, 0, -1)（见 world.ts），镜 12 会另给 up；右 = 前 × 上（和 three.js 的 lookAt 一致）
  const u = c.up ?? [0, 0, -1];
  const r = [f[1] * u[2] - f[2] * u[1], f[2] * u[0] - f[0] * u[2], f[0] * u[1] - f[1] * u[0]];
  const rl = Math.hypot(r[0], r[1], r[2]) || 1;
  const d = [x - c.pos[0], y - c.pos[1], z - c.pos[2]];
  const xc = (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) / rl, zc = d[0] * f[0] + d[1] * f[1] + d[2] * f[2];
  return xc / (zc * Math.tan((c.fov * Math.PI) / 360) * aspect);
}

/** 画在画面上某一块（[x, y, w, h]，参考像素）里的东西，声音放多大：面积比的四次方根（占四分之一画面 → 0.71，约 −3 dB）。
 *  用平方根（按边长）的话，镜 12 三块小芯片上的声音比底声低十几 dB，几乎听不见（M2 第二轮审查）。总谱（score.ts）和镜 12 的刺激声共用这一条 */
export const soundSize = (r: [number, number, number, number]): number => Math.pow((r[2] * r[3]) / (1920 * 1080), 0.25);
