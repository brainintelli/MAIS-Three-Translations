// 镜 13（成片质量）：回到镜 1 的主视角，把开场那件事原样再演一遍，这一回三个词落在它们各自说的东西上，然后定格。
//
// 和镜 1 是同一段示意模拟、同一个机位、同一套牌 / 刺激位 / 读出区 / 计数柱，时刻也相同（发牌在镜头开始后 2.4 秒）：
//   一张牌滑入 → 一次青色方形刺激（“位置”落在刺激位旁）→ 琥珀色回应、A 区计数柱升起（“数量”落在计数上）
//   → 牌的右边、计算机那一侧出现两行梳齿小图标，一行整齐、一行散乱（“节律”：计算机回给组织的刺激有这两种节律。
//     这段模拟里没有回送的刺激，所以只有图标，不连到画面里的任何东西；两行上下并排，和镜 8 一样上整齐、下散乱，不暗示这一次得到的是哪一种）
//   → 时间慢下来、停住。
// 定格 = 模拟时间不再往前走（每一帧仍是 ×1/8 慢放里真实存在的一帧）；颗粒照常，画面不死。
// 刺激只有一次、0.02 秒，和镜 1 一模一样地亮起、暗下去（stimDraws）；之后刺激位只剩白框，由“位置”和牌的两根引线标出它在哪。
// 所以定格的画面里没有青色的刺激：“一个青色方块对一片琥珀色”是刺激打下去的那一刻（发牌后约 0.1–0.4 秒）。
// 画面里的三个词用的就是左上角章节标记的那三个词（STR.chapters），不另写新字。
// 字号 26 / 21，比一般标注（24 / 20）大一档，是有意的：这是全片最后落下的三个词（灰模里也是 26）。
//
// 全片结尾（M2-v2；原来定格后淡到黑场再切落版，显得戛然而止）：
//   减速从 1 秒放慢到 2 秒；镜头末尾不再淡到黑场、换机位接落版，而是由 outro() 接着同一个画面：
//   定格以后镜头从这个特写平稳地拉起到落版背景的正俯视（和镜 2 开头同一种拉法），画面一路压暗到落版的暗度，
//   三个词、牌、计数跟着淡出；定格的那一刻慢慢化进落版背景里稀疏的自发放电；片名在拉到位时浮出来。
import { COUNT_DELAY_S } from '../data/paper.ts';
import { easeInOut, easeOut, lerp, ramp, smooth } from '../core/ease.ts';
import { CARD_DIR, SITE_HALF, ZONES, ZONE_HALF, sitePos } from '../sim/layout.ts';
import { COLD, COLD_RATE } from '../sim/scenarios.ts';
import { INK } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { HERO, HERO2, TOP, mixKey, toCam, type CamKey } from './cams.ts';
import { OPENING, slowLabel, square, stimDraws } from './final.ts';
import { FADE_OUT, SHOT_FADE, type Shot } from './film-schedule.ts';
import { rhythmIcon } from './kit.ts';
import type { FilmEnv, FinalShot, SoundCue, WorldPlan } from './types.ts';

const D = COLD.stims[0]; // 开场发的那一张牌（时刻、区和牌面都从烘焙场景里读）
const { U_DEAL, U_COUNT, STIM_HOLD } = OPENING; // 和镜 1 同样的时刻：发牌 2.4 秒，计数柱 3.0 秒出现

