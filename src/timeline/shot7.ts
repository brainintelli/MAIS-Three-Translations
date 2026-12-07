// 镜 7（成片质量）：规则。计算机一侧：把“打出的牌”和“这一轮最大的牌”摆在一起比。
//
// 这一镜是界面，不是组织：一块“计算机”面板，叠在压暗的正俯视世界上（和镜 10 的数据卡同一种叠法）。
// 面板一出现，规则就已经摆在右边了：两个空格子（“打出的牌”“这一轮最大的牌”），中间一个压暗的等号——要这两格里是同一张，才算对。
// 然后从左到右、一步一步把格子填上，每一步隔一秒左右：
//   1. 这一轮发出的三张牌，各在自己的区名下面，旁边是镜 6 数出来的那根计数柱和次数；
//   2. 放电最多的是哪个区（这四个字亮出来以后先停一停，让人读完）→ 它那张牌从这一排里滑出来，落进“打出的牌”那一格（牌自己走过去，不另画箭头）；
//   3. 这一轮最大的牌是哪张（在左边那一排里把它描粗）→ 亮在“这一轮最大的牌”那一格；
//   4. 两格都有牌了，等号亮起；不是同一张，就在等号上划一道（≠），底下一行判定：按规则算“错”。这时左边那一组整体退暗，右边的比较是画面里最亮的一处。
// 次数、哪个区最多、打出哪张、最大是哪张、算不算对，全部从烘焙的那一轮里读（kit 的 roundResult），这里一个数都不写。
// 措辞只说“按规则算错”：是计算机照规则记的一笔，不是组织“错了”。这一轮是挑出来的示意片段，面板底下一直写着。
// 颜色：整块面板只用冷白和钢灰；只有判定里引号括起来的那个“错 / 对”用界面层的紫 / 薄荷绿（TINT 关掉就全是冷白）。
// 面板后面的世界只有自发放电，不随判定做任何变化。这一镜不挂章节标记：规则不是三次翻译里的任何一次。
import { PALETTE } from '../core/color.ts';
import { easeInOut, easeOut, lerp, ramp, smooth } from '../core/ease.ts';
import { ZONES } from '../sim/layout.ts';
import { COLD_RATE, IDLE } from '../sim/scenarios.ts';
import { INK, type Sketch } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { backdrop } from './final.ts';
import { SHOT_FADE, type Shot } from './film-schedule.ts';
import { HAIR, ROUND, SOFT_INK, card, countBar, panel, roundResult } from './kit.ts';
import type { FinalShot } from './types.ts';

const K = STR.sk;
/** 界面层“对 / 错”标签用的两个颜色（计划附录里的色值）：只许染这种标签上的字，不许染任何光。
 *  全片现在只有这一处用到；合并时该挪进共用的调色板，别的镜头要用就先从这里取，不要各写一份 */
export const VERDICT_INK = { right: PALETTE.mint, wrong: PALETTE.violet }; // 调色板里这两色只给界面层的“对 / 错”
const TINT = true; // 判定里引号括起来的那个“对 / 错”用不用这两个颜色（false：全用冷白）

// —— 版面（参考像素）——
const PX = 300, PY = 118, PW = 1320, PH = 624; // 面板
const Y_HEAD = 262; // 三个小标题的基线（双语版的中文那一行）
const Y_CARD = 430; // 所有牌的中心高度
const Y_VERDICT = Y_CARD + 158; // 判定那一行的基线；左边“放电最多”和它写在同一行上
const COL = [PX + 112, PX + 288, PX + 464]; // 左边三张牌的中心（A、B、C）：计数柱的刻度正好齐着面板标题的左边
const X_PLAY = 1074, X_BEST = 1374, X_MID = (X_PLAY + X_BEST) / 2; // 右边两格的中心，和它们正中间。英文版里最长的那个小标题右边还留着 16 像素
const BIG = 1.3; // 右边两张牌的大小（左边是 1）
const REST = 0.75; // 判定落下以后，左边那一组（它的事已经做完）整体退到这么暗。不再低：它的 20 像素英文小字还得看得清
const PANEL_A = 0.94; // kit 的 panel 底色有多不透明（和那里的数一致）

// —— 时间（镜头内的秒数）。四步的起点、每一步用多久、最后停多久，加起来就是这一镜至少要的长度（见 shot7 开头的保护）——
const T_DEALT = 0.25;
const BEATS = { most: 1.0, play: 2.0, best: 3.1, verdict: 4.0 }; // “放电最多”1.4 秒时完全亮出，牌 2.0 秒才动：中间 0.6 秒给人读
const GLIDE = 0.7; // 牌从左边那一排滑进格子用的秒数
const DONE = 0.7; // 判定那一步从开始到那行字完全亮出来用的秒数
const HOLD = 3.0; // 判定亮出来以后，到镜头开始淡出，至少停这么久：那一行字（中文 5 个字加英文 5 个词）按全片的阅读速度要 2.7 秒

let memo: ReturnType<typeof roundResult> | null = null; // 这一轮的结果只取决于烘焙数据，算一次留着

