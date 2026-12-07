// 做到成片质量的镜头（M1b 定妆）：镜 1–2 主视觉、镜 10 数据卡的背景、落版的背景。
// 和别处一样：某个时刻画面是什么，只由时间决定，这里不保存任何状态。
import { COUNT_DELAY_S, FACTS } from '../data/paper.ts';
import { easeInOut, easeOut, fade, lerp, ramp, smooth } from '../core/ease.ts';
import { CARD_DIR, COLS, PITCH, ROWS, SENSE_H, SENSE_W, SITE_HALF, ZONES, ZONE_HALF, sitePos } from '../sim/layout.ts';
import { COLD, COLD_RATE } from '../sim/scenarios.ts';
import { STR } from '../ui/strings.ts';
import type { Pt } from '../ui/ui.ts';
import type { StimDraw } from '../world/world.ts';
import { HERO, HERO2, TOP, mixKey, toCam } from './cams.ts';
import type { Shot } from './film-schedule.ts';
import type { FilmEnv, FinalShot, SoundCue, WorldPlan } from './types.ts';

export const slowLabel = (rate: number) => '×1/' + Math.round(1 / rate);
/** 取最近的刺激，换算成画面上的年龄（影片秒） */
export const stimDraws = (e: FilmEnv, key: string, tau: number, rate: number): StimDraw[] =>
  e.src[key].stims(tau, 2.2 * rate).map((s) => ({ x: s.x, z: s.z, age: (tau - s.t) / rate, amp: s.amp }));
/** 芯片平面上一个正方形的四个角，投到画面上 */
export const square = (e: FilmEnv, x: number, z: number, hw: number): Pt[] =>
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => e.project(x + sx * hw, 0, z + sz * hw));

/** 单语版的标注少几行字，标注下面那根引线的起点跟着上移这么多。
 *  用到的两个数是照 style.css 里 .note 的行高量出来的：组织标注少两行（58），芯片标注少一行（29）；改了那里的字号要回来改这里 */
const noteLift = (e: FilmEnv, px: number): number => (e.lang === 'en' || e.lang === 'zh' ? px : 0);

const D = COLD.stims[0]; // 开场发的那一张牌：时刻、区和牌面都从烘焙场景里读
const U_DEAL = D.t / COLD_RATE; // 镜 1 开始后 2.4 秒
const PULL = 2.4; // 镜 2 开头，从斜俯视拉到正俯视用的秒数
const SCAN0 = 1.6, SCAN1 = 5.0; // 电极逐行扫亮的起止（镜 2 内的秒数）
const STIM_HOLD = Number(FACTS.dealS.value) / COLD_RATE; // 发牌刺激 0.02 秒，按慢放倍率换成影片秒
const U_COUNT = 3.0; // 镜 1 里计数柱出现的时刻
/** 声音要对上的几个画面时刻（见 src/audio/score.ts） */
const COUNT_OUT: [number, number] = [0.2, 1.0]; // 镜 2 开头，计数柱在这段时间里淡出
export const OPENING = { U_DEAL, SCAN0, SCAN1, STIM_HOLD, U_COUNT, COUNT_OUT, PULL };

