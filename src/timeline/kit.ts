// 成片镜头共用的零件（M2）：牌、计数柱、读出区和刺激位的框、带底的标注、节律小图标、面板，
// 以及镜 5–7 演的那一轮牌的时刻和结果。各镜头从这里取，同一样东西在全片只有一种画法。
// 和别处一样：某个时刻画面是什么，只由时间决定，这里不保存任何状态。
import { rand } from '../core/rand.ts';
import { COUNT_DELAY_S, COUNT_WINDOW_S } from '../data/paper.ts';
import { CARD_DIR, SITE_HALF, ZONES, ZONE_HALF, sitePos } from '../sim/layout.ts';
import { PLAY, PLAY_RATE, PLAY_T0 } from '../sim/scenarios.ts';
import { INK, type Sketch } from '../ui/sketch.ts';
import { square } from './final.ts';
import type { FilmEnv } from './types.ts';

/** 20 像素的小字（英文副行、行标）用这个颜色：比钢灰亮一档才读得清 */
export const SOFT_INK = 'rgba(230,237,245,0.8)';
/** 面板的发丝线边（和论文数据卡同一个颜色） */
export const HAIR = '#2A3542';
const SEED = 20250315, S_ICON = 9100; // 节律小图标用的随机流（和别处都不共用）

// —— 镜 5–7 演的那一轮牌：先给 A 区发一张，再给 A、B、C 各发一张；发牌后 0.1 s 起数 1 s。全部从烘焙场景里读 ——
const uOf = (t: number) => (t - PLAY_T0) / PLAY_RATE; // 生物时刻 → 从镜 5 开头起算的影片秒
export const ROUND = (() => {
  const one = PLAY.stims[0], three = PLAY.stims.slice(1), win0 = three[0].t + COUNT_DELAY_S, win1 = win0 + COUNT_WINDOW_S;
  return {
    one, three, win0, win1,
    uSingle: uOf(one.t), uTriple: uOf(three[0].t), uWin0: uOf(win0), uWin1: uOf(win1), // 都是“从镜 5 开头起算的影片秒”
    /** 从镜 5 开头起算的影片秒 → 模拟里的时刻 */
    tau: (uFromDeal: number) => PLAY_T0 + uFromDeal * PLAY_RATE,
  };
})();
/** 三个读出区在 [t0, t1) 里各放电多少次 */
export const zoneCounts = (e: FilmEnv, key: string, t0: number, t1: number): number[] =>
  e.zoneMask.map((m) => (t1 > t0 ? e.src[key].count(m, t0, t1) : 0));
/** 这一轮的结果：三个区在计数窗里的次数、放电最多的区、它那张牌、这一轮最大的牌、按规则算不算对 */
export function roundResult(e: FilmEnv): { final: number[]; top: number; played: number; best: number; ok: boolean } {
  const final = zoneCounts(e, 'play', ROUND.win0, ROUND.win1), top = final.indexOf(Math.max(...final));
  const played = ROUND.three.find((d) => d.zone === top)!.card, best = Math.max(...ROUND.three.map((d) => d.card));
  return { final, top, played, best, ok: played === best };
}

// —— 读出区和刺激位：界面层的白框，跟着这一帧主画面的相机走 ——
/** 三个读出区的白框和字母。a 可以按区给 */
export function zones(e: FilmEnv, a: number | ((zi: number) => number)): void {
  ZONES.forEach((z, zi) => { const al = typeof a === 'number' ? a : a(zi); if (al > 0.003) e.ui.zone(zi, square(e, z.x, z.z, ZONE_HALF), al); });
}
/** 12 个刺激位的小方框，各用一小段发丝线连到自己的读出区。active 的那几个描成白色 */
export function sites(e: FilmEnv, a: number | ((zi: number, card: number) => number), active: (zi: number, card: number) => boolean = () => false): void {
  let i = 0;
  ZONES.forEach((zn, zi) => {
    for (const c of [4, 3, 2, 1]) {
      const [sx, sz] = sitePos(zi, c), d = CARD_DIR[c], al = typeof a === 'number' ? a : a(zi, c);
      e.ui.site(i++, square(e, sx, sz, SITE_HALF),
        [e.project(zn.x + d[0] * ZONE_HALF, 0, zn.z + d[1] * ZONE_HALF), e.project(sx - d[0] * SITE_HALF, 0, sz - d[1] * SITE_HALF)], al, active(zi, c));
    }
  });
}

// —— 牌：和镜 1 那张（界面层 SVG）同一个样子，画在画布上，数量不限 ——
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]], 2: [[-12, -12], [12, 12]], 3: [[-14, -14], [0, 0], [14, 14]], 4: [[-12, -12], [12, -12], [-12, 12], [12, 12]],
};
/** 一张牌：冷白线框，1–4 个点，下方是小地图（一个读出区连着四个刺激位，这张牌对应的那个涂实）。
 *  (x, y) 是牌的中心，scale = 1 时 100 × 140 像素。strong：描边加粗（这张牌正被用到）；map: false 不画小地图。
 *  牌是界面，只用冷白和钢灰，不发光，也不染成青色或琥珀色。scale 不要小于 0.84，角上的数字才不小于 20 像素 */