/** 一行居中的字，其中弯引号括起来的那一段（连引号）换一个颜色。只用来给判定里的“对 / 错”上色 */
function marked(sk: Sketch, str: string, x: number, y: number, size: number, weight: 400 | 500, fill: string, tint: string, a: number): void {
  const m = str.match(/^(.*?)(“[^”]*”)(.*)$/), parts: [string, string][] = m ? [[m[1], fill], [m[2], tint], [m[3], fill]] : [[str, fill]];
  let cx = x - parts.reduce((w, p) => w + sk.width(p[0], { size, weight }), 0) / 2;
  for (const [t, c] of parts) { sk.text(t, cx, y, { size, weight, fill: c, a }); cx += sk.width(t, { size, weight }); }
}

export function shot7(shot: (key: string) => Shot): Record<string, FinalShot> {
  const sh = shot('rule'), len = sh.t1 - sh.t0;
  if (len * COLD_RATE > IDLE.duration) throw new Error('idle scenario is shorter than shot 7');
  // 镜头的长度跟着字幕和 film-schedule.ts 里的 min 走。比四步加停留需要的短，就在建片时报错（不悄悄把步子挤紧）；比它长，多出来的全停在判定上
  const need = BEATS.verdict + DONE + HOLD + SHOT_FADE;
  if (len < need - 1e-6) throw new Error(`shot 7 is ${len.toFixed(2)}s but its four steps and the hold need ${need.toFixed(2)}s: raise its min in film-schedule.ts`);
  const T_MOST = BEATS.most, T_PLAY = BEATS.play, T_BEST = BEATS.best, T_VERDICT = BEATS.verdict;
  const dealt = [...ROUND.three].sort((p, q) => p.zone - q.zone);
  if (dealt.length !== COL.length) throw new Error('shot 7 lays out exactly three dealt cards');

  return {
    rule: {
      // 背景：压暗的正俯视世界，只有自发放电（和镜 10 的数据卡后面是同一种画法）
      world: (u, _sh, _T, _e, A) => backdrop(u * COLD_RATE, 0.3, A),

      ui(u, _sh, _T, e, A) {
        const { sk, ui } = e;
        ui.sim(A);
        const R = (memo ??= roundResult(e));
        const max = Math.ceil(Math.max(...R.final) / 20) * 20; // 计数柱的满格：比最多的那个区高一档
        const yHead = Y_HEAD + (sk.dual ? 0 : 24); // 单语版小标题只有一行，往下靠到它标的东西上
        // 单语版的面板标题和小标题都只有一行：面板上沿下移 50、下沿上移 25，标题底下和判定底下不再空出一大块（M2 审查 visual-6）。
        // 里面的东西都不动，只收面板本身；双语版不变
        const py = sk.dual ? PY : PY + 50, ph = sk.dual ? PH : PH - 75;

        // —— 面板的骨架：底、标题、两个空格子和它们的小标题、底下那行小注。跟着镜头一起从黑场淡入（已经在 sk.ga 里，这里不再乘 A）——
        // 镜头头尾淡入淡出的那几帧里面板是半透明的，组织的光会从它底下透上来。先垫一块背景色（镜头本来就是淡到这个颜色），
        // 把透上来的量压回面板停稳时的那一点（1 − PANEL_A）：界面里不冒出放电的亮点。这一块不跟着 sk.ga 变淡，所以临时把它设回 1
        if (A < 1) { const keep = sk.ga; sk.ga = 1; sk.rect(PX, py, PW, ph, { fill: INK.void, a: 1 - (1 - PANEL_A) / (1 - PANEL_A * A) }); sk.ga = keep; }
        panel(sk, PX, py, PW, ph, 1, K.computer);
        sk.line(PX + 28, py + ph - 70, PX + PW - 28, py + ph - 70, { stroke: HAIR, lw: 1 });
        sk.text(sk.join(K.picked), PX + 28, py + ph - 34, { size: 20, fill: SOFT_INK });
        const slot = (x: number): void => sk.rect(x - 50 * BIG, Y_CARD - 70 * BIG, 100 * BIG, 140 * BIG, { stroke: INK.dim, lw: 1.25, dash: [5, 7], r: 8 * BIG });

        // —— 1. 这一轮发出的三张牌：区名、牌、计数柱、次数 ——
        const aCol = (i: number) => smooth(ramp(u, T_DEALT + i * 0.08, T_DEALT + 0.4 + i * 0.08)); // 三张牌依次亮出，前后只差一点
        const most = smooth(ramp(u, T_MOST, T_MOST + 0.4)); // “放电最多”亮出来：另外两个区的计数压暗
        const best = smooth(ramp(u, T_BEST, T_BEST + 0.5)); // 最大的那张亮出来：没用到的那一张也压暗
        // 判定落下：左边整组退暗（描粗的边还在，看得出打出的牌是从哪来的）。已经压暗的那几样不再往下压，免得小字暗到读不出
        const aL = lerp(1, REST, smooth(ramp(u, T_VERDICT, T_VERDICT + 0.5)));
        sk.label(K.dealt, PX + 28, yHead, { size: 24, a: aL * smooth(ramp(u, T_DEALT, T_DEALT + 0.45)) });
        const aCount = dealt.map((d, i) => aCol(i) * Math.min(aL, d.zone === R.top ? 1 : lerp(1, 0.45, most)));
        dealt.forEach((d, i) => {
          const x = COL[i], isTop = d.zone === R.top, isBest = d.card === R.best;
          const aCard = aCol(i) * Math.min(aL, isTop || isBest ? 1 : lerp(1, 0.45, best));
          sk.text(ZONES[d.zone].id, x - 48, Y_CARD - 80, { mono: true, weight: 500, size: 26, a: aCard });
          card(sk, x, Y_CARD, d.card, aCard);
          // 用到的两张描粗（和 kit 里 strong 的牌同样粗细），描粗是渐渐加上去的，不在一帧里跳
          sk.rect(x - 50, Y_CARD - 70, 100, 140, { stroke: INK.white, lw: 3.5, r: 8, a: aL * Math.max(isTop ? smooth(ramp(u, T_PLAY - 0.2, T_PLAY + 0.1)) : 0, isBest ? best : 0) });
          countBar(sk, x - 62, Y_CARD + 70, R.final[d.zone], max, aCount[i], 140);
          sk.text(String(R.final[d.zone]), x - 8, Y_CARD + 112, { mono: true, weight: 500, size: 30, align: 'center', a: aCount[i] });
          if (isTop) sk.label(K.firesMost, x - 8, Y_VERDICT, { size: 22, align: 'center', a: aL * most });
        });
        // 单位只写一次，跟在最后一个数后面，明暗也跟着那个数走
        sk.text(sk.join(K.spikes, ' '), COL[2] + 34, Y_CARD + 112, { size: 20, fill: SOFT_INK, a: aCount[2] });

        // —— 2. 放电最多的那个区的牌，滑进“打出的牌”那一格 ——
        // 两个格子的小标题从头到尾都是全亮的（它们写的就是规则要比的两样东西）；“还空着”只由虚线格子和压暗的等号来表示
        const iTop = dealt.findIndex((d) => d.zone === R.top), kP = easeInOut(ramp(u, T_PLAY, T_PLAY + GLIDE));
        slot(X_PLAY); slot(X_BEST);
        sk.label(K.playedCard, X_PLAY - 50 * BIG, yHead, { size: 24 });
        if (u >= T_PLAY) {
          const x = lerp(COL[iTop], X_PLAY, kP), s = lerp(1, BIG, smooth(ramp(kP, 0, 0.6))); // 先“拿起来”（变大），再走完剩下的路：经过 C 那张牌时明显在它上面
          sk.rect(x - 50 * s, Y_CARD - 70 * s, 100 * s, 140 * s, { fill: INK.panel, r: 8 * s }); // 垫一块实底：滑过别的牌时不透出下面的点
          card(sk, x, Y_CARD, R.played, 1, s);
        }

        // —— 3. 这一轮最大的牌 ——
        sk.label(K.highest, X_BEST - 50 * BIG, yHead, { size: 24 });
        sk.rect(X_BEST - 50 * BIG, Y_CARD - 70 * BIG, 100 * BIG, 140 * BIG, { fill: INK.panel, r: 8 * BIG, a: best });
        card(sk, X_BEST, Y_CARD, R.best, best, BIG);

        // —— 4. 比一比，判定 ——
        // 两格之间的等号从面板一出现就在（压暗）：规则要的是“打出的牌 = 这一轮最大的牌”。两张牌都到了，等号亮起；不是同一张，就划上一道
        const aV = smooth(ramp(u, T_VERDICT, T_VERDICT + 0.25)), aT = smooth(ramp(u, T_VERDICT + DONE - 0.4, T_VERDICT + DONE));
        for (const dy of [-11, 11]) sk.line(X_MID - 28, Y_CARD + dy, X_MID + 28, Y_CARD + dy, { stroke: INK.white, lw: 4, a: lerp(0.28, 1, aV) });
        if (!R.ok) { const p = easeOut(ramp(u, T_VERDICT + 0.15, T_VERDICT + 0.45)); if (p > 0) sk.line(X_MID - 15, Y_CARD + 30, X_MID - 15 + 30 * p, Y_CARD + 30 - 60 * p, { stroke: INK.white, lw: 4 }); }
        // 判定只写结论（“不是最大的那张”已经由上面两张牌和划掉的等号说了），中英文都带“按规则”
        const verdict = R.ok ? K.ruleRight : K.ruleWrong, tint = !TINT ? undefined : R.ok ? VERDICT_INK.right : VERDICT_INK.wrong;
        if (sk.dual) {
          marked(sk, verdict[0], X_MID, Y_VERDICT, 28, 500, INK.white, tint ?? INK.white, aT);
          marked(sk, verdict[1], X_MID, Y_VERDICT + 31, 23, 400, SOFT_INK, tint ?? SOFT_INK, aT);
        } else marked(sk, sk.one(verdict), X_MID, Y_VERDICT, 28, 500, INK.white, tint ?? INK.white, aT);
      },
    },
  };
}