// —— 时间：先照 ×1/8 走，然后匀减速停住 ——
// 停在“镜 1 的时钟”的哪一刻，是一帧一帧看着挑的：第二波回应刚在刺激位旁和读出区里亮起来（A 区数到 16），
// 而贴着镜头下沿的那个神经元还没有放电（它在时钟 5.714 秒放电，亮斑又大又近）。
// 前一次放电在 5.704 秒，所以这个数前后只有千分之五秒的余地；换了烘焙场景要重新挑（sound() 里有检查，场景一变就报错）
const U_HOLD = 5.709;
const HOLD_COUNT = 16, HOLD_GAP = 0.004; // 定格时 A 区的计数；定格时刻前后这么多时钟秒里不该有任何放电
const EASE = 2.0; // 从开始减速到停住用的影片秒数（M2-v1 是 1.0，刹得太急）
const U_SLOW = U_HOLD - EASE / 2, U_STOP = U_HOLD + EASE / 2;
/** 匀速走到 a，然后匀减速，在 b 停住。返回走过的路程（速度 1 的那一段里 = u） */
const glide = (u: number, a: number, b: number): number => { const x = ramp(u, a, b); return Math.min(u, a) + (b - a) * (x - (x * x) / 2); };
/** 镜头内的秒数 → “镜 1 的时钟”（×1/8 慢放里的影片秒）。停住以后不再变 */
const clock = (u: number): number => glide(u, U_SLOW, U_STOP);
/** clock 的反函数：时钟走到 c 的那一刻是镜头内的第几秒（只对 c ≤ U_HOLD 有意义） */
const unclock = (c: number): number => (c <= U_SLOW ? c : U_SLOW + EASE * (1 - Math.sqrt(Math.max(0, 1 - (2 * (c - U_SLOW)) / EASE))));

// —— 机位：和镜 1 一样从 HERO 缓缓推近，只是落点比 HERO2 再近一点、对着刺激位和读出区（定格要停好几秒，主体得够大）；
//    时间停住以后机位再滑一小会儿才停稳，之后整个画面不动 ——
const CAM_REST = U_STOP + 1.4;
const END: CamKey = { ...HERO2, tgt: [-1.03, 0, -0.04], viewH: 1.25 };
const camAt = (u: number) => mixKey(HERO, END, glide(u, U_SLOW, CAM_REST) / glide(CAM_REST, U_SLOW, CAM_REST));

// —— 三个词各自落下的时刻（时钟秒）——
const U_WHERE = U_DEAL + 0.4, U_MANY = U_COUNT + 0.55, U_RHYTHM = U_COUNT + 1.5;
const SIZE = 26; // 三个词的字号（见文件头）
const ICON_W = 190, ICON_SALT = 40; // 节律小图标的宽度；不规则那一行用哪一组随机齿（挑的：五根齿疏密高低都分得开）

/** 画面里的一枚标签：一道短横（和左上角章节标记里点亮的短横同一个样子）加中英两行；底下垫一块边缘羽化的深色，压在组织上也读得清。
 *  (x, y) 是第一行的基线；below、minW：这块底再往下、往宽多垫多少（标签下面还带小图标的时候用）；back：这块底有多深 */
function keyTag(e: FilmEnv, pair: readonly string[], x: number, y: number, a: number, align: 'left' | 'right' = 'left', below = 0, minW = 0, back = 0.15): void {
  if (a <= 0.003) return;
  const { sk } = e, sub = Math.max(20, Math.round(SIZE * 0.82));
  const w = sk.dual ? Math.max(sk.width(pair[0], { size: SIZE, weight: 500 }), sk.width(pair[1], { size: sub })) : sk.width(sk.one(pair), { size: SIZE, weight: 500 });
  const h = sk.dual ? SIZE + sub + 8 : SIZE, ww = Math.max(w, minW), x0 = align === 'left' ? x : x - ww;
  for (let i = 0; i < 4; i++) sk.rect(x0 - 8 - i * 7, y - SIZE - 22 - i * 7, ww + 16 + i * 14, h + 32 + below + i * 14, { fill: INK.void, a: a * back, r: 6 + i * 7 });
  sk.rect(align === 'left' ? x : x - 44, y - SIZE - 18, 44, 3, { fill: INK.white, a });
  sk.label(pair, x, y, { size: SIZE, align, a });
}

/** 字幕底下那层暗场（style.css 的 .scrim：340 像素高，底边 0.94、半高处 0.88、顶上 0）在某一行有多深 */
const scrimAt = (y: number): number => { const p = (1080 - y) / 340; return p < 0.5 ? 0.94 - 0.12 * p : Math.max(0, 0.88 * (2 - 2 * p)); };

/** 镜 13 的界面层。u 可以超过镜头长度（结尾那段拉起时还在画，时钟和机位都已停住，标注跟着主画面的相机走）；
 *  band：字幕暗场的补偿那一层留多少 */
