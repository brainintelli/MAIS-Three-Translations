// 镜 3（成片质量）：三层、两个回路。
// 机位轻轻落到贴近芯片的低角度：组织浮在电极栅格上面一层，芯片前沿以下是空的，留给计算机。
// 机位停稳以后三层依次点名（组织、电极、计算机），然后两个回路一前一后画出来：
//   回路 1（组织 ⇄ 电极）：先画好“说”的箭头和字，电极上才亮起青色刺激，上方的细胞跟着放电（琥珀）；
//     刺激位上方每一次放电落一道短刻痕到正下方的电极上，停一下再淡掉，然后“听”的箭头和字才出来，给刚看到的东西起名。
//   回路 2（电极 ⇄ 计算机）：放电记录进计算机、过“规则”，刺激指令出来；指令的箭头一画完，第二次刺激就落下，回路合上。
// 颜色只让世界里的光去带：说是青色、听是琥珀；界面上的箭头、连线、文字一律冷白。
// 例外只有那些短的琥珀刻痕，每一道代表一次被读到的放电（和别处的放电刻痕是同一种东西）；
// 它们只出现在“说”“听”两支箭头之间、刺激位附近，所以三个语言版本画的是同一批，也碰不到任何标注。
import { lerp, ramp, smooth } from '../core/ease.ts';
import { FACTS } from '../data/paper.ts';
import { PITCH, SENSE_H, TISSUE } from '../sim/layout.ts';
import { LOOPS, LOOPS_RATE } from '../sim/scenarios.ts';
import { INK, type Pt, type Sketch } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { toCam, type CamKey } from './cams.ts';
import { slowLabel, stimDraws } from './final.ts';
import type { Shot } from './film-schedule.ts';
import { panel, tag } from './kit.ts';
import type { FinalShot } from './types.ts';

const K = STR.sk;
const RATE = LOOPS_RATE;
const [ST1, ST2] = LOOPS.stims;
const U1 = 2.2; // 第一次刺激落在镜头开始后这么久（影片秒）：三层的名字和“说”的字都先读完
const TAU0 = ST1.t - U1 * RATE;
const U2 = (ST2.t - TAU0) / RATE; // 第二次刺激
const STIM_HOLD = Number(FACTS.dealS.value) / RATE; // 青色核心亮多久：和全片别处的刺激一个画法
/** 声音要对上的画面时刻（镜头内的秒数）：两次刺激 */
export const LOOPS_CUES = { U1, U2, STIM_HOLD };

// “听”的刻痕：从胞体落到正下方的电极用 FALL 秒，立在电极上停 REST 秒，再用 FADE 秒淡掉（都是影片秒）
const FALL = 0.2, REST = 0.3, FADE = 0.2;
const TICK = 16; // 刻痕的长度（像素）
const NEAR0 = 0.2, NEAR1 = 0.4; // 离刺激位这么远（毫米）以内照常画，到 NEAR1 淡到没有：目光留在中间，画面两头是安静的

const SETTLE = 1.0; // 机位落定用多久；三层的名字等它停稳了才出
const TOP_Y = 0.15; // 胞体最高到芯片上方这么多毫米（见 layout.ts 里胞体的高度）：组织带的上沿
/** 机位：从正前方看过去（az 只能是 0，见 cams.ts 的 up 方向），k01 从 0 到 1 是从稍高处落到低角度、同时推近一点。
 *  刺激位始终在画面中线上、中心上方 up 像素处，且正好在焦平面上 */
function aim(k01: number): CamKey {
  const el = lerp(22, 15, k01), viewH = Math.exp(lerp(Math.log(1.7), Math.log(1.3), k01));
  const up = lerp(160, 190, k01), k = (up / 1080) * viewH, e = (el * Math.PI) / 180;
  return { tgt: [ST1.x, -k * Math.cos(e), ST1.z + k * Math.sin(e)], az: 0, el, fov: 20, viewH, aperture: 0.018 };
}

