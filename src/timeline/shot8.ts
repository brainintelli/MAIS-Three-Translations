// 镜 8（成片质量）：两种刺激。机位不动，前半“奖励”，后半“惩罚”。
//
// 画面分三栏，从左到右越来越抽象：
//   左：整片芯片的正俯视，按真实速度放。“奖励”时 12 个刺激位稳定亮着（50 Hz 不逐脉冲闪）；
//       “惩罚”时各刺激位各按各的随机时刻亮起，强弱不一。
//   中：“慢放 ×1/20”小窗，看相邻的两个刺激位，这里才看得见一个一个的脉冲：“奖励”时两处同时打，“惩罚”时各打各的。
//       小窗放的是同一段示意数据里的一小会儿，不另算一份。两段各一个，共用同一个位置。
//   右：两栏仪器记录，各 1 秒，和左边的画面同步写出（左边亮一下，这里落一笔）。上一行是刺激（青色，高度 = 强度，两栏同一把尺），下一行是放电栅格（琥珀色，示意）。
//       “奖励”栏先画，后半压暗留在原处，和“惩罚”栏上下对照。
//
// 放电是示意：两段里每个细胞每一整秒的放电次数完全相同，只有排列不同（见 src/sim/rhythm.ts）。
// 所以左边两段的亮度一样多，右边两幅栅格图逐行条数相同。这一镜不出现任何结果，也没有任何量随“奖励”“惩罚”改变。
// 自发放电从头到尾都在（另一份只有自发放电的记录，两段接着放）：刺激开始之前、两段之间，组织也在自己放电。
import { fade, lerp, ramp, smooth } from '../core/ease.ts';
import { PITCH, SITE_HALF } from '../sim/layout.ts';
import { MV_MAX, PUNISH_TRAINS, REST, REWARD_HZ, REWARD_MV, RHYTHM_DURATION, SITES, ZOOM_FIELD, ZOOM_PUNISH_T0, ZOOM_RATE, ZOOM_REWARD_T0, ZOOM_SITES, ZOOM_SPAN, brightness, responsive, rewardPulse } from '../sim/rhythm.ts';
import { SOFT } from '../sim/source.ts';
import { INK } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import type { StimDraw } from '../world/world.ts';
import { toCam, type CamKey } from './cams.ts';
import { slowLabel, square } from './final.ts';
import type { Shot } from './film-schedule.ts';
import type { FilmEnv, FinalShot, Layer, SoundCue } from './types.ts';

const K = STR.sk;
// —— 左：主画面。一个电极间距 = 4 个参考像素，整片芯片 880 × 480 ——
const PX = 4, MM = PX / PITCH;
const CX = 536, CY = 520; // 芯片中心落在画面上的位置
const MAIN: CamKey = { tgt: [(960 - CX) / MM, 0, (540 - CY) / MM], az: 0, el: 90, fov: 14, viewH: (1080 / PX) * PITCH, aperture: 0 };
// —— 中：慢放小窗。比主画面大（一个电极间距 = 7 个参考像素，主画面是 4），对着相邻的两个刺激位（B 区右侧、C 区左侧）——
const ZP = 7, LW = ZOOM_FIELD[0] * ZP, LH = ZOOM_FIELD[1] * ZP, LX = 1012, LY = CY - LH / 2; // 小窗：每个电极 7 像素，36 × 26 个电极 = 252 × 182 像素
const ZS = ZOOM_SITES.map((i) => SITES[i]), ZMID = { x: (ZS[0].x + ZS[1].x) / 2, z: (ZS[0].z + ZS[1].z) / 2 };
const LOUPE: CamKey = { tgt: [ZMID.x, 0, ZMID.z], az: 0, el: 90, fov: 14, viewH: (LH / ZP) * PITCH, aperture: 0 };
// —— 右：两栏记录 ——
const TX = 1290, TW = 534, Y_R = 96, Y_P = 452;
const HS = 72; // 刺激条满格的高度（= 最强的刺激）
const N_ROWS = 12, ROW_H = 7; // 栅格图：12 个细胞，一行一个
const LEAD = 1; // 两段示意数据都从第 1 秒放起（随机刺激开头那一秒各处还没错开，跳过）
const W0 = LEAD; // 两栏记录的都是刺激开始后的头一整秒，和左边同步写出