function draw(u: number, sh: Shot, T: number, e: FilmEnv, A: number, band: number): void {
const { sk, ui } = e, c = clock(u), tau = c * COLD_RATE;
    ui.chapter(3, A); ui.sim(A);
    ui.slow(slowLabel(COLD_RATE), A * (1 - smooth(ramp(u, U_SLOW, U_SLOW + 0.5))));

    // —— 牌、刺激位、引线：和镜 1 逐项相同（位置、时刻、画法）——
    const [sx, sz] = sitePos(D.zone, D.card), site = square(e, sx, sz, SITE_HALF), d = CARD_DIR[D.card], zn = ZONES[D.zone];
    const tx = site[1][0] + 150, ty = site[1][1] - 150; // 牌停下来的位置（牌心）
    const s1 = A * smooth(ramp(c, 1.4, 1.6));
    if (s1 > 0) {
      const k = easeOut(ramp(c, 1.4, 2.25));
      const cx = lerp(tx + 380, tx, k), cy = lerp(ty - 40, ty, k);
      ui.card(0, { x: cx, y: cy, value: D.card, alpha: s1, scale: 1 });
      ui.site(0, site, [e.project(zn.x + d[0] * ZONE_HALF, 0, zn.z + d[1] * ZONE_HALF), e.project(sx - d[0] * SITE_HALF, 0, sz - d[1] * SITE_HALF)],
        smooth(ramp(c, 1.8, 2.2)) * s1, c >= U_DEAL);
      ui.leader(0, cx - 50, cy + 70, site[1][0], site[1][1], smooth(ramp(c, 2.1, 2.38)), s1 * (c >= 2.1 ? 1 : 0));
    }
    // —— 读出区和计数柱：同镜 1，发牌后 0.1 秒起数 ——
    const zone = square(e, zn.x, zn.z, ZONE_HALF), aCount = smooth(ramp(c, U_COUNT, U_COUNT + 0.3));
    if (aCount > 0) {
      const t0 = D.t + COUNT_DELAY_S;
      ui.zone(D.zone, zone, A * aCount);
      ui.count(zone[3][0], zone[3][1], tau >= t0 ? e.src.cold.count(e.zoneMask[D.zone], t0, tau) : 0, 40, A * aCount);
    }

    // —— 三个词 ——
    // 位置：刺激位的左上方，一根引线指到刺激位的角上（和右上方那张牌的引线成对）
    const aW = smooth(ramp(c, U_WHERE, U_WHERE + 0.35));
    const wx = site[0][0] - 92, wy = site[0][1] - 84;
    keyTag(e, STR.chapters[0], wx, wy, aW, 'right');
    // 引线的粗细、颜色照着牌的那根（ui.leader：白、1.25 像素、七成不透明），但画在画布上：
    // 试过用 ui.leader 的第二根线，同一帧在“前一帧渲染的是谁”不同时会差出十几个像素（线上几点、计数柱的上沿）；画布每帧整张重画，没有这个问题
    const lx = wx + 14, ly = wy + (sk.dual ? 24 : 10), lp = smooth(ramp(c, U_WHERE, U_WHERE + 0.3));
    sk.line(lx, ly, lerp(lx, site[0][0], lp), lerp(ly, site[0][1], lp), { stroke: INK.white, lw: 1.25, a: 0.7 * aW });
    // 数量：计数的上方，和计数右对齐。计数柱左边每 45 像素一道刻度（ui.ts）：字的基线不能和刻度齐平，
    // 不然刻度贴在“How many”后面读成一个破折号。双语版两行都放在 135 那道刻度上面，单语版那一行夹在 90 和 135 两道中间
    const aM = smooth(ramp(c, U_MANY, U_MANY + 0.35)), yb = zone[3][1];
    keyTag(e, STR.chapters[1], zone[3][0] - 44, yb - (sk.dual ? 181 : 106), aM, 'right');
    // 节律：牌的右边、计算机那一侧，自己站着，不连到画面里的东西（见文件头）。
    // 短横比牌的上沿低 44 像素：再高，芯片的远边和组织的轮廓线就从“节律”两个字上穿过去
    const aR = smooth(ramp(c, U_RHYTHM, U_RHYTHM + 0.35));
    const rx = tx + 50 + 64, ry = ty - 70 + 44 + SIZE + 18, iy = ry + (sk.dual ? 76 : 46);
    keyTag(e, STR.chapters[2], rx, ry, aR, 'left', iy + 52 - (ry + (sk.dual ? 39 : 10)), ICON_W, 0.1); // 深底往下垫到第二行梳齿底下
    rhythmIcon(sk, rx, iy, ICON_W, 44, true, aR);
    rhythmIcon(sk, rx, iy + 44, ICON_W, 30, false, aR, ICON_SALT);

    // —— 字幕的暗场留到画面淡出（结尾那段拉起时 band 从 1 退到 0，跟着画面一起暗下去）——
    // 字幕比画面早 0.25 秒开始淡出，暗场跟着撤；别的镜头画面在动看不出来，这里画面是定住的，下三分之一会在淡出之前先亮一下。
    // 在画布上（暗场的下面）补一层同色的暗：补多少正好让“字幕暗场 × 这一层”等于暗场全开时，画面就和定格时一样，然后整个淡出到黑。
    // 这一层不乘镜头的淡出（暂时把 sk.ga 设回 1）：画面本身已经在淡，再乘一遍暗场就薄了，下沿照样会亮
    const cue = sh.cues[sh.cues.length - 1], k = smooth(ramp(T, cue.out - FADE_OUT, cue.out)); // 字幕淡出了多少（和 animatic.ts 里给字幕的淡出同一个算法）
    if (k > 0) {
      const ga = sk.ga, cap = 1 - k;
      sk.ga = 1;
      for (let y = 740; y < 1080; y += 2) { const g = scrimAt(y + 1); sk.rect(0, y, 1920, 2, { fill: INK.void, a: band * (1 - (1 - g) / (1 - cap * g)) }); }
      sk.ga = ga;
    }
}