export function card(sk: Sketch, x: number, y: number, value: number, a: number, scale = 1, opts: { strong?: boolean; map?: boolean } = {}): void {
  if (a <= 0.003) return;
  if (scale * 24 < 20 - 1e-6) throw new Error('card drawn too small: its corner number would be under 20 px');
  sk.push(x, y, scale);
  sk.rect(-50, -70, 100, 140, { fill: 'rgba(11,16,23,0.94)', stroke: INK.white, lw: opts.strong ? 3.5 : 2, r: 8, a });
  sk.rect(-43, -63, 86, 126, { stroke: 'rgba(132,147,166,0.5)', lw: 1, r: 4, a });
  sk.text(String(value), -36, -36, { mono: true, weight: 500, size: 24, align: 'center', a });
  sk.push(36, 36, 1, Math.PI); sk.text(String(value), 0, 0, { mono: true, weight: 500, size: 24, align: 'center', a }); sk.pop();
  for (const [px, py] of PIPS[value]) sk.circle(px, py - 14, 6.5, { fill: INK.white, a });
  if (opts.map !== false) {
    const my = 38;
    sk.rect(-6, my - 6, 12, 12, { stroke: INK.gray, lw: 1.25, a });
    for (const v of [1, 2, 3, 4]) {
      const [dx, dy] = CARD_DIR[v], on = v === value;
      sk.line(dx * 6, my + dy * 6, dx * 11, my + dy * 11, { stroke: INK.gray, lw: 1, a });
      sk.rect(dx * 15 - 4, my + dy * 15 - 4, 8, 8, { fill: on ? INK.white : undefined, stroke: on ? INK.white : INK.gray, lw: 1.25, a });
    }
  }
  sk.pop();
}

/** 计数柱（和镜 1 那根同一个样子）：(x, yBottom) 是柱子的右下角，满格 = max，h 是满格的高度。数字由调用的地方自己写 */
export function countBar(sk: Sketch, x: number, yBottom: number, value: number, max: number, a: number, h = 180): void {
  const fh = Math.round((Math.min(value, max) / max) * h), edge = 'rgba(230,237,245,0.55)';
  sk.rect(x - 14, yBottom - h, 14, h, { fill: 'rgba(11,16,23,0.6)', stroke: edge, lw: 1.25, a });
  if (fh > 0) sk.rect(x - 14, yBottom - fh, 14, fh, { fill: INK.white, a });
  for (let k = 1; k < 4; k++) sk.line(x - 22, yBottom - (k * h) / 4, x - 14, yBottom - (k * h) / 4, { stroke: edge, lw: 1.25, a });
}

/** 带深色底的中英标注：压在电极栅格和放电上也读得清。(x, y) 是第一行的基线 */
export function tag(sk: Sketch, pair: readonly string[], x: number, y: number, a: number, size = 24, align: CanvasTextAlign = 'left'): void {
  const sub = Math.max(20, Math.round(size * 0.82));
  const w = (sk.dual ? Math.max(sk.width(pair[0], { size, weight: 500 }), sk.width(pair[1], { size: sub })) : sk.width(sk.one(pair), { size, weight: 500 })) + 20;
  const x0 = align === 'center' ? x - w / 2 : align === 'right' ? x - w + 10 : x - 10;
  sk.rect(x0, y - size - 6, w, (sk.dual ? size + sub + 8 : size) + 18, { fill: INK.void, a: a * 0.8 });
  sk.label(pair, x, y, { size, align, a });
}

/** 刺激节律的小图标：regular = 等距的梳齿（“奖励”），否则疏密高低都不规则（“惩罚”）。(x, y) 是基线的左端。
 *  只表示节律，高度不表示强弱 */
export function rhythmIcon(sk: Sketch, x: number, y: number, w: number, h: number, regular: boolean, a: number, salt = 0): void {
  sk.line(x, y, x + w, y, { stroke: INK.cyan, lw: 1.25, a: a * 0.6 });
  if (regular) { for (let i = 0; i < 9; i++) { const px = x + ((i + 0.5) / 9) * w; sk.line(px, y, px, y - h * 0.4, { stroke: INK.cyan, lw: 2.5, a }); } return; }
  for (let i = 0; i < 5; i++) {
    const px = x + (0.06 + 0.88 * rand(SEED, S_ICON + salt, i * 2)) * w;
    sk.line(px, y, px, y - h * (0.12 + 0.88 * rand(SEED, S_ICON + salt, i * 2 + 1)), { stroke: INK.cyan, lw: 2.5, a });
  }
}

/** 界面层的面板（和论文数据卡同一种底和边）。计算机一侧的东西都画在这种面板上；title 写在左上角 */
export function panel(sk: Sketch, x: number, y: number, w: number, h: number, a: number, title?: readonly string[]): void {
  sk.rect(x, y, w, h, { fill: 'rgba(11,16,23,0.94)', stroke: HAIR, lw: 1, a });
  if (title) sk.label(title, x + 28, y + 46, { size: 24, a });
}