const LINE = { stroke: INK.white, lw: 2 };
/** 一条折线按比例画出来，笔尖一直带着箭头（起笔的头几像素里长出来，不在画完的那一帧才冒出来） */
function route(sk: Sketch, pts: Pt[], prog: number, head = 12): void {
  if (prog <= 0) return;
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  /** 沿折线走出 d 像素的那一点 */
  const at = (d: number): Pt => {
    for (let i = 0; i < seg.length; i++) {
      if (d <= seg[i] || i === seg.length - 1) { const k = Math.min(1, d / seg[i]); return [lerp(pts[i][0], pts[i + 1][0], k), lerp(pts[i][1], pts[i + 1][1], k)]; }
      d -= seg[i];
    }
    return pts[0];
  };
  const drawn = seg.reduce((a, b) => a + b, 0) * Math.min(1, prog), out: Pt[] = [pts[0]];
  for (let i = 0, d = drawn; i < seg.length && d > 0; d -= seg[i], i++) out.push(d >= seg[i] ? pts[i + 1] : at(drawn));
  sk.poly(out, LINE, false);
  const h = head * smooth(ramp(drawn, 0, 2 * head)), [ex, ey] = at(drawn), [bx, by] = at(Math.max(0, drawn - h));
  const ang = Math.atan2(ey - by, ex - bx); // 箭头朝着笔尖刚走过的方向，拐弯时跟着转过去
  sk.poly([[ex, ey], [ex - h * Math.cos(ang - 0.42), ey - h * Math.sin(ang - 0.42)], [ex - h * Math.cos(ang + 0.42), ey - h * Math.sin(ang + 0.42)]], { fill: INK.white });
}