export function shot13(shot: (key: string) => Shot): Record<string, FinalShot> {
  const sh0 = shot('code'), len = sh0.t1 - sh0.t0;
  if (U_HOLD * COLD_RATE > COLD.duration) throw new Error('cold scenario is shorter than shot 13 needs');
  // 机位要在镜头结束前停稳，并且再停 SHOT_FADE 秒，定格才看得出真的停过：全片里拉起从停稳的 END 出发，没停稳就会跳一下；
  // 定妆样片和灰模里镜头照旧淡到黑场，没停稳就是边动边黑（film-schedule.ts 里这一镜的 min 就是照这个定的）
  if (len - SHOT_FADE < CAM_REST) throw new Error(`shot 13 is ${len.toFixed(2)} s long; it needs ${(CAM_REST + SHOT_FADE).toFixed(2)} s for the freeze to settle (raise its min in film-schedule.ts)`);
  return {
    code: {
      world(u, _sh, _T, e, A) {
        // 刺激照镜 1 画：一次 0.02 秒的脉冲，亮起、扩开、暗下去，不留下任何常亮的青色
        const tau = clock(u) * COLD_RATE;
        return { passes: [{ cam: toCam(camAt(u)), layers: [{ key: 'cold', tau, rate: COLD_RATE }], stims: stimDraws(e, 'cold', tau, COLD_RATE), stimHold: STIM_HOLD }], gain: 1, fade: A };
      },

      ui: (u, sh, T, e, A) => draw(u, sh, T, e, A, 1),

      sound(sh, e): SoundCue[] {
        const { st, sn } = e.raw.cold, mask = e.zoneMask[D.zone], out: SoundCue[] = [];
        // 定格那一刻是看着画面挑的（U_HOLD）：烘焙场景一变，计数或者前后最近的放电就对不上，在这里报错，提醒重新挑
        let held = 0, near = Infinity;
        for (let i = 0; i < st.length; i++) {
          near = Math.min(near, Math.abs(st[i] / COLD_RATE - U_HOLD));
          if (st[i] >= D.t + COUNT_DELAY_S && st[i] < U_HOLD * COLD_RATE && mask[sn[i]]) held++;
        }
        if (held !== HOLD_COUNT || near < HOLD_GAP) throw new Error(`shot 13: the freeze at clock ${U_HOLD} s now shows count ${held} with a spike ${near.toFixed(4)} s away; the cold scenario changed, re-pick U_HOLD by eye`);
        // 计数的滴答：和镜 1 同一种声音。读出区里的每一次放电，从发牌后 0.1 秒起，数到一次点一下；时间停住以后不再有
        for (let i = 0; i < st.length && st[i] < U_HOLD * COLD_RATE; i++) {
          if (st[i] < D.t + COUNT_DELAY_S || !mask[sn[i]]) continue;
          const c = st[i] / COLD_RATE, k = smooth(ramp(c, U_COUNT, U_COUNT + 0.3));
          if (k > 1 / 50) out.push({ t: sh.t0 + unclock(c) + 0.012, kind: 'tick', amp: 0.1 * k, at: [e.L.pos[sn[i] * 3], e.L.pos[sn[i] * 3 + 2]] });
        }
        return out;
      },
    },
  };
}

