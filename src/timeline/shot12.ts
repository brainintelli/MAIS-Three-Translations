// 镜 12（成片质量）：从一块到三块。三条字幕，三件事，各在自己那条字幕的时间里交代：
//   a 一个玩家，然后两个：计算机比较两张牌，把两种刺激分别发回去；
//   b 第三块组织坐到裁判位：计算机把两张牌变成对它 A、B 两区的刺激，数这两区的放电，按哪一区多来分两种刺激；
//   c 三块组织互不相连：每个信号都从计算机里过。
//
// 判法不同：a 段计算机比牌面，b 段比的是裁判那块组织 A、B 两区的放电次数。两种判法的结果可以不一样，
// 画面上就不给观众拿 b 段去和 a 段比的东西（M2 审查 facts-1 / story-1）：
//   a 段那一手牌（两张牌面、“>”、两种刺激）跟着 a 段字幕一起淡出，b 段字幕进来时面板是空的；
//   b 段是新的一轮：两位玩家的牌沿各自的线上来，面板里只看得见牌背（没有点数、角上的数字、小地图），再沿裁判那条线下去变成两次刺激。
//   b、c 两段画面上不出现任何牌面。烘焙的裁判场景、种子和裁判收到的那一手牌（3、2）都没动（没有为了让两段一致或不一致去挑）。
//   a 段计算机比的那一手牌（4、1，只上屏）和裁判那一手不同：牌面小地图标着刺激位，同一手的话，b 段裁判那两个刺激位就把 a 段的牌又摆了一遍（M2 第二轮审查）。
//   裁判一亮，它正下方就出一句规则（哪一区放电多，那一方就收到“奖励”刺激），一直留到这一段结束，先读规则、再看计数；
//   面板里换上两根计数柱，柱子两边写“玩家 1 / 玩家 2”，说明 A、B 各替谁数；右上角写计算机这时在做什么：比较两区的放电次数。
// 画面只照规则和数据演，不说裁判判得“对不对”（裁判的准确率不上屏），也不拿裁判的结果去和牌面比。
//
// 画面：镜头从一块芯片的正俯视往后拉，拉到三块芯片排成一行的远景；计算机是上方正中的一块面板，每块芯片只有一条线，通到计算机。
//   三块芯片都是真的世界（各渲染一遍，各有各的放电记录），按真实速度放，所以没有“慢放”标记。
//   还没轮到的芯片不放放电、再压暗，只剩铂灰的电极和静息的组织；轮到时亮起来。
//   线是界面（冷白），不染青色；青色只出现在芯片上真的刺激里，和节律小图标的齿上。
//   线上走的小三角表示一次转达，方向就是三角的朝向：朝计算机 = 读出的放电，朝芯片 = 刺激指令。
//
// 红线：芯片和芯片之间不画任何线。“互不相连”不靠画一条线再打叉，而靠每条线都只通到计算机；c 段画面上只留一句话，写在计算机里（“每个信号都经过计算机”），
// “互不相连”由字幕说，不在芯片下面再写一遍。
// 只有一份烘焙好的组织布局，三块芯片其实是同一块组织，摆成三种样子：玩家 1 转 180°，裁判不动（A 区在左，和前面几镜一致），
// 玩家 2 上下镜像（和挨着它的裁判不是左右对称的一对）；三块各放各的记录。要真正不同的三块组织得改烘焙（多做两份布局）。
//
// 裁判那一轮：发牌时刻和两区的次数都从烘焙场景 judge 里读，计数窗用的是镜 5–7 那一条规则（kit.ts 的 ROUND），没有一个数是手写的；
// 种子没有挑，哪一区多就照哪一区演。这一镜只演流程：谁收到哪种刺激照规则和数据走，不出现任何成绩，也不说哪一块“做得好”。
// 面板上的次数是“计算机已经收到的”：比芯片上的放电晚一条线的路程（JLEG），计数窗开着的时候线上一直有小三角往回走。
//
// 这一镜多长跟着三条字幕走。每一段里，动作本身用多久是定死的，多出来的时间都给“停着看”的地方（单人局面、两种刺激）。
import { easeInOut, easeOut, fade, lerp, ramp, smooth } from '../core/ease.ts';
import { FACTS } from '../data/paper.ts';
import { CARD_DIR, COLS, PITCH, ROWS, SITE_HALF, ZONES, ZONE_HALF, sitePos } from '../sim/layout.ts';
import { PUNISH_TRAINS, REWARD_HZ, RHYTHM_DURATION, SITES, brightness, rewardPulse } from '../sim/rhythm.ts';
import { JUDGE, JUDGE_DEAL, MULTI_P1, MULTI_P2 } from '../sim/scenarios.ts';
import { GLOW_TAIL, SOFT } from '../sim/source.ts';
import { INK, type Pt, type Sketch } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import type { StimDraw } from '../world/world.ts';
import { soundSize, toCam } from './cams.ts';
import { FADE_OUT, SHOT_FADE, readSeconds, type Shot } from './film-schedule.ts';
import { ROUND, SOFT_INK, card, countBar, panel, rhythmIcon, zoneCounts } from './kit.ts';
import type { FilmEnv, FinalShot, Layer, Pass, SoundCue } from './types.ts';

const K = STR.sk;

// —— 远景的版式（参考像素）——
const PX = 9 / 4;                       // 一个电极间距 = 2.25 像素
const MM = PX / PITCH;                  // 每毫米多少像素
const CW = COLS * PX, CH = ROWS * PX;   // 一块芯片的感应区：495 × 270
const ROW_Y = 565;                      // 三块芯片排成一行，这是它们中心的高度
const PAD = 30;                         // 每块芯片比感应区多画这么宽的一圈：装下边框、刻度和边上细胞的辉光
const P1 = 0, JD = 1, P2 = 2;
/** sx、sz：世界的 +x、+z 在画面上朝右（下）还是朝左（上）。同一份布局摆成三种样子：玩家 1 转 180°，裁判不动（A 区在左，和前面几镜一致），
 *  玩家 2 上下镜像（从芯片背面看过去）。sx·sz < 0 就是镜像 */