// —— 时间（镜头内的秒数）——
const U_ON = 0.8; // 前半：刺激打开的时刻
const OFF = 0.45; // 前半结束前这么久关掉
const U_P = 0.6; // 后半：随机刺激在后半开始后这么久起
const LABEL = 'rgba(230,237,245,0.8)'; // 行标：比钢灰亮一档，20 像素的字才读得清
const GLOW = 0.14; // 主画面放电余辉的整体倍率（两段相同）
const REST_GLOW = 0.6; // 自发放电一下一下的亮度（全程相同）
const ZOOM_GLOW = 0.4; // 小窗里放电余辉的倍率（两段相同）：压一点，泛光不溢出小窗太多
// 声音：主画面按原速放，每个刺激脉冲一声极短的音。前半 12 个刺激位同一时刻打，合成一声；后半各打各的，一个位置一声、强的响一些。
// 两个数是调出来的：让前后两半“刺激”这一层合起来一样响（见 npm run audio 打出的各镜响度），不让哪一种听起来更重
const PULSE_SYNC = 0.06, PULSE_ONE = 0.063;

/** “惩罚”时一个刺激位此刻有多亮：取最近几个脉冲里最亮的一个，升得快、落得慢，不逐帧闪 */
function punishLevel(i: number, tp: number): number {
  let v = 0;
  for (const p of PUNISH_TRAINS[i]) {
    if (p.t < LEAD) continue; // 画面从第 LEAD 秒放起；之前的脉冲右栏不画，这里也不让它的余辉带进来。
    // （这一秒里有两个刺激位的头一个脉冲只差 1 毫秒，是随机取出来的巧合，照原样留着：再挑一段就成了手工摆布“随机”）
    const dt = tp - p.t;
    if (dt < 0) break;
    if (dt < 1.6) v = Math.max(v, brightness(p.mv) * Math.min(1, dt / 0.04) * Math.exp(-Math.max(0, dt - 0.1) / 0.22));
  }
  return v;
}

// 右栏画的东西只取决于烘焙数据，算一次留着
/** “奖励”：等间隔的梳齿；“惩罚”：这一秒里 12 个刺激位各自的随机脉冲。t 是 0–1，h 是占满格的比例 */
const COMB = Array.from({ length: REWARD_HZ }, (_, i) => ({ t: i / REWARD_HZ, h: REWARD_MV / MV_MAX }));
const SCATTER = PUNISH_TRAINS.flatMap((tr) => tr.filter((p) => p.t >= W0 && p.t < W0 + 1).map((p) => ({ t: p.t - W0, h: p.mv / MV_MAX })));
const rasterMemo: Record<string, number[][]> = {};
/** 栅格图的 12 行：从有示意放电的细胞里等距抽 12 个，取它们在这一秒里的放电时刻（两栏是同一批细胞） */
function raster(e: FilmEnv, key: 'reward' | 'punish'): number[][] {
  if (rasterMemo[key]) return rasterMemo[key];
  const R = responsive(e.L), units = Array.from({ length: N_ROWS }, (_, i) => R[Math.floor(((i + 0.5) * R.length) / N_ROWS)]);
  const { st, sn } = e.raw[key], out: number[][] = units.map(() => []);
  for (let i = 0; i < st.length && st[i] < W0 + 1; i++) {
    const r = st[i] >= W0 ? units.indexOf(sn[i]) : -1;
    if (r >= 0) out[r].push(st[i] - W0);
  }
  return (rasterMemo[key] = out);
}

