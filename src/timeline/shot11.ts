// 镜 11（成片质量）：论文数据卡“高度同步的单元对”，打牌前和 13 天后两态并排。
//
// 版式：和镜 10 一样，是叠在世界上的一张卡片（计划：“数据卡是叠加层”），占画面右半；
// 左半的世界压暗，接着镜 10 往下放自发放电，角标说的“背景放电”指的就是它。
// 画法：按面积比例的计数图。一张底板 = 这一态的全部单元对，底板里的白色小块 = 其中高度同步的对。
// 每一对占 1.5 平方像素，四个图形的大小只由论文的四个数决定（下面有断言），没有一处是编的。
// 不画单元的点，不画点与点之间的线：线一画出来就像“长出了线路”（M1a 审查意见），这是全片最容易被看错的一帧。
// 两态各是一张静止的图：不演中间过程，没有箭头，不伸缩、不擦除、不变形，数字不滚动；出现只靠透明度。
// 世界里不演两态：1,430 对摊在约 350 个单元上，平均每个单元约 8 个“同伴”，在组织上标出来会亮掉大半，等于画成连接图。
import { ramp, smooth } from '../core/ease.ts';
import { COLD_RATE, IDLE } from '../sim/scenarios.ts';
import { FACTS, PAPER } from '../data/paper.ts';
import { INK } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { backdrop } from './final.ts';
import type { Shot } from './film-schedule.ts';
import type { FinalShot } from './types.ts';

const K = STR.sk;
const SOFT = 'rgba(230,237,245,0.8)', EDGE = '#2A3542', SHEET = '#141C27';
const X0 = 864, Y0 = 56, W = 960, L = X0 + 36, R = X0 + W - 36; // 卡片和它的内容区（高度见 ui()：单语版矮一些）
const BOTTOM = 488;        // 两张底板的底边
const AREA = 1.5;          // 每一对占多少平方像素
const split = (k: string) => FACTS[k].value.split(/\s*\/\s*/);
const int = (s: string) => Number(s.replace(/,/g, ''));
/** n 对按比例画成一个接近 4:3 的整数长方形：宽 × 高 = n × AREA，一个像素都不差。只用来定图形的大小，不上屏 */
function box(n: number): [number, number] {
  const area = n * AREA;
  let best: [number, number] = [area, 1];
  for (let h = 1; h * h <= area; h++) if (area % h === 0 && Math.abs(Math.log(area / h / h / (4 / 3))) < Math.abs(Math.log(best[0] / best[1] / (4 / 3)))) best = [area / h, h];
  return best;
}