const CHIPS = [{ cx: 96 + CW / 2, sx: -1, sz: -1 }, { cx: 960, sx: 1, sz: 1 }, { cx: 1824 - CW / 2, sx: 1, sz: -1 }];
const KEYS = [MULTI_P1.id, JUDGE.id, MULTI_P2.id];

// —— 开头的后拉：整个版面绕着一个定点缩放，起点是玩家 1 那块芯片居中的近景 ——
const Z0 = 2.75;                        // 开头比远景近这么多倍（这时另外两块连边框都在画外；再远一点裁判那块的边框就露出来了）
const START: Pt = [960, 415];           // 开头玩家 1 的芯片中心在画面上的位置：比正中高，芯片的下边框停在字幕那一块（y 800 起）的上沿，刻度离字幕第一行四十多像素
const PIVOT: Pt = [(START[0] - Z0 * CHIPS[P1].cx) / (1 - Z0), (START[1] - Z0 * ROW_Y) / (1 - Z0)];
const PULL: [number, number] = [0.25, 1.3];  // 淡入快完了才动：第一眼看清的是只有一块芯片
const zoomAt = (u: number): number => Math.exp(Math.log(Z0) * (1 - smooth(ramp(u, PULL[0], PULL[1]))));
const centre = (i: number, z: number): Pt => [PIVOT[0] + z * (CHIPS[i].cx - PIVOT[0]), PIVOT[1] + z * (ROW_Y - PIVOT[1])];

// —— 计算机：一块面板，在裁判位的正上方 ——
const PN = { x: 650, y: 56, w: 620, h: 244 };
const CARD_Y = PN.y + 160, CARD_S = 0.9;
const CARD_DX = 95;                     // 两张牌离面板中线多远。牌发出去以后，这两个位置上立起两根计数柱
const BAR_Y = PN.y + 222, BAR_H = 100, BAR_DX = 96;
const NAME_DX = 225;                    // 计数柱外侧写这根柱子替哪位玩家数
const SEND_DRIFT: Pt = [-44, 14];       // 牌发出去时朝面板下沿正中（裁判那条线的接口）挪这么多：x 是朝中线（两张都朝里），y 朝下（牌的下沿不出面板）；一边挪一边淡掉
// —— 线：每块芯片一条，只通到计算机。路径从芯片一头写到计算机一头 ——
const PORT_Y = ROW_Y - CH / 2 - 26;
const ELBOW_Y = PN.y + 122;
const PATHS: Pt[][] = [
  [[CHIPS[P1].cx, PORT_Y], [CHIPS[P1].cx, ELBOW_Y], [PN.x, ELBOW_Y]],
  [[CHIPS[JD].cx, PORT_Y], [CHIPS[JD].cx, PN.y + PN.h]],
  [[CHIPS[P2].cx, PORT_Y], [CHIPS[P2].cx, ELBOW_Y], [PN.x + PN.w, ELBOW_Y]],
];
// 名字写在各自芯片的上方：两位玩家的在外侧的角上，裁判的在左上角（正中是它那条线）。芯片下面那一行留给 b 段的那句规则
const TAG_Y = PORT_Y - 8;
const TAGS = [{ x: CHIPS[P1].cx - CW / 2, k: 0 }, { x: CHIPS[JD].cx - CW / 2, k: 0 }, { x: CHIPS[P2].cx + CW / 2, k: 1 }];
const RULE_Y = ROW_Y + CH / 2 + 54;     // b 段那句规则写在裁判那块芯片的正下方：说的就是这一块怎么判。两行都在字幕那一块（y ≥ 800）之上
const FB_X = 18;                        // 两种刺激的小图标和名字离各自那条竖线多远：单语版最长的那一行（“Punishment” stimulation）离线、离面板的角都有二十来像素
const FB_Y = PN.y + PN.h;               // 小图标的底线和面板的下沿齐平；名字整行落在面板下沿以下

// —— 亮度 ——
const LIVE = 0.7;       // 放电一下一下的亮度（三块相同）
const DIM = 0.55;       // 还没轮到的芯片上盖的那层底色有多厚
const GLOW = 0.14;      // 两种刺激下示意放电的余辉（和镜 8 主画面同一个数，两种刺激相同）
const DEAL_GAIN = 1.7;  // 裁判那两处刺激画亮多少：远景里一个电极只有两个像素，青色核心和外扩的方环照原来的亮度看不清
const HOLD = Number(FACTS.dealS.value); // 发牌刺激持续的时间；这一镜按真实速度放，影片秒 = 生物秒
/** 裁判那两处发牌刺激的余辉。刺激本身比一帧还短，按真实速度只看得见三四帧外扩的方环；
 *  所以落点照镜 8 主画面画随机脉冲的办法留一段余辉：升得快、落得慢，只亮这一回，不闪。dt 是刺激之后的秒数 */
const dealGlow = (dt: number): number => (dt < 0 ? 0 : Math.min(1, dt / 0.04) * Math.exp(-Math.max(0, dt - 0.3) / 0.3));
const T0 = 2;           // 两位玩家的记录从第几秒放起（之前留出余辉的长度）