// —— 全片结尾：从镜 13 的定格一路拉到落版（见文件头）——
/** 镜头拉起用的秒数（和镜 2 开头从斜俯视拉到正俯视的 2.4 秒相近，稍长一点，收得更缓） */
export const OUTRO_PULL = 2.8;
/** 落版背景的亮度（和 final.ts 的 endWorld 同一个数） */
const END_GAIN = 0.05;

/** 结尾那段：t0 是镜 13 结束、拉起开始的时刻；片名在 t0 + lead 开始浮出（animatic.ts 照旧画落版，这里只管它后面的世界和镜 13 留下的东西）。
 *  world 一直用到片尾，所以落版背后的画面和拉起这段是同一个镜头，没有接缝 */
export function outro(sh13: Shot, lead: number): { world(T: number, e: FilmEnv): WorldPlan; ui(T: number, e: FilmEnv): void } {
  const len = sh13.t1 - sh13.t0, tauHold = clock(len) * COLD_RATE;
  if (Math.abs(clock(len) - U_HOLD) > 1e-9) throw new Error('shot 13 ends before its freeze has settled');
  if (lead > OUTRO_PULL) throw new Error('the title would appear after the pull has finished');
  return {
    world(T, e) {
      const v = T - sh13.t1;
      // 机位：镜 13 停住的那个特写 → 落版背景的正俯视
      const cam = mixKey(END, TOP, easeInOut(ramp(v, 0, OUTRO_PULL)));
      // 亮度按比例往下走（每一段时间暗同样多倍，看起来是匀速变暗），到片名浮出前已经是落版的暗度
      const gain = Math.pow(END_GAIN, smooth(ramp(v, 0.2, lead + 0.4)));
      // 定格的那一刻（镜 1 那段模拟停住的一瞬）慢慢化进落版背景的自发放电。落版背景从这里开始计时，后面一直接着放
      const mixIn = smooth(ramp(v, 0.6, lead + 0.2));
      const k = 1 - mixIn;
      return {
        passes: [{
          cam: toCam(cam),
          layers: [{ key: 'cold', tau: tauHold, rate: COLD_RATE, k, pulseK: true }, { key: 'idle', tau: v * COLD_RATE, rate: COLD_RATE, pulses: false, k: mixIn }],
          stims: stimDraws(e, 'cold', tauHold, COLD_RATE).map((s) => ({ ...s, amp: s.amp * k })), stimHold: STIM_HOLD,
        }],
        gain, fade: 1,
      };
    },
    ui(T, e) {
      const v = T - sh13.t1, { sk, ui } = e;
      // 镜 13 留下的牌、刺激位、读出区、计数和三个词，跟着镜头拉走，同时淡出（0.9 秒）；
      // 字幕暗场的补偿那一层慢一些（到片名浮出时退完），跟着画面一起暗下去。两者都退完以前一直要调 draw()：
      // 只在 a > 0 时调的话，补偿层会在 0.9 秒那一帧突然没了，下三分之一亮一下（M2-v2 审查）
      const a = 1 - smooth(ramp(v, 0, 0.9)), band = 1 - smooth(ramp(v, 0.3, lead));
      if (a > 0 || band > 0) { sk.ga = a; draw(len, sh13, T, e, a, band); sk.ga = 1; }
      // 模拟角标全程满着（红线 4：模拟画面都要带角标）。落版开始的那一帧，animatic.ts 把同一个角标原地换成“背景放电为示意模拟”。
      // 一个角标只有一个元素，两段文字交叉淡入淡出一定会经过“看不见”，所以不淡、原地换字
      ui.sim(1);
    },
  };
}
