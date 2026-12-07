// 镜 9（成片质量）：同样的流程，重复 240 轮。机制（镜 3–8）和论文报告的结果（镜 10–11）之间的一口气，只说一件事：重复。
//
// 画面：
//   背景：和镜 10–11 同一种压暗的正俯视世界（只有自发放电，没有刺激），从头到尾一个样。
//         角标和镜 10–11 一样写“背景放电为示意模拟”，不带“慢放”标：盘上数的是论文流程里的 240 轮，
//         旁边再标一个“慢放 ×1/8”，等于在同一帧里摆两把互相打架的时间尺（审查意见；先例见 final.ts 的 p90、shot11.ts）。
//   右侧：一块圆形的计数盘（界面层，冷的、等距的、量化的）。计算机每记一轮，盘上多一道铂灰细环。
//         盘的大小从第一帧起就定了：一开始只有盘和它的外沿，盘面是空的；环从外沿往里“填”，盘本身不变大。
//         正在记的那一道是一条冷白细线，只在数得慢的时候清楚；数快了它就淡掉，剩下环的前沿自己往里走。
//         数到头时盘上只剩一圈一圈一样的环，一直排到圆心。
//   右上角：读出 001 → 240（和镜 2 的 26,400 同一个位置、同一种字）。
//   左上角：一轮是什么（发牌、计数、刺激）。只这一行：再多，五秒里读不完，就没人看数数了。
//
// 三条线怎么守：
//   1. 年轮容易被看成“长大”。所以：
//      · 环不画在组织上、也不围着组织或芯片；它在一块不透明的仪表盘上，盘的外沿一开始就在；
//      · 环从外往里填（年轮是从里往外长的），填的是一块定了大小的盘，没有任何东西变大；
//      · 背后的放电是一段只有自发放电的记录（没有任何刺激），按固定倍率往下放：第 1 轮和第 240 轮时它在统计上是同一回事，
//        画面里没有任何属于组织的东西随轮次改变。
//   2. 同心圆容易被看成靶子、往里收的亮圈容易被看成“越打越准”（前两镜刚讲过“算对 / 算错”）。所以：
//      · 空盘上不预先画任何同心的刻度，圆心没有点；
//      · 冷白的那一道不粗、不全亮，数到一半以后就淡掉，离圆心还远的时候已经没有了：没有任何亮的东西收到圆心上；
//      · 每 MARK 道一道略亮的环只是帮着数的刻度，最里面的一小块不加（那里只剩均匀的细纹，不留靶心）。
//   3. 240 轮在 3 秒多里数完，不能一轮闪一下。这里没有任何逐轮的闪光：加速只靠数字和环的前沿表现，
//      环一道一道画上去就不再动；前沿只往里走（越走越快），不闪。
import { ramp, smooth } from '../core/ease.ts';
import { PALETTE } from '../core/color.ts';
import { FACTS } from '../data/paper.ts';
import { REST } from '../sim/rhythm.ts';
import { COLD_RATE } from '../sim/scenarios.ts';
import { INK } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { TOP, toCam } from './cams.ts';
import { HAIR } from './kit.ts';
import type { Shot } from './film-schedule.ts';
import type { FinalShot } from './types.ts';

const K = STR.sk;
const TOTAL = Number(FACTS.rounds.value); // 240：只从出处表读
const DIGITS = FACTS.rounds.value.length; // 读出补零到这么多位（001 → 240），数字跳动时宽度不变

// —— 时间（秒）。数数和定格从镜头的结尾往前排：镜头要是加长，多出来的时间都落在开数之前，留给读字幕 ——
const COUNT = 3.2;  // 从 001 数到头用这么久
const HOLD = 1.4;   // 数到头以后停这么久（含镜头的淡出）
const GO_MIN = 0.5; // 最早什么时候开数（镜头内的秒数）：淡入完、读出看清了再动

// —— 背景：压暗的正俯视世界。和镜 10 的背景同一个倍率、同一个亮度；用另一段只有自发放电的记录，不和镜 10–11 重复 ——
const GAIN = 0.3;
const TAU0 = 6; // 从这段记录的第几秒放起

// —— 计数盘 ——
const CX = 1360, CY = 430;
const PITCH = 4 / 3; // 一道环占的半径（像素）。240 道环在 1080p 里比一个像素宽不了多少：
//                      所以每道环画成正好一个 PITCH 宽的带子、单双数一深一浅（相邻两道才分得开，也不起摩尔纹），
//                      每 MARK 道一道略亮的（缩小了看，盘上仍然是一道一道的环，不是一块灰）
const MARK = 10, MARK_END = 210; // 最里面那一小块（MARK_END 以后）不加亮：圆心周围只留均匀的细纹
const A_ODD = 0.22, A_EVEN = 0.04, A_MARK = 0.42; // 环的浓淡。整块盘的平均亮度压在数据卡底板附近：盘是注解，不该比旁边的组织还亮
const R_OUT = TOTAL * PITCH; // 第 1 道环的外沿；最后一道环正好收在圆心（中心不留孔、不留亮点，免得像靶心或瞳孔）
const R_PLATE = R_OUT + 14;
const PLATE = 'rgba(11,16,23,0.94)';
// 正在记的那一道（冷白细线）：数得慢时在；数到 FRONT_FADE[0] 轮起淡出，到 FRONT_FADE[1] 轮（离圆心还有五十多像素）就没有了
const A_FRONT = 0.62, FRONT_FADE: [number, number] = [100, 200];
// 盘外沿一圈羽化的暗边：盘边上正好有细胞放电时，琥珀色的光不贴着盘沿亮起来
const HALO = 24, HALO_STEPS = 12;