// —— 时间（镜头内的秒数）。a 段的节拍从镜头开头算，b、c 段的节拍从各自那条字幕入场算 ——
// a：后拉停稳（PULL[1]）之后才接线——线是画在远景版面上的。T_SOLO：单人的局面（一块芯片、一条线、一张牌）摆齐的时刻，停一拍，第二块才亮
const T_PANEL = 0.9, T_LINE1 = 1.3, T_MARK1 = 1.7, T_CARD1 = 2.1, T_SOLO = 2.5;
// 第二位玩家上场的那一串，从它亮起的时刻算：接线、读出、牌、比大小、发回去、两种刺激。观众刚看过第一位的同一串，这一串走得紧一些
const Q_LINE = 0.1, Q_MARK = 0.45, Q_CARD = 0.85, Q_CMP = 1.15, Q_OUT = 1.35, Q_FB = 1.75;
const SOLO_SHARE = 0.3; // a 段多出来的时间，这么大一份给单人局面停着，其余给结尾的两种刺激
const LEG = 0.5;        // 一个小三角走完玩家那条线用的时间
const JLEG = 0.33;      // 裁判那条线短，走完用这么久
// b：字幕先入场（这时面板是空的：a 段那一手牌已经跟着 a 段字幕淡出），裁判亮起、接线；规则写在它下面（要读的字多，所以最先出来、留到最后）；
//   裁判的 A、B 两区出现；两位玩家各出一张牌：两个小三角沿各自的线同时上来，面板里落下两张扣着的牌（和 a 段一样，牌比小三角早 0.1 秒出现）；
//   停一拍，牌变成刺激发出去（牌离开面板，两个小三角沿裁判那条线下去，后一个到的时刻刺激落下）；面板里立起两根空柱；计数；比较；发回两位玩家
const B_JUDGE = 0.25, B_LINE = 0.45, B_RULE = 0.55, B_ZONES = 0.8, B_UP = 1.0, B_DEAL = 2.6;
const B_BACK = B_UP + LEG - 0.1;        // 牌背落进面板的时刻
const B_SEND = B_DEAL - JLEG - 0.12;    // 牌离开面板的时刻 = 裁判那条线上第一个小三角出发的时刻
const RULE_IN = 0.35;   // 规则淡入用的时间
const B_CMP_OUT = 0.5, B_CMP_FB = 0.9; // 两区的次数比出来之后，过这么久小三角出发、两种刺激开始
const C_LOOP = 0.9;
const TRAIL = 72;       // 小三角身后那一段线提亮多长（像素）
// 声音：两位玩家芯片上的两种刺激，每个脉冲一声极短的音（画面上是“稳定亮着”的画法，总谱推不出来，这里照同一份脉冲时刻表列出）。
// 两个数和镜 8 的一样（那边调过：前后两半“刺激”这一层合起来一样响）；这里再按芯片那一块占画面的面积开方放轻，和总谱给小窗里推出来的声音同一个比例
const PULSE_SYNC = 0.06, PULSE_ONE = 0.063;

/** “惩罚”时一个刺激位此刻有多亮（和镜 8 同一种画法）：取最近几个脉冲里最亮的一个，升得快、落得慢，不逐帧闪。lead 之前的脉冲不算 */
function punishLevel(i: number, tp: number, lead: number): number {
  let v = 0;
  for (const p of PUNISH_TRAINS[i]) {
    if (p.t < lead) continue;
    const dt = tp - p.t;
    if (dt < 0) break;
    if (dt < 1.6) v = Math.max(v, brightness(p.mv) * Math.min(1, dt / 0.04) * Math.exp(-Math.max(0, dt - 0.1) / 0.22));
  }
  return v;
}

/** 折线上走到 s（0–1，按长度）的那一点和那里的方向 */
function along(path: Pt[], s: number): { p: Pt; d: Pt } {
  const seg = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1]));
  let rest = Math.min(1, Math.max(0, s)) * seg.reduce((a, b) => a + b, 0);
  for (let i = 0; i < seg.length; i++) {
    if (rest <= seg[i] || i === seg.length - 1) {
      const k = seg[i] ? rest / seg[i] : 0, a = path[i], b = path[i + 1];
      return { p: [lerp(a[0], b[0], k), lerp(a[1], b[1], k)], d: [(b[0] - a[0]) / (seg[i] || 1), (b[1] - a[1]) / (seg[i] || 1)] };
    }
    rest -= seg[i];
  }
  return { p: path[0], d: [0, -1] };
}
/** 一条线，画到 prog（0–1）为止；两头各一个小方块：线是插在芯片和计算机上的，不从它们后面穿过去 */
function wire(sk: Sketch, path: Pt[], prog: number, a: number): void {
  if (prog <= 0 || a <= 0.003) return;
  // 只画到 prog：整段的照画，走到一半的那一段截断
  const end = along(path, prog).p, seg = path.slice(1).map((q, i) => Math.hypot(q[0] - path[i][0], q[1] - path[i][1]));
  let rest = Math.min(1, prog) * seg.reduce((x, y) => x + y, 0);
  const out: Pt[] = [path[0]];
  for (let i = 0; i < seg.length && rest > 0; i++) { out.push(rest >= seg[i] ? path[i + 1] : end); rest -= seg[i]; }
  sk.poly(out, { stroke: INK.white, lw: 1.75, a: a * 0.72 }, false);
  sk.rect(path[0][0] - 3.5, path[0][1] - 3.5, 7, 7, { fill: INK.white, a });
  if (prog >= 1) { const q = path[path.length - 1]; sk.rect(q[0] - 3.5, q[1] - 3.5, 7, 7, { fill: INK.white, a }); }
}
/** 线上走的小三角：一次转达。toComputer：从芯片走向计算机；否则反过来。s 是走了多少（0–1）。身后拖一小段提亮的线，远看也跟得住 */
function mark(sk: Sketch, path: Pt[], s: number, toComputer: boolean, a = 1): void {
  if (s <= 0 || s >= 1) return;
  const pos = (q: number) => along(path, toComputer ? q : 1 - q);
  const { p, d } = pos(s), k = toComputer ? 1 : -1, dx = d[0] * k, dy = d[1] * k;
  const al = a * Math.min(1, s / 0.12, (1 - s) / 0.12);
  const total = path.slice(1).reduce((x, q, i) => x + Math.hypot(q[0] - path[i][0], q[1] - path[i][1]), 0), N = 9, ds = TRAIL / total / N;
  for (let j = 0; j < N && s - j * ds > 0; j++) {
    const q0 = pos(Math.max(0, s - (j + 1) * ds)).p, q1 = pos(s - j * ds).p;
    sk.line(q0[0], q0[1], q1[0], q1[1], { stroke: INK.white, lw: 3, a: al * 0.85 * (1 - (j + 0.5) / N) });
  }
  sk.poly([[p[0] + dx * 8, p[1] + dy * 8], [p[0] - dx * 6 - dy * 7, p[1] - dy * 6 + dx * 7], [p[0] - dx * 6 + dy * 7, p[1] - dy * 6 - dx * 7]], { fill: INK.white, a: al });
}
/** 一张扣着的牌（只看得见牌背）：外框、内框和 kit.ts 的 card 一模一样（同样大小、线宽、底色），
 *  不画点、角上的数字和小地图，内框里铺一层钢灰的细斜格：一眼看得出是一张牌，看不出是几。(x, y) 是牌的中心，scale 同 card */