/** 镜 1 里出现的牌、刺激位、读出区和计数。镜 2 开头接着画再淡出，不在交接处一帧消失 */
function carry(e: FilmEnv, u1: number, a: number): void {
  const { ui } = e, tau = u1 * COLD_RATE;
  const s1 = a * smooth(ramp(u1, 1.4, 1.6));
  if (s1 > 0) {
    const [sx, sz] = sitePos(D.zone, D.card), pts = square(e, sx, sz, SITE_HALF), d = CARD_DIR[D.card], zn = ZONES[D.zone];
    const tx = pts[1][0] + 150, ty = pts[1][1] - 150, k = easeOut(ramp(u1, 1.4, 2.25));
    const cx = lerp(tx + 380, tx, k), cy = lerp(ty - 40, ty, k); // 从右边 380 像素处滑入：再远的话，头几帧每帧要跳将近一张牌宽，看着发抖
    ui.card(0, { x: cx, y: cy, value: D.card, alpha: s1, scale: 1 });
    ui.site(0, pts, [e.project(zn.x + d[0] * ZONE_HALF, 0, zn.z + d[1] * ZONE_HALF), e.project(sx - d[0] * SITE_HALF, 0, sz - d[1] * SITE_HALF)],
      smooth(ramp(u1, 1.8, 2.2)) * s1, u1 >= U_DEAL);
    ui.leader(0, cx - 50, cy + 70, pts[1][0], pts[1][1], smooth(ramp(u1, 2.1, 2.38)), s1 * (u1 >= 2.1 ? 1 : 0));
  }
  const s1c = a * smooth(ramp(u1, U_COUNT, U_COUNT + 0.3));
  if (s1c > 0) {
    const zi = D.zone, t0 = D.t + COUNT_DELAY_S; // 发牌后多久起计数（FACTS.countDelayS）
    const pts = square(e, ZONES[zi].x, ZONES[zi].z, ZONE_HALF);
    ui.zone(zi, pts, s1c);
    ui.count(pts[3][0], pts[3][1], tau >= t0 ? e.src.cold.count(e.zoneMask[zi], t0, tau) : 0, 40, s1c);
  }
}

/** 计数的声音：读出区里的每一次放电，从发牌后 0.1 秒起，每数到一次点一下（和 carry 里计数柱数的是同一批放电）。
 *  计数柱在画面上淡入淡出时，这个声音跟着；柱子没了就不再响。只列出落在 [from, to) 里的 */
function countCues(e: FilmEnv, open: Shot, chip: Shot, from: number, to: number): SoundCue[] {
  const { st, sn } = e.raw.cold, mask = e.zoneMask[D.zone], out: SoundCue[] = [];
  for (let i = 0; i < st.length; i++) {
    if (st[i] < D.t + COUNT_DELAY_S || !mask[sn[i]]) continue;
    const t = open.t0 + st[i] / COLD_RATE;
    if (t < from || t >= to) continue;
    const c = smooth(ramp(t - open.t0, U_COUNT, U_COUNT + 0.3)) * (1 - smooth(ramp(t - chip.t0, COUNT_OUT[0], COUNT_OUT[1])));
    if (c > 1 / 50) out.push({ t: t + 0.012, kind: 'tick', amp: 0.1 * c, at: [e.L.pos[sn[i] * 3], e.L.pos[sn[i] * 3 + 2]] });
  }
  return out;
}

