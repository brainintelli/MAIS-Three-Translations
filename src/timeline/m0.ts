// M0 技术验证片段（30.5 秒）：镜 1 冷开场 → 推到正俯视并发牌 → 论文数据卡 → 落版。
// 这里只决定“某个时刻画面是什么”，不保存任何状态。
import { COUNT_DELAY_S } from '../data/paper.ts';
import { easeInOut, easeOut, fade, lerp, ramp, smooth } from '../core/ease.ts';
import { PITCH, SENSE_H, SENSE_W, ZONES, ZONE_HALF, SITE_HALF, CARD_DIR, sitePos } from '../sim/layout.ts';
import { HERO, HERO2, TOP, mixKey, toCam } from './cams.ts';
import { M0, M0_RATE } from '../sim/scenarios.ts';
import type { ActivitySource } from '../sim/source.ts';
import type { CamState } from '../world/world.ts';
import type { Lang, Pt, UI } from '../ui/ui.ts';
import captions from '../data/captions.json';
import { CUES, CUE_FADE_IN, CUE_FADE_OUT } from './m0-cues.ts';

export const FPS = 30;
export const DURATION = 30.5;
export const RATE = M0_RATE;
export const STILLS = [{ id: 'A-hero', t: 5.0 }, { id: 'B-topdown-deal', t: 9.0 }, { id: 'C-paper-card', t: 18 }, { id: 'D-endcard', t: 29.5 }];

const CAP = Object.fromEntries(captions.map((c) => [c.id, c]));
const CUE = Object.fromEntries(CUES.map((c) => [c.id, c]));
// 发牌的时刻、区和牌面都从烘焙场景里读，画面上的牌和模拟里的刺激不会对不上
const DEAL1 = M0.stims[0]; // 开场那一张
const DEAL3 = M0.stims.slice(1); // 俯视镜头里同时发的三张
const T_DEAL1 = DEAL1.t / RATE; // 2.4 s
const T_DEAL3 = DEAL3[0].t / RATE; // 8.8 s
const T_PAPER = 14.4, T_END = 26.2;
if (DURATION * RATE > M0.duration) throw new Error('片段比烘焙的模拟长，放电会提前停');

export interface Frame { tau: number; rate: number; cam: CamState; gain: number }

export function evaluate(T: number): Frame {
  const key = T < 6 ? mixKey(HERO, HERO2, T / 6) : mixKey(HERO2, TOP, easeInOut(ramp(T, 6, 8.3)));
  const gain = lerp(lerp(1, 0.3, smooth(ramp(T, T_PAPER - 0.3, T_PAPER + 0.5))), 0.05, smooth(ramp(T, T_END - 0.2, T_END + 0.6)));
  return { tau: T * RATE, rate: RATE, cam: toCam(key), gain };
}

type Project = (x: number, y: number, z: number) => Pt;
const sq = (project: Project, x: number, z: number, hw: number): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => project(x + sx * hw, 0, z + sz * hw));