export function sttc(p90: Shot): FinalShot {
  const [nB, dB] = split('sttcBefore'), [nA, dA] = split('sttcAfter');
  // 两张底板差 6 个像素宽、6 个像素高：这就是两态“全部单元对”数目的真实差别，不是画歪了
  const states = [
    { title: K.before, num: nB, den: dB, sheet: box(int(dB)), block: box(int(nB)), x: L, t0: 0.9, dim: 1 },
    { title: K.after13, num: nA, den: dA, sheet: box(int(dA)), block: box(int(nA)), x: 0, t0: 2.3, dim: 0.35 },
  ];
  states[1].x = R - states[1].sheet[0];
  for (const s of states) {
    const ok = (b: [number, number], n: string) => Number.isInteger(b[0]) && Number.isInteger(b[1]) && b[0] * b[1] === int(n) * AREA && b[0] / b[1] < 1.6;
    if (!ok(s.sheet, s.den) || !ok(s.block, s.num)) throw new Error('to-scale geometry does not match the paper numbers');
  }
  const thr = FACTS.sttcThreshold.value;
  const GLOSS = [K.unitGloss, K.pairGloss, K.sttcGloss];

  return {
    // 背景：和镜 10 同一层压暗的俯视世界，接着镜 10 往下放，不断开；两态切换时背景不做任何变化
    world: (_u, sh, T, _e, A) => {
      if ((sh.t1 - p90.t0) * COLD_RATE > IDLE.duration) throw new Error('idle scenario is shorter than shots 10-11');
      return backdrop((T - p90.t0) * COLD_RATE, 0.3, A);
    },
    ui(u, _sh, _T, e, A) {
      const { sk, ui } = e;
      ui.sim(A, true);
      const a0 = smooth(ramp(u, 0.1, 0.55)); // 卡片的骨架一次淡入；镜头头尾的淡入淡出已经在 sk.ga 里，这里不再乘 A
      // 双语版每处是中文一行、英文一行；单语版只有一行，下面的内容依次上移（up 是累计上移的像素）
      const dual = sk.dual;
      let up = 0;

      // —— 名词解释：左上角，压在世界上，垫一块深色底 ——
      const gStep = dual ? 78 : 46;
      const gw = Math.max(...GLOSS.flatMap((g) => (dual ? [sk.width(g[0], { size: 22, weight: 500 }), sk.width(g[1], { size: 20 })] : [sk.width(sk.one(g), { size: 22, weight: 500 })])));
      sk.rect(72, Y0, gw + 48, 42 + 2 * gStep + (dual ? 58 : 32), { fill: 'rgba(5,7,11,0.78)', a: a0 });
      GLOSS.forEach((g, i) => sk.label(g, 96, 98 + i * gStep, { size: 22, a: a0 }));

      // —— 两句限定的字号：双语版中文 24；单语版取两句都放得下的最大一档 ——
      const N1 = sk.one(K.sttcNote1), N2 = sk.one(K.sttcNote2);
      const nSize = dual ? 24 : [24, 22, 20].find((z) => Math.max(sk.width(N1, { size: z, weight: 500 }), sk.width(N2, { size: z, weight: 500 })) <= R - L);
      if (!nSize) throw new Error('shot 11: a caveat line does not fit the card');
      // 卡片的高度跟着内容走：单语版少四行字
      const H = dual ? 752 : 752 - 6 - 26 - 24 - 16 - 14;

      // —— 卡片：细框、不发光 ——
      sk.rect(X0, Y0, W, H, { fill: 'rgba(11,16,23,0.95)', stroke: EDGE, lw: 1, a: a0 });
      sk.text(sk.join([STR.paperTagZh, STR.paperTagEn]), L, 98, { size: 22, fill: INK.gray, a: a0 });
      sk.text(PAPER.citation, R, 98, { size: 22, fill: INK.gray, align: 'right', a: a0 });
      const title = (i: number) => K.sttcTitle[i] + K.sttcThr[i].replace('{v}', thr);
      sk.text(dual ? title(0) : sk.one([title(0), title(1)]), L, 140, { size: 30, weight: 500, a: a0 });
      if (dual) { sk.text(title(1), L, 172, { size: 22, fill: SOFT, a: a0 }); up -= 6; } else up += 26; // 双语版：英文小标题离中文标题远 6 像素，下面的内容跟着下移

      // —— 两张底板，底边对齐。先有底板，再亮出白块和数字；第二态在第一态之后出现 ——
      const F = { mono: true, weight: 500 as const, size: 34 };
      const B = BOTTOM - up, yH = 206 - up, yF = 530 - up;
      for (const s of states) {
        const [w, h] = s.sheet, [bw, bh] = s.block, x = s.x, y = B - h;
        const on = smooth(ramp(u, s.t0, s.t0 + 0.45)), aS = a0 * (s.dim + (1 - s.dim) * on), aT = a0 * on;
        sk.text(sk.one(s.title), x, yH, { size: 24, weight: 500, a: aS });
        if (dual) sk.text(s.title[1], x + sk.width(s.title[0], { size: 24, weight: 500 }) + 14, yH, { size: 20, fill: SOFT, a: aS });
        sk.rect(x, y, w, h, { fill: SHEET, a: aS });
        sk.rect(x - 0.5, y - 0.5, w + 1, h + 1, { stroke: INK.gray, lw: 1, a: aS });
        // 白块：按比例。6 对只有 3×3 个像素，画一个钢灰的圈把它指出来；1,430 对是一小块，底板的绝大部分仍然空着
        const bx = x + 16, by = B - 16 - bh;
        sk.rect(bx, by, bw, bh, { fill: INK.white, a: aT });
        if (bw < 12) sk.circle(bx + bw / 2, by + bh / 2, 13, { stroke: INK.gray, lw: 1.5, a: aT });
        // 分数：分子、分母一样大；前面的小方块就是下面图例里的那两种
        let cx = x;
        sk.rect(cx, yF - 18, 12, 12, { fill: INK.white, a: aT }); cx += 22;
        sk.text(s.num, cx, yF, { ...F, a: aT }); cx += sk.width(s.num, F) + 12;
        sk.text('/', cx, yF, { ...F, fill: INK.gray, a: aT }); cx += sk.width('/', F) + 12;
        sk.rect(cx + 0.5, yF - 18 + 0.5, 11, 11, { fill: SHEET, stroke: INK.gray, lw: 1, a: aT }); cx += 22;
        sk.text(s.den, cx, yF, { ...F, a: aT });
      }

      // —— 图例和比例说明：在底板外面，底板里除了按比例的白块什么都不放 ——
      const yK = 568 - up;
      const key = (x: number, pair: readonly string[], solid: boolean): number => {
        if (solid) sk.rect(x, yK - 13, 12, 12, { fill: INK.white, a: a0 }); else sk.rect(x + 0.5, yK - 13 + 0.5, 11, 11, { fill: SHEET, stroke: INK.gray, lw: 1, a: a0 });
        sk.text(sk.one(pair), x + 22, yK, { size: 20, weight: 500, a: a0 });
        if (dual) sk.text(pair[1], x + 22, yK + 24, { size: 20, fill: SOFT, a: a0 });
        return x + 22 + (dual ? Math.max(sk.width(pair[0], { size: 20, weight: 500 }), sk.width(pair[1], { size: 20 })) : sk.width(sk.one(pair), { size: 20, weight: 500 }));
      };
      key(key(L, K.inSync, true) + 48, K.allPairs, false);
      if (!dual) up += 24;
      sk.text(sk.join(K.toScale), L, 620 - up, { size: 20, fill: SOFT, a: a0 });
      sk.text(sk.join(K.sttcSrc), R, 620 - up, { size: 20, fill: SOFT, align: 'right', a: a0 });

      // —— 两句限定：卡片一出现就在，各占一行，不做任何动画 ——
      sk.line(L, 636 - up, R, 636 - up, { stroke: EDGE, lw: 1, a: a0 });
      sk.text(N1, L, 666 - up, { size: nSize, weight: 500, a: a0 });
      if (dual) sk.text(K.sttcNote1[1], L, 690 - up, { size: 20, fill: SOFT, a: a0 }); else up += 16; // 单语版两句之间留 44 像素的行距：是两句话，不是一句折了行
      sk.text(N2, L, 726 - up, { size: nSize, weight: 500, a: a0 });
      if (dual) sk.text(K.sttcNote2[1], L, 750 - up, { size: 20, fill: SOFT, a: a0 }); else up += 14;
      sk.text(sk.join([STR.paperPreZh, STR.paperPreEn]), R, 776 - up, { size: 20, fill: SOFT, align: 'right', a: a0 });
      if (Y0 + H - (776 - up) !== 26) throw new Error('shot 11: card height does not match its rows'); // 预印本那一行离卡片下沿 26 像素
    },
  };
}