/** 镜 1–2：冷开场，然后拉开到整片芯片。两镜共用一段连续的模拟，中间不断开 */
export function opening(open: Shot, chip: Shot): { open: FinalShot; chip: FinalShot } {
  const len1 = open.t1 - open.t0;
  if ((chip.t1 - open.t0) * COLD_RATE > COLD.duration) throw new Error('cold scenario is shorter than shots 1-2');
  const plan = (e: FilmEnv, u1: number, key: Parameters<typeof toCam>[0], A: number, scan?: { rows: number; hold: number; head: number }): WorldPlan => {
    const tau = u1 * COLD_RATE;
    return { passes: [{ cam: toCam(key), layers: [{ key: 'cold', tau, rate: COLD_RATE }], stims: stimDraws(e, 'cold', tau, COLD_RATE), stimHold: STIM_HOLD, scan }], gain: 1, fade: A };
  };
  return {
    // 镜 1：斜俯视近景。一张牌滑入 → 一次青色刺激 → 琥珀色回应 → 计数柱升起
    open: {
      world: (u, _sh, _T, e, A) => plan(e, u, mixKey(HERO, HERO2, ramp(u, 0, len1)), A),
      ui(u, _sh, _T, e, A) {
        const { ui } = e;
        ui.sim(A); ui.slow(slowLabel(COLD_RATE), A);
        // 说明常驻整个镜头；指向组织的那根细线只在开头留一会儿
        ui.note('tissue', 96, 92, A * fade(u, 0.5, 1.0, len1 - 0.55, len1 - 0.15));
        const [ax, ay] = e.project(-1.7, 0.085, -0.3);
        ui.leader(3, 116, 232 - noteLift(e, 58), ax, ay, 1, A * fade(u, 0.7, 1.2, 2.2, 2.7));
        carry(e, u, A);
      },
      sound: (sh, e) => countCues(e, open, chip, sh.t0, sh.t1),
    },
    // 镜 2：拉开到正俯视，电极一行一行扫亮，数到 26,400
    chip: {
      world(u, _sh, T, e, A) {
        const done = smooth(ramp(u, SCAN1, SCAN1 + 0.9));
        return plan(e, T - open.t0, mixKey(HERO2, TOP, easeInOut(ramp(u, 0, PULL))), A,
          { rows: ROWS * ramp(u, SCAN0, SCAN1), hold: lerp(1, 0.45, done), head: 1 - done });
      },
      ui(u, _sh, T, e, A) {
        const { ui } = e;
        ui.sim(A); ui.slow(slowLabel(COLD_RATE), A);
        carry(e, T - open.t0, 1 - smooth(ramp(u, COUNT_OUT[0], COUNT_OUT[1])));
        const aChip = A * smooth(ramp(u, 1.0, 1.5));
        ui.note('chip', 96, 92, aChip, true);
        const [ax, ay] = e.project(-SENSE_W / 2 + 0.1, 0, -SENSE_H / 2 + 0.08);
        const up = noteLift(e, 29);
        ui.leader(3, 116, 168 - up, ax, ay, 1, aChip * smooth(ramp(ay, 185 - up, 240 - up))); // 角点靠近标注时渐隐，不硬切
        const n = Math.floor(ROWS * ramp(u, SCAN0, SCAN1) + 1e-6) * COLS;
        ui.readout(n.toLocaleString('en-US'), STR.sk.electrodes[0], STR.sk.electrodes[1], A * smooth(ramp(u, SCAN0 - 0.5, SCAN0 - 0.1)), true);
        ui.scale((0.5 / PITCH) * 8, A * smooth(ramp(u, PULL, PULL + 0.4)));
      },
      // 电极逐行扫亮：每扫一行点一下，匀速
      sound(sh, e) {
        if (COLS * ROWS !== Number(FACTS.electrodes.value.replace(/,/g, ''))) throw new Error('electrode grid changed; check the scan sound');
        const scan: SoundCue[] = Array.from({ length: ROWS }, (_, r) => ({ t: sh.t0 + SCAN0 + ((r + 1) / ROWS) * (SCAN1 - SCAN0), kind: 'tick', amp: 0.08, f: 5600 }));
        return [...countCues(e, open, chip, sh.t0, sh.t1), ...scan];
      },
    },
  };
}

/** 数据卡和落版后面那层压暗的正俯视世界：只有自发放电，没有刺激 */
export function backdrop(tau: number, gain: number, A: number): WorldPlan {
  // pulses: false —— 卡片后面不画沿突起跑的脉冲，免得抢卡片，也免得被看成“信号在线路上跑”
  return { passes: [{ cam: toCam(TOP), layers: [{ key: 'idle', tau, rate: COLD_RATE, pulses: false }], stims: [], stimHold: STIM_HOLD }], gain, fade: A };
}

/** 镜 10：论文数据卡（放电间隔）。背景的放电是示意模拟，角标改口说明。
 *  镜 10、11 背后是同一层世界，连着放：镜 10 结尾只有卡片自己淡出，世界和角标不动 */
export const p90: FinalShot = {
  world: (u, _sh, _T, _e, A) => backdrop(u * COLD_RATE, 0.3, A),
  ui(u, sh, _T, e, A) { e.ui.paperCard(A * (1 - smooth(ramp(u, sh.t1 - sh.t0 - 0.3, sh.t1 - sh.t0)))); e.ui.sim(A, true); },
};

/** 落版后面的世界：压到很暗，只剩一点呼吸 */
export const endWorld = (uEnd: number): WorldPlan => backdrop(uEnd * COLD_RATE, 0.05, smooth(ramp(uEnd, 0.1, 0.8)));