function cardBack(sk: Sketch, x: number, y: number, a: number, scale = 1): void {
  if (a <= 0.003) return;
  sk.push(x, y, scale);
  sk.rect(-50, -70, 100, 140, { fill: 'rgba(11,16,23,0.94)', stroke: INK.white, lw: 2, r: 8, a });
  sk.rect(-43, -63, 86, 126, { stroke: 'rgba(132,147,166,0.5)', lw: 1, r: 4, a });
  // 斜格：两组 45° 的细线，裁在内框里再缩进 8 像素。c 是线在 x 轴上的截距，从正中往两边等距排开，图案左右上下对称
  const W = 35, H = 55, S = 14, st = { stroke: INK.gray, lw: 1, a: a * 0.45 };
  for (let c = -Math.floor((W + H) / S) * S; c <= W + H; c += S) {
    const x0 = Math.max(-W, c - H), x1 = Math.min(W, c + H);
    if (x1 - x0 < 2) continue;
    sk.line(x0, x0 - c, x1, x1 - c, st); // x − y = c
    sk.line(x0, c - x0, x1, c - x1, st); // x + y = c
  }
  sk.pop();
}
/** 中文和英文写在同一行的一条标注；单语版只有一种。k：x 是这一行的左端（0）、正中（0.5）还是右端（1） */
function rowTag(sk: Sketch, pair: readonly string[], x: number, y: number, a: number, k: number): void {
  const one = sk.dual ? pair[0] : sk.one(pair), w0 = sk.width(one, { size: 24, weight: 500 }), w1 = sk.dual ? 14 + sk.width(pair[1], { size: 20 }) : 0, x0 = x - (w0 + w1) * k;
  sk.text(one, x0, y, { size: 24, weight: 500, a });
  if (sk.dual) sk.text(pair[1], x0 + w0 + 14, y, { size: 20, fill: SOFT_INK, a });
}