export function shot9(shot: (key: string) => Shot): Record<string, FinalShot> {
  const sh9 = shot('rounds'), len = sh9.t1 - sh9.t0;
  const uGo = len - HOLD - COUNT; // 现在的时间表下是 0.5
  if (TAU0 + len * COLD_RATE > REST.duration) throw new Error('rest scenario is shorter than shot 9');
  if (uGo < GO_MIN - 1e-6) throw new Error('shot 9 is too short to count the rounds');

  /** 镜头内 u 秒时数到第几轮：三次方加速，先一轮一轮看得清，再越来越快 */
  const roundAt = (u: number): number => {
    const k = ramp(u, uGo, uGo + COUNT);
    return Math.min(TOTAL, Math.max(1, Math.round(1 + (TOTAL - 1) * k * k * k)));
  };

  return {
    rounds: {
      world: (u, _sh, _T, _e, A) => ({
        passes: [{ cam: toCam(TOP), layers: [{ key: 'rest', tau: TAU0 + u * COLD_RATE, rate: COLD_RATE, pulses: false }], stims: [], stimHold: 0 }],
        gain: GAIN, fade: A,
      }),

      ui(u, _sh, _T, e, A) {
        const { sk, ui } = e, n = roundAt(u);
        ui.sim(A, true); // “背景放电为示意模拟”，和镜 10–11 同一个角标；不带“慢放”标（见文件头）
        ui.readout(String(n).padStart(DIGITS, '0'), K.roundUnit[0], K.roundUnit[1], A, true);

        // —— 一轮是什么。左上角，垫一块深色底（和镜 11 的名词解释同一种写法）——
        const note = K.eachRound;
        const w = sk.dual ? Math.max(sk.width(note[0], { size: 24, weight: 500 }), sk.width(note[1], { size: 20 })) : sk.width(sk.one(note), { size: 24, weight: 500 });
        const a0 = smooth(ramp(u, 0.1, 0.5));
        sk.rect(72, 56, w + 48, sk.dual ? 102 : 76, { fill: 'rgba(5,7,11,0.78)', a: a0 });
        sk.label(note, 96, 100, { size: 24, a: a0 });

        // —— 计数盘：盘和外沿先在，盘面是空的；环从外沿往里一道一道填 ——
        // 盘外一圈羽化的暗边（界面层，跟着镜头淡入淡出）
        for (let i = 0; i < HALO_STEPS; i++) {
          const d = HALO / HALO_STEPS, f = 1 - (i + 0.5) / HALO_STEPS;
          sk.circle(CX, CY, R_PLATE + (i + 0.5) * d, { stroke: PALETTE.void, lw: d, a: 0.85 * f * f });
        }
        // 先垫一块不透明的底：镜头淡入淡出时盘也完全挡住组织，环在任何一帧都不叠在组织上。
        // 这是成片镜头里唯一一处不乘镜头淡入淡出（sk.ga）的笔画。它靠的是：世界淡到头正好是 PALETTE.void 这个颜色
        // （post.ts：uVoid 取的就是 PALETTE.void，c = mix(uVoid, c, uFade)，颗粒也乘 uFade），所以淡到头时这块底和四周分不出来；
        // 这里直接用同一个常量，颜色不会各改各的。要是以后改了后期淡出的做法（淡到别的颜色，或淡到头还留暗角、颗粒），这一笔要跟着改
        const keep = sk.ga;
        sk.ga = 1; sk.circle(CX, CY, R_PLATE, { fill: PALETTE.void }); sk.ga = keep;
        sk.circle(CX, CY, R_PLATE, { fill: PLATE, stroke: HAIR, lw: 1 });
        const laid = n < TOTAL ? n - 1 : TOTAL; // 已经记完的轮数：正在记的那一轮还不算，数到头就全算
        for (let k = 1; k <= laid; k++) {
          const mark = k % MARK === 0 && k <= MARK_END;
          sk.circle(CX, CY, R_OUT - (k - 0.5) * PITCH, { stroke: PALETTE.platinum, lw: PITCH, a: mark ? A_MARK : k % 2 === 1 ? A_ODD : A_EVEN });
        }
        // 正在记的这一轮；数到头就没有“正在记的”了
        if (n < TOTAL) sk.circle(CX, CY, R_OUT - (n - 0.5) * PITCH, { stroke: INK.white, lw: 1, a: A_FRONT * (1 - smooth(ramp(n, FRONT_FADE[0], FRONT_FADE[1]))) });
      },
    },
  };
}