export function shot3(shot: (key: string) => Shot): Record<string, FinalShot> {
  const sh0 = shot('loops'), len = sh0.t1 - sh0.t0;
  if (TAU0 < 0 || TAU0 + len * RATE > LOOPS.duration) throw new Error('loops scenario is shorter than shot 3');
  if (U2 + 1.5 > len) throw new Error('shot 3 is too short for its second stimulation');
  return {
    loops: {
      world(u, _sh, _T, e, A) {
        const tau = TAU0 + u * RATE;
        const cam = toCam(aim(smooth(ramp(u, 0, SETTLE))));
        return { passes: [{ cam, layers: [{ key: 'loops', tau, rate: RATE }], stims: stimDraws(e, 'loops', tau, RATE), stimHold: STIM_HOLD }], gain: 1, fade: A };
      },
      ui(u, _sh, _T, e, A) {
        const { sk, ui } = e;
        ui.sim(A); ui.slow(slowLabel(RATE), A);
        const tau = TAU0 + u * RATE;
        const two = (mid: number) => mid + (sk.dual ? -5 : 9); // 两行（单语版一行）标注居中在 mid 时，第一行的基线
        // 两条竖直的通路：左边向上（指令、说），右边向下（听、记录），各离刺激位 9 个电极
        const DX = 9 * PITCH, H = 0.11;
        const pL0 = e.project(ST1.x - DX, 0, ST1.z), pL1 = e.project(ST1.x - DX, H, ST1.z);
        const pR0 = e.project(ST1.x + DX, 0, ST1.z), pR1 = e.project(ST1.x + DX, H, ST1.z);
        const XL = pL0[0], XR = pR0[0];
        const yEdge = e.project(0, 0, SENSE_H / 2 + 2 * PITCH)[1] + 8; // 芯片前沿那条线下面一点
        const s1 = ramp(u, U1 - 0.6, U1 - 0.25), l1 = ramp(u, U1 + 0.4, U1 + 0.75); // 说：刺激落下之前画完，字先亮一会儿；听：第一批刻痕落到电极上以后才画
        const r2 = ramp(u, U2 - 1.8, U2 - 1.1), c2 = ramp(u, U2 - 0.8, U2 - 0.1); // 放电记录、刺激指令

        // 听：第一次刺激以后，刺激位附近每一次放电落一道短刻痕到正下方的电极上。画在最底下。
        // 只画两支箭头之间的：离箭头和两侧的标注都有一段距离，各语言版本画的是同一批
        const { st, sn } = e.raw.loops, pos = e.L.pos;
        for (let i = 0; i < st.length; i++) {
          const age = (tau - st[i]) / RATE;
          if (st[i] < ST1.t || age < 0 || age > FALL + REST + FADE) continue;
          const n = sn[i], x = pos[3 * n], z = pos[3 * n + 2];
          const near = 1 - smooth(ramp(Math.hypot(x - ST1.x, z - ST1.z), NEAR0, NEAR1));
          if (near <= 0) continue;
          const top = e.project(x, pos[3 * n + 1], z), foot = e.project(x, 0, z);
          if (Math.min(top[0], foot[0]) < XL + 14 || Math.max(top[0], foot[0]) > XR - 14) continue;
          const drop = Math.hypot(foot[0] - top[0], foot[1] - top[1]), d1 = drop * ramp(age, 0, FALL), d0 = Math.max(0, d1 - TICK);
          const p = (d: number): Pt => [lerp(top[0], foot[0], d / drop), lerp(top[1], foot[1], d / drop)];
          const [ax, ay] = p(d0), [bx, by] = p(d1);
          sk.line(ax, ay, bx, by, { stroke: INK.amber, lw: 2, a: 0.95 * near * (1 - smooth(ramp(age, FALL + REST, FALL + REST + FADE))) });
        }

        // 三层的名字：机位停稳以后才出。组织、电极压在世界上，计算机是芯片前沿下面的一块面板，里面是“规则”。
        // “组织”写在组织带左上角的上方（和镜 1 那条组织说明同一个角）：压在黑底上，身后没有细胞，标注不会被放电染成琥珀色
        tag(sk, K.tissue, 96, two(e.project(0, TOP_Y, -TISSUE.rz)[1] - 8), smooth(ramp(u, SETTLE, SETTLE + 0.3)));
        tag(sk, K.electrodeRow, 96, e.project(-1.5, 0, 0.84)[1], smooth(ramp(u, SETTLE + 0.12, SETTLE + 0.42)));
        const PX = 650, PY = 596, PW = 620, PH = 132, aP = smooth(ramp(u, SETTLE + 0.24, SETTLE + 0.56));
        const BW = 124, BH = 76, BX = 960 - BW / 2, yMid = PY + PH / 2;
        panel(sk, PX, PY, PW, PH, aP, K.computer);
        sk.rect(BX, yMid - BH / 2, BW, BH, { stroke: 'rgba(132,147,166,0.6)', lw: 1, r: 4, a: aP });
        sk.label(K.rules, 960, two(yMid), { size: 24, align: 'center', a: aP });

        // 回路 1：说（电极 → 组织）、听（组织 → 电极）
        route(sk, [pL0, pL1], s1);
        route(sk, [pR1, pR0], l1);
        tag(sk, K.speak, XL - 22, two((pL0[1] + pL1[1]) / 2), smooth(s1), 24, 'right');
        tag(sk, K.listen, XR + 22, two((pR0[1] + pR1[1]) / 2), smooth(l1), 24, 'left');

        // 回路 2：放电记录进计算机、到“规则”；刺激指令从“规则”出来、回到电极
        route(sk, [[XR, yEdge], [XR, yMid], [BX + BW + 2, yMid]], r2);
        sk.label(K.records, XR + 22, two((yEdge + PY) / 2), { size: 24, a: smooth(ramp(r2, 0, 0.6)) });
        route(sk, [[BX - 2, yMid], [XL, yMid], [XL, yEdge]], c2);
        sk.label(K.commands, XL - 22, two((yEdge + PY) / 2), { size: 24, align: 'right', a: smooth(ramp(c2, 0.4, 1)) });
      },
    },
  };
}