export function shot12(shot: (key: string) => Shot): Record<string, FinalShot> {
  const sh = shot('multi');
  const len = sh.t1 - sh.t0, pa = sh.parts[1] - sh.t0, pb = sh.parts[2] - sh.t0;
  const [DA, DB] = JUDGE.stims;                         // 玩家 1、玩家 2 出的牌变成的两次刺激（A 区、B 区）
  // a 段计算机按牌面比的那一手牌（玩家 1、玩家 2）：只上屏，不进模拟。故意和 b 段裁判收到的那一手（JUDGE 的 3、2）不同：
  // 牌面的小地图标着刺激位，同一手牌的话，b 段裁判那两个刺激位的位置就把 a 段的牌又摆了一遍，观众会拿 a 段的结果去对 b 段
  const HAND_A = [4, 1];
  if (HAND_A[0] === HAND_A[1] || HAND_A.some((c) => c === DA.card || c === DB.card)) throw new Error('shot 12: the 12a hand must differ from the judge round, card by card');
  // 计数窗：和镜 5–7 是同一条规则，直接取 kit.ts 里的那一份（发牌后多久起数、数多久），那边改了这里跟着改
  const WIN_LEAD = ROUND.win0 - ROUND.three[0].t, WIN_LEN = ROUND.win1 - ROUND.win0;
  const WIN0 = JUDGE_DEAL + WIN_LEAD, WIN1 = WIN0 + WIN_LEN;
  const U_DEAL = pa + B_DEAL;                           // 裁判那块芯片收到刺激的时刻
  const tauJ = (u: number) => JUDGE_DEAL + (u - U_DEAL);
  const U_CMP = U_DEAL + WIN_LEAD + WIN_LEN + JLEG;     // 计数窗里最后一批放电送到计算机：两区的次数到这一刻才齐
  const U_OUT = U_CMP + B_CMP_OUT, U_FB2 = U_CMP + B_CMP_FB;
  // a 段那一手牌（两张牌面、“>”、两种刺激）跟着 a 段字幕一起走：字幕开始淡出的那一刻（OFF_A）起，用和字幕一样长的时间（OUT）淡掉，
  // b 段字幕进来时面板上已经没有牌面了。b 段的两种刺激也用同样长的淡出
  if (sh.cues.length !== 3) throw new Error('shot 12 expects three captions');
  const OFF_A = sh.cues[0].out - FADE_OUT - sh.t0, OUT = FADE_OUT;
  // a 段：动作本身用掉 T_SOLO + Q_FB 秒，多出来的时间分给“单人局面停着”和“两种刺激亮着”
  const slackA = OFF_A - (T_SOLO + Q_FB + 0.3);
  const T_P2 = T_SOLO + SOLO_SHARE * slackA, T_FB1 = T_P2 + Q_FB;
  // c 段：转达走两圈，一圈四段。每段多长按这一段的长度定，走完了才淡出
  const C_LEG = Math.min(0.95, (len - SHOT_FADE - 0.15 - pb - C_LOOP) / 8);
  // 两次“分两种刺激”：a 段末尾（计算机比牌），b 段末尾（裁判那块的两区计数）。lead：两段示意数据从第几秒放起（两次放的不是同一截）。
  // a 段的跟着 a 段字幕淡出；b 段的停到自己那条字幕结束；字幕要是改得很长，就停在示意数据放完之前
  const EP = [{ on: T_FB1, off: OFF_A, lead: 1 }, { on: U_FB2, off: pb - 0.15, lead: 2.5 }]
    .map((ep) => ({ ...ep, off: Math.min(ep.off, ep.on + RHYTHM_DURATION - ep.lead - 1) }));
  // 这一镜多长由三条字幕决定：数据够不够放、每一段够不够演完，建片时一次查清
  if (slackA < 1.9) throw new Error('shot 12: its first caption is too short for the one-player / two-player beats');
  if (pb - 0.15 - (U_FB2 + 0.3) < 1.5) throw new Error('shot 12: its second caption is too short for the judge round');
  // b 段那句规则：完全显示的时间不短于字幕的阅读下限（汉字数 ÷ 5 + 英文词数 ÷ 3），双语版两行都要读完
  if (pb - pa - (B_RULE + RULE_IN) < readSeconds({ id: 'rule', zh: K.judgeFlow2[0], en: K.judgeFlow2[1] })) throw new Error('shot 12: its second caption is too short to read the judging rule');
  if (C_LEG < 0.7) throw new Error('shot 12: its third caption is too short for the two relay rounds');
  if (T0 + len > MULTI_P1.duration || T0 + len > MULTI_P2.duration) throw new Error('shot 12 is longer than its player scenarios');
  // 裁判那块从 pa + B_JUDGE 起才放它的记录：那一刻之前要有一整段余辉的长度（GLOW_TAIL），亮起来的第一帧余辉才是满的
  if (tauJ(len) > JUDGE.duration || tauJ(pa + B_JUDGE) < GLOW_TAIL) throw new Error('shot 12 does not fit its judge scenario');
  if (DA.zone !== 0 || DB.zone !== 1 || DA.t !== JUDGE_DEAL || DB.t !== JUDGE_DEAL) throw new Error('shot 12: judge scenario is not the two deals it expects');

  // 裁判那一轮的结果：只取决于烘焙数据，算一次留着。
  // 烘焙数据是页面运行时才读进来的，建片时还拿不到，所以“两区打平”查不到建片那一步：改在这一镜的第一帧查（world 一开头就调），不等演到计数那一帧
  let memo: { final: number[]; max: number } | null = null;
  const judged = (e: FilmEnv) => {
    if (!memo) {
      const final = zoneCounts(e, JUDGE.id, WIN0, WIN1);
      if (final[0] === final[1]) throw new Error('shot 12: the two zones of the judge tie in the baked scenario; the paper does not say how a tie is handled');
      memo = { final, max: 10 * Math.ceil(Math.max(final[0], final[1]) / 10 + 0.3) };
    }
    return memo;
  };
  /** 第 k 次分刺激时，谁收到“奖励”刺激：第一次看牌的大小，第二次看裁判两区谁放电多 */
  const rewarded = (k: number, e: FilmEnv): number => (k === 0 ? (HAND_A[0] > HAND_A[1] ? P1 : P2) : judged(e).final[0] > judged(e).final[1] ? P1 : P2);
  /** 每块芯片此刻“亮”了多少：0 = 还没轮到 */
  const live = (u: number): number[] => [1, smooth(ramp(u, pa + B_JUDGE, pa + B_JUDGE + 0.6)), smooth(ramp(u, T_P2, T_P2 + 0.5))];

  /** 一块芯片在画面上占的那一块（参考像素 [x, y, w, h]，裁在画内）；整块都在画外是 null */
  const chipRect = (i: number, z: number): [number, number, number, number] | null => {
    const c = centre(i, z);
    const x0 = Math.max(0, Math.floor(c[0] - (CW / 2 + PAD) * z)), x1 = Math.min(1920, Math.ceil(c[0] + (CW / 2 + PAD) * z));
    const y0 = Math.max(0, Math.floor(c[1] - (CH / 2 + PAD) * z)), y1 = Math.min(1080, Math.ceil(c[1] + (CH / 2 + PAD) * z));
    return x1 - x0 < 2 || y1 - y0 < 2 ? null : [x0, y0, x1 - x0, y1 - y0];
  };
  /** 画一块芯片的那一遍渲染。full：整幅（第一遍）；否则只画它自己那一块 */
  const chipPass = (i: number, z: number, layers: Layer[], stims: StimDraw[], full: boolean): Pass | null => {
    const c = centre(i, z), mm = MM * z, { sx, sz } = CHIPS[i];
    let rect: [number, number, number, number] | undefined, mid: Pt = [960, 540], h = 1080;
    if (!full) {
      const r = chipRect(i, z);
      if (!r) return null; // 还在画外
      rect = r; mid = [r[0] + r[2] / 2, r[1] + r[3] / 2]; h = r[3];
    }
    // 芯片中心落在 c：相机对着的那一点按这一块的朝向反推
    const key = { tgt: [(sx * (mid[0] - c[0])) / mm, 0, (sz * (mid[1] - c[1])) / mm] as [number, number, number], az: 0, el: 90 * sx * sz, fov: 14, viewH: h / mm, aperture: 0 };
    // 第一块是整幅渲染（底下的芯片台面要铺满画面），但它的放电只在自己那一块上：声音按那一块的大小算，和另外两块一样
    const area = full ? (chipRect(i, z) ?? undefined) : undefined;
    return { cam: { ...toCam(key), up: [0, 0, -sz] }, layers, stims, stimHold: HOLD, rect, area };
  };

  return {
    multi: {
      world(u, _sh, _T, e, A) {
        judged(e); // 两区打平的话，这一镜的第一帧就报错
        const z = zoomAt(u), lv = live(u), passes: Pass[] = [];
        for (const i of [P1, JD, P2]) {
          const layers: Layer[] = [], stims: StimDraw[] = [];
          // 自发放电：轮到了才放。神经突上的传递按真实速度太快，不画（和镜 8 一样）
          if (lv[i] > 0) layers.push({ key: KEYS[i], tau: i === JD ? tauJ(u) : T0 + u, rate: 1, k: LIVE * lv[i], pulses: false });
          if (i === JD) {
            // 裁判：两张牌变成的两次刺激，时刻和位置从烘焙场景里读。一笔是刺激本身（核心和外扩的方环），一笔是落点上留的余辉
            const tau = tauJ(u);
            for (const s of e.src[JUDGE.id].stims(tau, 2.2)) {
              stims.push({ x: s.x, z: s.z, age: tau - s.t, amp: s.amp * DEAL_GAIN * lv[i] });
              const g = s.amp * DEAL_GAIN * dealGlow(tau - s.t) * lv[i];
              if (g > 1 / 64) stims.push({ x: s.x, z: s.z, age: -1, amp: g });
            }
          } else {
            // 玩家：收到“奖励”刺激的那一块，12 个刺激位一起稳定亮着；另一块各亮各的，强弱不一
            EP.forEach((ep, k) => {
              const env = fade(u, ep.on, ep.on + 0.3, ep.off, ep.off + OUT);
              if (env <= 0) return;
              const reward = rewarded(k, e) === i, tp = ep.lead + (u - ep.on);
              SITES.forEach((s, si) => {
                const amp = reward ? env : punishLevel(si, tp, ep.lead) * env;
                if (amp > 1 / 64) stims.push({ x: s.x, z: s.z, age: -1, amp });
              });
              layers.push({ key: reward ? 'reward' : 'punish', tau: tp, rate: 1, shape: SOFT, k: GLOW * smooth(ramp(u, ep.on, ep.on + 0.4)) * (1 - smooth(ramp(u, ep.off, ep.off + 0.6))), pulses: false });
            });
          }
          const p = chipPass(i, z, layers, stims, i === P1);
          if (p) passes.push(p);
        }
        return { passes, gain: 1, fade: A, vignette: 0.1 };
      },

      ui(u, _sh, _T, e, A) {
        const { sk, ui } = e, ub = u - pa, uc = u - pb, z = zoomAt(u), lv = live(u);
        ui.sim(A);

        // —— 还没轮到的芯片：盖一层底色，降成铂灰 ——
        for (const i of [JD, P2]) {
          const c = centre(i, z), w = (CW + 2 * PAD) * z, h = (CH + 2 * PAD) * z;
          sk.rect(c[0] - w / 2, c[1] - h / 2, w, h, { fill: INK.void, a: DIM * (1 - lv[i]) });
        }

        // —— 计算机：面板上只有名字，和这一刻它手里的东西（牌，或者两根计数柱）——
        const aPanel = smooth(ramp(u, T_PANEL, T_PANEL + 0.5));
        panel(sk, PN.x, PN.y, PN.w, PN.h, aPanel, K.computer);

        // —— 线和名字：轮到哪一块，哪一块的线才画出来 ——
        const t0 = [T_LINE1, pa + B_LINE, T_P2 + Q_LINE];
        const names = [K.player.map((w) => `${w} 1`), K.judge, K.player.map((w) => `${w} 2`)];
        for (const i of [P1, JD, P2]) {
          wire(sk, PATHS[i], ramp(u, t0[i], t0[i] + 0.45), aPanel);
          rowTag(sk, names[i], TAGS[i].x, TAG_Y, smooth(ramp(u, t0[i], t0[i] + 0.4)), TAGS[i].k);
        }

        // —— a 段的两张牌：各自那块芯片的放电读进来，变成一张牌（看得见牌面）。比完大小、发完两种刺激，跟着 a 段字幕一起原地淡掉 ——
        const gone = 1 - smooth(ramp(uc, 0, 0.5)); // c 段开头，这一轮的东西都收掉
        const handA = 1 - smooth(ramp(u, OFF_A, OFF_A + OUT));
        for (const [v, side, t] of [[HAND_A[0], -1, T_CARD1], [HAND_A[1], 1, T_P2 + Q_CARD]] as [number, number, number][]) {
          const k = easeOut(ramp(u, t, t + 0.4));
          card(sk, 960 + side * (CARD_DX + 36 * (1 - k)), CARD_Y, v, smooth(ramp(u, t, t + 0.3)) * handA, CARD_S);
        }
        const tCmp = T_P2 + Q_CMP;
        sk.text(HAND_A[0] > HAND_A[1] ? '>' : '<', 960, CARD_Y + 14, { mono: true, weight: 500, size: 40, align: 'center', a: fade(u, tCmp, tCmp + 0.3, OFF_A, OFF_A + OUT) });
        // —— b 段是新的一轮：两位玩家的牌沿各自的线上来，面板里只看得见牌背（和 a 段的牌同一个位置、同样滑进来）。
        //    牌变成刺激发给裁判：朝裁判那条线的接口挪一点、淡掉，离开面板 ——
        const sent = easeInOut(ramp(ub, B_SEND, B_SEND + 0.4));
        for (const side of [-1, 1]) {
          const k = easeOut(ramp(ub, B_BACK, B_BACK + 0.4));
          cardBack(sk, 960 + side * (CARD_DX + 36 * (1 - k) + SEND_DRIFT[0] * sent), CARD_Y + SEND_DRIFT[1] * sent, smooth(ramp(ub, B_BACK, B_BACK + 0.3)) * (1 - sent), CARD_S);
        }

        // —— 裁判：A、B 两区的框，两处刺激位；计算机这边两根计数柱，各替一位玩家数 ——
        const tau = tauJ(u), seen = tau - JLEG; // seen：计算机已经收到的放电截到哪一刻（比芯片上晚一条线的路程）
        const aZ = smooth(ramp(ub, B_ZONES, B_ZONES + 0.4)) * gone;
        const aBar = smooth(ramp(ub, B_DEAL, B_DEAL + 0.4)) * gone; // 牌走了才立起计数柱：柱子不和牌叠在同一处
        // 刺激位的小框：牌离开面板（变成刺激）时才出现，不早于两位玩家出牌；数完就收掉，留下两区的框和字母
        const aSite = smooth(ramp(ub, B_SEND, B_SEND + 0.4)) * gone * (1 - smooth(ramp(seen, WIN1, WIN1 + 0.4)));
        const at = (x: number, zz: number): Pt => [CHIPS[JD].cx + x * MM, ROW_Y + zz * MM];
        const sq = (x: number, zz: number, hw: number): Pt[] => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) => at(x + sx * hw, zz + sz * hw));
        [DA, DB].forEach((d, i) => {
          const zn = ZONES[d.zone], dir = CARD_DIR[d.card], [sx, sz] = sitePos(d.zone, d.card);
          ui.zone(d.zone, sq(zn.x, zn.z, ZONE_HALF), A * aZ);
          ui.site(i, sq(sx, sz, SITE_HALF), [at(zn.x + dir[0] * ZONE_HALF, zn.z + dir[1] * ZONE_HALF), at(sx - dir[0] * SITE_HALF, sz - dir[1] * SITE_HALF)], A * aSite, tau >= d.t);
        });
        if (aBar > 0) {
          const { final, max } = judged(e), now = zoneCounts(e, JUDGE.id, WIN0, Math.min(Math.max(seen, WIN0), WIN1));
          const done = smooth(ramp(seen, WIN1, WIN1 + 0.3));
          [DA, DB].forEach((d, i) => {
            const x = 960 + (i ? BAR_DX : -BAR_DX), top = final[d.zone] === Math.max(final[0], final[1]), aa = aBar * (top ? 1 : lerp(1, 0.5, done));
            sk.text(ZONES[d.zone].id, x - 37, BAR_Y, { mono: true, weight: 500, size: 24, align: 'right', a: aa });
            countBar(sk, x + 7, BAR_Y, now[d.zone], max, aa, BAR_H);
            sk.text(String(now[d.zone]), x + 17, BAR_Y, { mono: true, weight: 500, size: 30, a: aa });
            // 柱子外侧：这根柱子替谁数（玩家 1 的牌打在 A 区，玩家 2 的牌打在 B 区）
            sk.label(names[i ? P2 : P1], 960 + (i ? NAME_DX : -NAME_DX), BAR_Y - (sk.dual ? 28 : 2), { size: 22, align: 'center', a: aBar });
          });
          sk.text(final[0] > final[1] ? '>' : '<', 960, BAR_Y - 2, { mono: true, weight: 500, size: 34, align: 'center', a: aBar * smooth(ramp(seen, WIN1 + 0.1, WIN1 + 0.4)) });
          // 计算机这时在做什么：比的是两区的放电次数，不是牌（a 段比的是牌）
          sk.label(K.comparesCounts, PN.x + PN.w - 28, PN.y + 46, { size: 22, align: 'right', a: aBar });
        }
        // 判法：裁判一亮就写在它正下方，一直留到这一段结束：先读规则，再看计数和结果
        // 这一行落在字幕底下那层渐暗的上沿，会被压暗一两成：英文那一行不用小字的浅色，用冷白，压完和别处的小字一样亮
        sk.label(K.judgeFlow2, CHIPS[JD].cx, RULE_Y, { size: sk.dual ? 24 : 22, align: 'center', fill: INK.white, a: smooth(ramp(ub, B_RULE, B_RULE + RULE_IN)) * gone });

        // —— 两种刺激：节律小图标和名字，在各自那条线的拐角里 ——
        EP.forEach((ep, k) => {
          const a = fade(u, ep.on, ep.on + 0.3, ep.off, ep.off + OUT);
          if (a <= 0) return;
          const who = rewarded(k, e);
          for (const i of [P1, P2]) {
            const reward = who === i, left = i === P1, x = left ? CHIPS[P1].cx + FB_X : CHIPS[P2].cx - FB_X;
            rhythmIcon(sk, left ? x : x - 200, FB_Y, 200, 34, reward, a, 12 + k);
            sk.label(reward ? [STR.rewardZh, STR.rewardEn] : [STR.punishZh, STR.punishEn], x, FB_Y + 44, { size: sk.dual ? 24 : 22, align: left ? 'left' : 'right', a }); // 单语版只有一行英文，小一号
          }
        });

        // —— 线上走的小三角 ——
        const go = (i: number, toComputer: boolean, t: number, dur = LEG) => mark(sk, PATHS[i], ramp(u, t, t + dur), toComputer);
        go(P1, true, T_MARK1); go(P2, true, T_P2 + Q_MARK);
        go(P1, false, T_P2 + Q_OUT); go(P2, false, T_P2 + Q_OUT);
        // b 段：两位玩家各出一张牌，两个小三角同时沿各自的线上来（到面板时牌背正好落下）
        go(P1, true, pa + B_UP); go(P2, true, pa + B_UP);
        // 两张牌变成刺激：两个小三角一前一后发给裁判，后一个到的时刻就是刺激落下的时刻
        go(JD, false, U_DEAL - JLEG - 0.12, JLEG); go(JD, false, U_DEAL - JLEG, JLEG);
        // 计数窗开着的一秒里，裁判的放电一批一批读回计算机：第一个小三角到了，面板上的数才开始跳
        for (let k = 0; k < 4; k++) go(JD, true, U_DEAL + WIN_LEAD + (k / 3) * WIN_LEN, JLEG);
        go(P1, false, U_OUT); go(P2, false, U_OUT);
        // c 段：读进来、发给裁判、再读进来、发回两位玩家，一圈一圈地走
        for (let n = 0; n < 2; n++) {
          const t = pb + C_LOOP + n * 4 * C_LEG;
          go(P1, true, t, C_LEG); go(P2, true, t, C_LEG);
          go(JD, false, t + C_LEG, C_LEG); go(JD, true, t + 2 * C_LEG, C_LEG);
          go(P1, false, t + 3 * C_LEG, C_LEG); go(P2, false, t + 3 * C_LEG, C_LEG);
        }

        // —— c 段：只留一句话，写在信号交汇的地方 ——
        sk.label(K.through, 960, PN.y + (sk.dual ? 150 : 164), { size: sk.dual ? 28 : 26, align: 'center', a: smooth(ramp(uc, 0.5, 1.0)) });
      },

      // 两位玩家芯片上的两种刺激是“稳定亮着”的画法（年龄为负），总谱推不出一个一个的脉冲；这里照画面用的同一份脉冲时刻表（rhythm.ts）列出，和镜 8 同一个做法：
      // “奖励”12 个刺激位同一刻打，合成一声，放在芯片正中；“惩罚”各打各的，一个位置一声、强的响一些。音量跟画面上那一段的淡入淡出走。
      // 声像跟着收到刺激的那块芯片的那一遍渲染（pass）；音量再按那块芯片占画面面积的 1/4 次方放轻（cams.ts 的 soundSize，总谱给小窗里推出来的声音用的同一个比例），两位玩家一样大，所以一样响。
      // （玩家 1 那块是由整幅的第 0 遍画的，它的放电声由第 0 遍的 area 按它实际占的那一块算；这里的刺激声也按那一块算，三块一样）
      // 裁判那两次发牌刺激（年龄从 0 起）由总谱从画面推出来；落点上那段余辉只是同一次刺激留下的光，不另出声
      sound(_sh, e) {
        const out: SoundCue[] = [];
        /** 刺激落在第 i 块芯片上的那一刻：它是第几遍渲染、声音放多大（cams.ts 的 soundSize，和总谱同一条） */
        const where = (i: number, u: number): { pass: number; size: number } => {
          const z = zoomAt(u), r = chipRect(i, z);
          if (!r) throw new Error('shot 12: a stimulation sound falls on a chip that is out of frame');
          // 第 0 遍是玩家 1（整幅），之后按裁判、玩家 2 的次序；还在画外的那一块没有自己那一遍
          const pass = i === P1 ? 0 : [JD, P2].filter((j) => j <= i && chipRect(j, z)).length;
          return { pass, size: soundSize(r) };
        };
        EP.forEach((ep, k) => {
          const env = (u: number) => fade(u, ep.on, ep.on + 0.3, ep.off, ep.off + OUT), end = ep.off + OUT;
          const who = rewarded(k, e); // 和画面同一个判法、同一份烘焙数据
          for (const i of [P1, P2]) {
            if (who === i) {
              // “奖励”：画面上第 tp 秒的示意数据对应镜头里的 u = ep.on + (tp − lead)；脉冲在 k / 50 秒
              for (let n = Math.ceil(ep.lead * REWARD_HZ); ; n++) {
                const u = ep.on + rewardPulse(n).t - ep.lead;
                if (u > end) break;
                const a = env(u);
                if (a <= 1 / 64) continue; // 画面上这时刺激位还没亮（或已经灭了）
                const { pass, size } = where(i, u);
                out.push({ t: sh.t0 + u, kind: 'blip', amp: PULSE_SYNC * size * a, at: [0, 0], pass });
              }
            } else {
              // “惩罚”：每个刺激位自己那一串随机脉冲；lead 之前的不算（画面上也不算，见 punishLevel）
              SITES.forEach((s, si) => {
                for (const p of PUNISH_TRAINS[si]) {
                  if (p.t < ep.lead) continue;
                  const u = ep.on + p.t - ep.lead;
                  if (u > end) break;
                  const a = env(u);
                  if (a <= 1 / 64) continue;
                  const { pass, size } = where(i, u);
                  out.push({ t: sh.t0 + u, kind: 'blip', amp: PULSE_ONE * brightness(p.mv) * size * a, at: [s.x, s.z], pass });
                }
              });
            }
          }
        });
        return out;
      },
    },
  };
}