/** 镜 8 有多长由它的两条字幕决定。这里一次算清每样东西还剩多少余量（影片秒；负数 = 不够放）。
 *  影片一建好就查、npm run check 也查，不等导出到那一帧才报错。余量最小的是慢放小窗：字幕多一个词就可能不够 */
export function rhythmRoom(sh: Shot): { what: string; room: number }[] {
  const len = sh.t1 - sh.t0, p2 = sh.parts[1] - sh.t0, off = p2 - OFF;
  return [
    { what: 'reward record', room: RHYTHM_DURATION - (off + 0.6 - U_ON + LEAD) },
    { what: 'punish record', room: RHYTHM_DURATION - (len - p2 - U_P + LEAD) },
    { what: 'rest record', room: REST.duration - len },
    { what: 'slow-motion window, first half', room: ZOOM_SPAN / ZOOM_RATE - (off + 0.3 - U_ON) },
    { what: 'slow-motion window, second half', room: ZOOM_SPAN / ZOOM_RATE - (len - p2 - U_P) },
  ];
}

export const rhythm: FinalShot = {
  world(u, sh, _T, e, A) {
    const p2 = sh.parts[1] - sh.t0, u2 = u - p2, off = p2 - OFF; // 各段数据够不够放这么长，影片建好时已经查过（rhythmRoom）
    // 刺激位：前半一起稳定亮着，后半各亮各的
    const on = fade(u, U_ON, U_ON + 0.3, off, off + 0.3);
    const stims: StimDraw[] = [];
    SITES.forEach((s, i) => {
      const amp = u2 < U_P ? on : punishLevel(i, u2 - U_P + LEAD) * smooth(ramp(u2, U_P, U_P + 0.25));
      if (amp > 1 / 64) stims.push({ x: s.x, z: s.z, age: -1, amp });
    });
    // 放电：按真实速度放，用平缓的余辉，密集的放电叠成稳定的亮度；神经突上的传递太快，这里不画
    // 自发放电垫底，全程都在，一下一下看得见；两段示意放电随各自的刺激淡入淡出
    const layers: Layer[] = [{ key: 'rest', tau: u, rate: 1, k: REST_GLOW, pulses: false }];
    const kR = GLOW * smooth(ramp(u, U_ON, U_ON + 0.4)) * (1 - smooth(ramp(u, off, off + 0.6)));
    if (kR > 0) layers.push({ key: 'reward', tau: u - U_ON + LEAD, rate: 1, shape: SOFT, k: kR, pulses: false });
    if (u2 >= U_P) layers.push({ key: 'punish', tau: u2 - U_P + LEAD, rate: 1, shape: SOFT, k: GLOW * smooth(ramp(u2, U_P, U_P + 0.4)), pulses: false });
    // 小窗：把同一段示意数据里的一小会儿放大、慢放 ×1/20，这里每个脉冲都看得见。前半结束时内容淡出，换成后半的
    const first = u < off + 0.3, kZ = first ? 1 - smooth(ramp(u, off, off + 0.3)) : 1;
    const local = (first ? u - U_ON : u2 - U_P) * ZOOM_RATE, t0 = first ? ZOOM_REWARD_T0 : ZOOM_PUNISH_T0, tau = t0 + local;
    if (local > ZOOM_SPAN + 1e-9) throw new Error('zoom window is shorter than its half of shot 8');
    const zs: StimDraw[] = [];
    for (const i of ZOOM_SITES) {
      const pulses = first ? Array.from({ length: 8 }, (_, j) => rewardPulse(Math.floor(tau * REWARD_HZ) - j)) : PUNISH_TRAINS[i];
      for (const p of pulses) {
        const age = (tau - p.t) / ZOOM_RATE;
        if (p.t >= t0 && age >= 0 && age < 2.2) zs.push({ x: SITES[i].x, z: SITES[i].z, age, amp: brightness(p.mv) * kZ });
      }
    }
    return {
      passes: [
        { cam: toCam(MAIN), layers, stims, stimHold: 0 }, // 主画面的刺激位都是“稳定亮着”的画法（age = -1），用不到核心保持时间
        { cam: toCam(LOUPE), layers: [{ key: 'rest', tau: 5 + u * ZOOM_RATE, rate: ZOOM_RATE, k: ZOOM_GLOW, pulses: false }, { key: first ? 'reward' : 'punish', tau, rate: ZOOM_RATE, k: kZ * ZOOM_GLOW * smooth(first ? ramp(u, U_ON - 0.1, U_ON + 0.3) : ramp(u2, U_P - 0.1, U_P + 0.3)) }], stims: zs, stimHold: 0.1, ringMax: 5, silent: true, rect: [LX, LY, LW, LH] }, // stimHold 0.1 影片秒 = 慢放前的 5 毫秒：青色核心亮这么久，看得见又不和下一个脉冲（20 毫秒后）粘在一起,
      ],
      gain: 1, fade: A, vignette: 0.1,
    };
  },

  // 主画面里刺激位是“稳定亮着”的画法，画面上看不出一个一个脉冲；声音照同一份脉冲时刻表给（慢放小窗不另外出声）
  sound(sh) {
    const len = sh.t1 - sh.t0, p2 = sh.parts[1] - sh.t0, off = p2 - OFF, out: SoundCue[] = [];
    for (let k = Math.ceil(LEAD * REWARD_HZ); ; k++) {
      const u = rewardPulse(k).t - LEAD + U_ON;
      if (u > off + 0.3) break;
      const a = fade(u, U_ON, U_ON + 0.3, off, off + 0.3);
      if (a > 1 / 64) out.push({ t: sh.t0 + u, kind: 'blip', amp: PULSE_SYNC * a });
    }
    SITES.forEach((s, i) => {
      for (const p of PUNISH_TRAINS[i]) {
        const u2 = p.t - LEAD + U_P;
        if (p.t < LEAD || p2 + u2 >= len) continue;
        out.push({ t: sh.t0 + p2 + u2, kind: 'blip', amp: PULSE_ONE * brightness(p.mv) * smooth(ramp(u2, U_P, U_P + 0.25)), at: [s.x, s.z] });
      }
    });
    return out;
  },

  ui(u, sh, _T, e, A) {
    const { sk, ui } = e, p2 = sh.parts[1] - sh.t0, u2 = u - p2, second = u2 >= 0;
    ui.chapter(2, A); ui.sim(A);
    // 小注：“奖励”“惩罚”只是论文起的名字。整镜都在
    sk.label([STR.namingZh, STR.namingEn], 96, 202, { size: 22, a: 0.92 * smooth(ramp(u, 0.3, 0.8)) });

    // —— 左：12 个刺激位的细框（不发光；亮不亮由芯片自己的青色说）——
    for (const s of SITES) sk.poly(square(e, s.x, s.z, SITE_HALF), { stroke: INK.gray, lw: 1.25, a: 0.8 });

    // —— 中：小窗的框、它放大的是哪一块、倍率 ——
    const [zx, zy] = e.project(ZMID.x, 0, ZMID.z), bw = (LW / ZP) * PX, bh = (LH / ZP) * PX;
    sk.rect(zx - bw / 2, zy - bh / 2, bw, bh, { stroke: INK.white, lw: 1, a: 0.7 });
    // 小窗和它在芯片上框住的那一块：同样的白框，两条很淡的引线连着靠右的两个角
    for (const k of [-1, 1]) sk.line(zx + bw / 2, zy + (k * bh) / 2, LX, CY + (k * LH) / 2, { stroke: INK.white, lw: 1, a: 0.28 });
    for (const z of ZS) { const h = (SITE_HALF / PITCH) * ZP, cx = LX + LW / 2 + ((z.x - ZMID.x) / PITCH) * ZP; sk.rect(cx - h, CY - h, 2 * h, 2 * h, { stroke: INK.gray, lw: 1.25, a: 0.8 }); }
    sk.rect(LX - 0.5, LY - 0.5, LW + 1, LH + 1, { stroke: INK.white, lw: 1, a: 0.7 });
    sk.text(sk.join(STR.slow, ' '), LX, LY + LH + 32, { size: 20 });
    sk.text(slowLabel(ZOOM_RATE), LX + LW, LY + LH + 32, { size: 22, mono: true, weight: 500, align: 'right' });

    // —— 右：一栏 = 名称 + 刺激条 + 放电栅格。prog 是“写出来”的进度 ——
    // a = 数据的透明度；aL = 名称和行标的透明度（“奖励”栏在后半只把数据压暗一点，字不压，上下两栏才对照得了）
    const block = (y0: number, key: 'reward' | 'punish', a: number, aL: number, prog: number): void => {
      const reward = key === 'reward', xMax = TX + TW * prog;
      // 单语版名称只有一行，往下靠到它的数据上
      sk.label(reward ? [STR.rewardZh, STR.rewardEn] : [STR.punishZh, STR.punishEn], TX, y0 + (sk.dual ? 24 : 52), { size: 24, a: aL });
      // 刺激条：一根竖线 = 一个脉冲，高度 = 强度。两栏同一把尺：上面那条细线是最强的刺激有多高
      sk.text(sk.join(K.stimRow), TX, y0 + 88, { size: 20, fill: LABEL, a: aL });
      const yS = y0 + 102 + HS;
      sk.line(TX, yS - HS, TX + TW, yS - HS, { stroke: INK.dim, lw: 1, dash: [2, 6], a });
      sk.line(TX, yS, TX + TW, yS, { stroke: INK.dim, lw: 1.5, a });
      for (const p of reward ? COMB : SCATTER) {
        const x = TX + p.t * TW;
        if (x < xMax) sk.rect(x - 1, yS - Math.max(2, HS * p.h), 2, Math.max(2, HS * p.h), { fill: INK.cyan, a }); // 写到了才画：刺激开始之前（prog = 0）一根都没有
      }
      // 放电栅格（示意）：一行一个细胞，一根短线 = 一次放电。两栏逐行条数相同，只有排列不同
      sk.text(sk.join(K.fireRow), TX, yS + 36, { size: 20, fill: LABEL, a: aL });
      const yR = yS + 48, yB = yR + N_ROWS * ROW_H + 3;
      raster(e, key).forEach((row, r) => {
        for (const t of row) { const x = TX + t * TW; if (x < xMax) sk.rect(x - 1, yR + r * ROW_H, 2, ROW_H - 2, { fill: INK.amber, a }); }
      });
      sk.line(TX, yB, TX + TW, yB, { stroke: INK.dim, lw: 1.5, a });
      // 时间跨度：整条正好 1 秒，所以 50 根齿就是 50 Hz。和左边的画面同步写出
      for (const x of [TX, TX + TW]) sk.line(x, yB, x, yB + 7, { stroke: INK.dim, lw: 1.5, a });
      sk.text(sk.join(K.oneSec), TX + TW / 2, yB + 24, { size: 20, fill: LABEL, align: 'center', a: aL });
      // 正在写的位置：一根细线
      if (prog > 0 && prog < 1) sk.line(xMax, yS - HS, xMax, yB, { stroke: INK.white, lw: 1, a: a * 0.6 });
    };
    const aIn = smooth(ramp(u, 0.4, 0.8));
    block(Y_R, 'reward', second ? lerp(1, 0.7, smooth(ramp(u2, 0, 0.5))) : aIn, second ? lerp(1, 0.85, smooth(ramp(u2, 0, 0.5))) : aIn, ramp(u - U_ON, 0, 1));
    if (second) block(Y_P, 'punish', smooth(ramp(u2, 0.2, 0.6)), smooth(ramp(u2, 0.2, 0.6)), ramp(u2 - U_P, 0, 1));
  },
};