export function drawUI(T: number, ui: UI, project: Project, src: ActivitySource, zoneMask: Uint8Array[], lang: Lang): void {
  const tau = T * RATE;
  ui.reset();
  const cue = (id: string) => fade(T, CUE[id].in, CUE[id].in + CUE_FADE_IN, CUE[id].out - CUE_FADE_OUT, CUE[id].out);
  const cap = (id: string, maxW?: number) => { const a = cue(id); if (a > 0) ui.caption(CAP[id].zh, CAP[id].en, a, lang, maxW); };
  const paperOn = smooth(ramp(T, T_PAPER - 0.2, T_PAPER + 0.3));

  // —— 常驻：模拟角标一直留到片尾；数据卡出现后改口说明“背景放电为示意模拟” ——
  ui.sim(1, T >= T_PAPER);
  ui.slow('×1/8', 1 - paperOn);

  const siteDraw = (k: number, zone: number, card: number, a: number, active: boolean) => {
    const [x, z] = sitePos(zone, card), d = CARD_DIR[card], zn = ZONES[zone];
    ui.site(k, sq(project, x, z, SITE_HALF),
      [project(zn.x + d[0] * ZONE_HALF, 0, zn.z + d[1] * ZONE_HALF), project(x - d[0] * SITE_HALF, 0, z - d[1] * SITE_HALF)], a, active);
  };

  // —— 镜 1：冷开场。同一时刻除字幕外最多两组标注 ——
  cap('s01');
  const aNote = fade(T, 0.7, 1.2, 2.2, 2.7);
  if (aNote > 0) {
    ui.note('tissue', 96, 92, aNote);
    const [ax, ay] = project(-1.7, 0.085, -0.3);
    ui.leader(3, 116, 232, ax, ay, 1, aNote);
  }
  const s1 = fade(T, 1.4, 1.6, 5.3, 5.8);
  if (s1 > 0) {
    const [sx, sz] = sitePos(DEAL1.zone, DEAL1.card);
    const pts = sq(project, sx, sz, SITE_HALF);
    const tx = pts[1][0] + 150, ty = pts[1][1] - 150;
    const u = easeOut(ramp(T, 1.4, 2.25));
    const cx = lerp(2040, tx, u), cy = lerp(ty - 40, ty, u);
    ui.card(0, { x: cx, y: cy, value: DEAL1.card, alpha: s1, scale: 1 });
    siteDraw(0, DEAL1.zone, DEAL1.card, smooth(ramp(T, 1.8, 2.2)) * s1, T >= T_DEAL1);
    ui.leader(0, cx - 50, cy + 70, pts[1][0], pts[1][1], smooth(ramp(T, 2.1, 2.38)), s1 * (T >= 2.1 ? 1 : 0));
  }
  const s1c = fade(T, 3.0, 3.3, 5.3, 5.8);
  if (s1c > 0) {
    const zi = DEAL1.zone, t0 = DEAL1.t + COUNT_DELAY_S; // 发牌后多久起计数（FACTS.countDelayS）
    const pts = sq(project, ZONES[zi].x, ZONES[zi].z, ZONE_HALF);
    ui.zone(zi, pts, s1c);
    const value = tau >= t0 ? src.count(zoneMask[zi], t0, tau) : 0;
    ui.count(pts[3][0], pts[3][1], value, 40, s1c);
  }

  // —— 镜头拉开时交代芯片是什么 ——
  const aChip = fade(T, 6.3, 6.8, 8.1, 8.5);
  if (aChip > 0) {
    ui.note('chip', 96, 92, aChip);
    const [ax, ay] = project(-SENSE_W / 2 + 0.1, 0, -SENSE_H / 2 + 0.08);
    ui.leader(3, 116, 168, ax, ay, 1, aChip * smooth(ramp(ay, 185, 240))); // 角点靠近标注时渐隐，不硬切
  }

  // —— 俯视发牌（镜 5 的静帧）——
  cap('s05');
  const sB = fade(T, 8.2, 8.7, CUE.s05.out - 0.45, CUE.s05.out + 0.05);
  if (sB > 0) {
    ui.chapter(0, sB);
    const deals: [number, number][] = DEAL3.map((d) => [d.zone, d.card]);
    for (let i = 0; i < 3; i++) ui.zone(i, sq(project, ZONES[i].x, ZONES[i].z, ZONE_HALF), sB);
    let k = 0;
    for (let zi = 0; zi < 3; zi++) for (const c of [4, 3, 2, 1]) siteDraw(k++, zi, c, sB, T >= T_DEAL3 && deals.some((d) => d[0] === zi && d[1] === c));
    deals.forEach(([zi, c], i) => {
      const [x, y] = project(...([sitePos(zi, c)[0], 0, sitePos(zi, c)[1]] as [number, number, number]));
      const [zx, zy] = project(ZONES[zi].x, 0, ZONES[zi].z);
      // 牌放在刺激位的外侧；外侧挨着邻区放不下时（如 C 的左位），改放在刺激位上方
      const crowded = (c === 3 && zi > 0) || (c === 2 && zi < 2);
      const d = crowded ? [0, -1] : CARD_DIR[c];
      const t0 = T_DEAL3 - 0.75 + i * 0.1;
      const u = easeOut(ramp(T, t0, t0 + 0.6));
      const tx = x + d[0] * 98, ty = y + d[1] * 118;
      ui.card(i, { x: lerp(zx, tx, u), y: lerp(zy, ty, u), value: c, alpha: sB * smooth(ramp(T, t0, t0 + 0.25)), scale: lerp(0.6, 0.94, u) });
    });
    // 只标注一次“刺激位”：指向 A 区下方那个没被用到的
    const [lx, ly] = project(...([sitePos(0, 1)[0], 0, sitePos(0, 1)[1]] as [number, number, number]));
    const aSite = sB * smooth(ramp(T, 8.5, 8.9));
    ui.note('site', lx - 250, ly + 6, aSite);
    ui.leader(4, lx - 138, ly + 22, lx - 32, ly, 1, aSite);
    ui.scale((0.5 / PITCH) * 8, sB);
  }

  // —— 论文数据卡（镜 10 的静帧）。字幕收窄，不和卡片交错 ——
  cap('s10', 880);
  ui.paperCard(fade(T, T_PAPER + 0.1, T_PAPER + 0.7, CUE.s10.out - CUE_FADE_OUT, CUE.s10.out));

  // —— 落版 ——
  ui.endCard(smooth(ramp(T, T_END + 0.1, T_END + 0.8)));
}
