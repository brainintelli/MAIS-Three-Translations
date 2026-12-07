// 镜 4（成片质量）：开局之前的测绘，然后交代读出区和刺激位落在哪。
//
// 机位：仪器俯视（TOP，镜 2 结尾的那个取景），整镜不动。
//
// 前半（s04a）：世界放 MAP_FINAL，慢放 ×1/40。一次测绘用的刺激（青色；不是发牌）。
//   紧挨着它的一小群细胞几乎同时放电 = 先放电；之后几秒里（慢放后的时间），周围的细胞才一个一个第一次放电 = 后响应。
//   ×1/40 时一次放电一闪就过，所以刺激之后放过电的细胞各留一道琥珀色细环，先后顺序才留得住：
//   一道环 = 这一个细胞在刺激之后放过电。先放电的是实线环，后响应的是虚线环（线宽、亮度和实线环一样，只差虚实）；
//   哪个细胞算哪一批，逐个按它在烘焙记录里第一次放电的时刻定，不是按离刺激点多远画的。
//   刺激点上一直留着的东西：四个白角（落点）、一圈很淡的白色实线圆（这次测绘看的范围：圈里刺激之后放过电的细胞都留环，圈外不留）、
//   青色核心暗下去以后原处留下的一个不发光的青色小方块（= 这里给过一次刺激；和图例里的那一格是同一个记号）。
//   白圆只表示范围，不表示先后：先后只由每个细胞自己的环来表示（实线 / 虚线只有这一个意思）。
//   右边三条标注从上到下就是时间顺序，每条带一格图例，各用一根细线指到画面上的同一种记号：
//   第一条穿过细环之间最宽的那条缝落到青色小方块上；后两条各落到离自己最近的一道实线环 / 虚线环上。
//   不写毫秒数：模型里的延迟是示意的，和论文的分界值对不上，写出来反而像数据。
//
// 后半（s04b）：前半的标注、细环、青色小方块连同那一段放电一起淡出，画面上不再有任何东西标着测绘过的那一片。
//   世界换成 MAP_IDLE：没有刺激的一段自发放电，慢放 ×1/8（右下角的倍率跟着换）。两段记录不叠着放：前一段和它的倍率
//   一起淡到零，后一段从它的第 0 秒放起。为什么换，见 scenarios.ts 里 MAP_IDLE 的注释。三个读出区和 12 个刺激位原地淡入。
//   **不演“怎么选出来的”**：没有箭头，没有任何东西从那张先后图移向这些框，框也不滑动、不缩放；
//   先后图也不留在画面上（留着的话，框落在别处，看上去就成了“测绘的那一片没被选中”，同样是在替作者回答）。
//   怎么从先后图选出这些点，本片不作表述，所以字幕只说“落在活跃的区域”，
//   测绘点也故意放在离所有读出区和刺激位都远的地方（见 scenarios.ts 里 MAP 的注释）。保持这样。
import { easeOut, fade, ramp, smooth } from '../core/ease.ts';
import { COLS, PITCH, ROWS, SITE_HALF, ZONES, ZONE_HALF, sitePos } from '../sim/layout.ts';
import { P } from '../sim/model.ts';
import { MAP_FINAL, MAP_IDLE, MAP_IDLE_PIN, MAP_IDLE_RATE, MAP_RATE } from '../sim/scenarios.ts';
import { INK, type Sketch } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { TOP, toCam } from './cams.ts';
import { slowLabel, stimDraws } from './final.ts';
import type { Shot } from './film-schedule.ts';
import { sites, tag, zones } from './kit.ts';
import type { FilmEnv, FinalShot, Layer } from './types.ts';

const K = STR.sk;
const SC = MAP_FINAL.id, STIM = MAP_FINAL.stims[0];
const U_STIM = STIM.t / MAP_RATE;      // 测绘刺激在镜头里的时刻：第 2.4 秒
const HOLD = 0.3;                      // 青色核心亮这么久（影片秒）。测绘刺激多长论文没有给，示意：短到琥珀色的回应明显落在它后面
const R_PATCH = 0.37;                  // 这次测绘看的范围（毫米）：细环只画在这个范围里
/** 世界里亮起来的那一个电极的中心（world.ts：离刺激点最近的一格最亮）。青色小方块和四个白角都对着它 */
const SPOT_X = (Math.floor(STIM.x / PITCH + COLS / 2) + 0.5 - COLS / 2) * PITCH;
const SPOT_Z = (Math.floor(STIM.z / PITCH + ROWS / 2) + 0.5 - ROWS / 2) * PITCH;
const MARK = 12;                       // 青色小方块的边长（像素），画面上的和图例里的一样大
const RING_PAD = 4.5;                  // 细环比细胞本身大出这么多（像素）

// —— 时间（镜头内的秒数；后半的时刻从 sh.parts[1] 起算）——
const U_NOTE = 1.9;                    // 落点、范围和“一次测绘用的刺激”出现，紧接着就是刺激。不能再早：第 1.0 秒和第 1.57 秒刺激点附近各有一次自发放电（一次在范围里，一次在范围下面不远），
                                       // 等它们暗下去再把视线引过来，免得看成“刺激之前就有细胞先亮了”。标注晚到不要紧：青色小方块和这一条标注之后一直留着
const U_FIRST = U_STIM + 0.95;         // “先放电”出现：第一批刚放完
const U_LATER = U_STIM + 1.95;         // “后响应”出现
const OUT = 0.5;                       // 前半的东西在后半开始前这么久起淡出
const SWAP = 0.2;                      // 前一段放电和 ×1/40 在后半开始前这么久就淡到零，剩下这一小会儿留给 ×1/8 淡入：后一段的第一次放电出现时，它的倍率已经在画面上
const TAIL = 0.5;                      // 前一段记录淡到零以后，这一层再留这么久：沿突起跑的脉冲不跟 k 走，让它自己衰减完，不在换段的那一帧消失

interface Mark { x: number; y: number; r: number; u: number; first: boolean } // 画面坐标；r 是细环落定后的半径
interface Plan { marks: Mark[]; gap: [number, number]; knee: number; toFirst?: Mark; toLater?: Mark }

export function shot4(shot: (key: string) => Shot): Record<string, FinalShot> {
  const sh = shot('map'), LEN = sh.t1 - sh.t0, P2 = sh.parts[1] - sh.t0;
  if ((P2 + TAIL) * MAP_RATE > MAP_FINAL.duration) throw new Error('mapFinal scenario is shorter than the first half of shot 4');
  if ((LEN - P2) * MAP_IDLE_RATE > MAP_IDLE.duration) throw new Error('mapIdle scenario is shorter than the second half of shot 4');
  if (P2 < U_LATER + 2.5) throw new Error('shot 4: the first caption ends before the later responses have had time to show');
  /** 后半那一段是按 scenarios.ts 里 MAP_IDLE 注释的①–⑤挑的种子。模型、布局、烘焙或镜头长度一变，同一个种子放出来的就不是挑中的那一段了，
   *  画面不会报错，只会悄悄变成没挑过的一次。所以第一帧把镜头用到的这一段重数一遍，和挑的时候记下的数对不上就报错 */
  let pinned = false;
  const pin = (e: FilmEnv) => {
    if (pinned) return;
    const { st, sn } = e.raw[MAP_IDLE.id], end = (LEN - P2) * MAP_IDLE_RATE, z = e.zoneMask.map(() => 0);
    let patch = 0, all = 0;
    for (let i = 0; i < st.length && st[i] < end; i++) {
      const n = sn[i];
      all++;
      e.zoneMask.forEach((m, zi) => { if (m[n]) z[zi]++; });
      if (Math.hypot(e.L.pos[n * 3] - STIM.x, e.L.pos[n * 3 + 2] - STIM.z) <= R_PATCH) patch++; // 挑种子时也是 <=
    }
    const got = [...z, patch, all].join(' / '), want = [...MAP_IDLE_PIN.zones, MAP_IDLE_PIN.patch, MAP_IDLE_PIN.all].join(' / ');
    if (got !== want) throw new Error(`shot 4: mapIdle changed (zones A / B / C, mapped patch, all = ${got}; picked ${want}); re-run the seed search in scenarios.ts (conditions 1-5)`);
    pinned = true;
  };
  const U_FREEZE = P2 - OUT - 0.35;    // 这之后放电的细胞不再留环：新的环要在标注开始淡出之前就落定

  /** 前半右边一列三条标注各自的中线（cy 是刺激点在画面上的高度） */
  const ROW = (cy: number) => [cy - 112, cy - 8, cy + 96];

  /** 细环和三根引线落在哪。只取决于烘焙数据和这个固定机位，算一次（首次画这一镜时算，不是建片时：建片时还拿不到烘焙数据） */
  let memo: Plan | null = null;
  const plan = (e: FilmEnv, px: number, lx: number): Plan => {
    if (memo) return memo;
    const { st, sn } = e.raw[SC], L = e.L, t = new Float64Array(L.n).fill(Infinity);
    for (let i = 0; i < st.length; i++) if (st[i] >= STIM.t && st[i] < t[sn[i]]) t[sn[i]] = st[i];
    const marks: Mark[] = [];
    for (let i = 0; i < L.n; i++) {
      const wx = L.pos[i * 3], wz = L.pos[i * 3 + 2], u = t[i] / MAP_RATE;
      if (Math.hypot(wx - STIM.x, wz - STIM.z) > R_PATCH || u > U_FREEZE) continue;
      const [x, y] = e.project(wx, L.pos[i * 3 + 1], wz);
      // 先放电：刺激直接带动的那一批，都在“放电率升高”开始之前（model.ts 的 boostDelay）；之后才第一次放电的算后响应
      marks.push({ x, y, r: L.rad[i] * px + RING_PAD, u, first: t[i] - STIM.t < P.boostDelay });
    }
    const [mx, my] = e.project(SPOT_X, 0, SPOT_Z), rows = ROW(e.project(STIM.x, 0, STIM.z)[1]);
    // 第一条引线：先水平走到刺激点上方，再斜着落到青色小方块上。斜的那一段取“离所有细环最远”的方向（细环之间最宽的那条缝）
    const far = (ax: number, ay: number, bx: number, by: number): number => {
      let m = Infinity;
      for (const k of marks) {
        const vx = bx - ax, vy = by - ay, w = Math.max(0, Math.min(1, ((k.x - ax) * vx + (k.y - ay) * vy) / (vx * vx + vy * vy)));
        m = Math.min(m, Math.hypot(k.x - ax - w * vx, k.y - ay - w * vy) - k.r);
      }
      return m;
    };
    let gap: [number, number] = [0, -1], knee = mx, best = -Infinity;
    for (let deg = -150; deg <= -30; deg++) {
      const c = Math.cos((deg * Math.PI) / 180), s = Math.sin((deg * Math.PI) / 180), len = (rows[0] - my) / s, kx = mx + c * len;
      if (kx > lx - 40) continue; // 拐点要留在图例的左边
      const m = far(mx + c * MARK, my + s * MARK, kx, rows[0]);
      if (m > best) { best = m; gap = [c, s]; knee = kx; }
    }
    // 后两条引线：各指到离自己最近的那一道环
    const near = (first: boolean, y: number) => marks.filter((k) => k.first === first).sort((a, b) => Math.hypot(a.x - lx, a.y - y) - Math.hypot(b.x - lx, b.y - y))[0];
    return (memo = { marks, gap, knee, toFirst: near(true, rows[1]), toLater: near(false, rows[2]) });
  };

  return {
    map: {
      world(u, _sh, _T, e, A) {
        pin(e); // 后半用的那一段变了的话，这一镜的第一帧就报错
        const layers: Layer[] = [];
        // 前一段：测绘。后半开始之前淡到零（和它的倍率一起；标注稍晚一点退完）
        if (u < P2 + TAIL) layers.push({ key: SC, tau: u * MAP_RATE, rate: MAP_RATE, k: 1 - smooth(ramp(u, P2 - OUT, P2 - SWAP)) });
        // 后一段：没有刺激的自发放电，从它的第 0 秒放起，所以开头没有“放到一半”的东西，不用淡入
        if (u >= P2) layers.push({ key: MAP_IDLE.id, tau: (u - P2) * MAP_IDLE_RATE, rate: MAP_IDLE_RATE });
        return { passes: [{ cam: toCam(TOP), layers, stims: stimDraws(e, SC, u * MAP_RATE, MAP_RATE), stimHold: HOLD }], gain: 1, fade: A };
      },

      ui(u, _sh, _T, e, A) {
        const { sk, ui } = e;
        const out1 = 1 - smooth(ramp(u, P2 - OUT, P2)); // 前半的东西一起退场
        ui.sim(A);
        // 倍率跟着正在放的那一段记录走：×1/40 和前一段放电一起淡到零，×1/8 赶在后一段开始之前淡入
        if (u < P2 - SWAP) ui.slow(slowLabel(MAP_RATE), A * (1 - smooth(ramp(u, P2 - OUT, P2 - SWAP))));
        else ui.slow(slowLabel(MAP_IDLE_RATE), A * smooth(ramp(u, P2 - SWAP, P2 + 0.05)));

        const px = e.project(1, 0, 0)[0] - e.project(0, 0, 0)[0]; // 这个机位下每毫米多少参考像素
        const [cx, cy] = e.project(STIM.x, 0, STIM.z), [mx, my] = e.project(SPOT_X, 0, SPOT_Z), r2 = R_PATCH * px;
        const x0 = Math.round(cx + r2 + 58), lx = x0 - 10 - KEY_W - 6, rows = ROW(cy);
        const pl = plan(e, px, lx);
        const aN = fade(u, U_NOTE, U_NOTE + 0.3, P2 - OUT, P2);
        const aF = smooth(ramp(u, U_FIRST, U_FIRST + 0.4)) * out1, aL = smooth(ramp(u, U_LATER, U_LATER + 0.4)) * out1;

        // —— 这次测绘看的范围：很淡的白色实线圆，和落点一起出现（在刺激之前），只表示范围 ——
        sk.circle(cx, cy, r2, { stroke: INK.white, lw: 1, a: aN * 0.3 });

        // —— 细环：一道环 = 一个在刺激之后放过电的细胞。和标注一起退场，后半不留 ——
        for (const m of pl.marks) {
          if (u < m.u) continue;
          const grow = 6 * (1 - easeOut(ramp(u, m.u, m.u + 0.5))); // 从外面收到细胞上
          ring(sk, m.x, m.y, m.r + grow, m.first, smooth(ramp(u, m.u + 0.05, m.u + 0.3)) * out1);
        }

        // —— 落点：四个白角（不是刺激位那种小方框：这不是牌局的 12 个刺激位之一），整个前半都在 ——
        corners(sk, mx, my, 3.5 * PITCH * px, aN * 0.85);
        // 青色核心暗下去以后，原处留一个不发光的青色小方块：这里给过一次刺激（一个记号 = 一次脉冲）。垫一圈深色，压在细环上也分得开
        const aM = smooth(ramp(u, U_STIM + HOLD, U_STIM + HOLD + 0.5)) * out1;
        sk.rect(mx - MARK / 2 - 1.5, my - MARK / 2 - 1.5, MARK + 3, MARK + 3, { fill: INK.void, a: aM * 0.85 });
        sk.rect(mx - MARK / 2, my - MARK / 2, MARK, MARK, { fill: INK.cyan, a: aM });

        // —— 标注：右边一列，从上到下就是时间的先后。每条前面一格图例，和画面上的记号一个样 ——
        const lead = { stroke: INK.white, lw: 1.25 };
        sk.poly([[lx, rows[0]], [pl.knee, rows[0]], [mx + pl.gap[0] * (MARK / 2 + 5), my + pl.gap[1] * (MARK / 2 + 5)]], { ...lead, a: aN * 0.7 }, false);
        callout(sk, K.mapStim, x0, rows[0], aN, 'stim');
        if (pl.toFirst) leader(sk, lx, rows[1], pl.toFirst, aF * 0.7);
        callout(sk, K.first, x0, rows[1], aF, 'first');
        // “后响应”的引线等它指的那道环落定了再出现（那个细胞放电在标注出现之后）
        if (pl.toLater) leader(sk, lx, rows[2], pl.toLater, aL * 0.7 * smooth(ramp(u, pl.toLater.u + 0.1, pl.toLater.u + 0.4)));
        callout(sk, K.later, x0, rows[2], aL, 'later');

        // —— 后半：读出区和刺激位原地淡入，只有透明度在变 ——
        const u2 = u - P2;
        const aZ = (zi: number) => A * smooth(ramp(u2, 0.3 + zi * 0.12, 0.8 + zi * 0.12));
        const aS = A * smooth(ramp(u2, 1.1, 1.6));
        zones(e, aZ);
        sites(e, aS);
        // 两条标注都写在 A 区旁边（下一镜就从 A 区开始），排成一列，各用一小段水平细线指到自己说的框；不压在读出区里面的细胞上
        const zx = e.project(ZONES[0].x + ZONE_HALF, 0, 0)[0], zy = e.project(0, 0, ZONES[0].z - ZONE_HALF)[1];
        const [wx, wz] = sitePos(0, 4), [sx, sy] = e.project(wx, 0, wz), hw = SITE_HALF * px;
        const l1 = zx + 6 + 30, tx = l1 + 14 + 10; // 细线离框 6 像素，“读出区”那一根长 30；标注的底离细线 14（tag 的底比文字左边多出 10）
        const aT1 = smooth(ramp(u2, 0.5, 0.9)), aT2 = smooth(ramp(u2, 1.3, 1.7)), zm = zy + tagH(sk) / 2; // “读出区”的底和 A 区的上边齐平
        sk.line(zx + 6, zm, l1, zm, { ...lead, a: aT1 * 0.7 });
        tag(sk, K.zone, tx, mid(sk, zm), aT1);
        sk.line(sx + hw + 6, sy, l1, sy, { ...lead, a: aT2 * 0.7 });
        tag(sk, K.site, tx, mid(sk, sy), aT2);
      },
    },
  };
}

// —— 带底标注的尺寸。照 kit.ts 的 tag 抄的（字号 24 / 20；底从第一行基线上方 SIZE + 6 起，左边多出 10，高度如下）：
//    改了那里要回来改这里。kit.ts 不归这一镜改，所以没法让 tag 自己把底的位置告诉调用的地方 ——
const SIZE = 24, SUB = 20, KEY_W = 36; // KEY_W：图例格的宽
const tagH = (sk: Sketch): number => (sk.dual ? SIZE + SUB + 8 : SIZE) + 18;
/** 带底标注要以 cy 为中线时，第一行的基线该写在哪 */
const mid = (sk: Sketch, cy: number): number => cy + SIZE + 6 - tagH(sk) / 2;

/** 一个细胞放过电的记号：先放电 = 实线环；后响应 = 虚线环。两种环线宽、亮度一样，只差虚实
 *  （M2 审查 story-5：原来虚线环细一档、淡一档，墨只有实线环的三分之一，字幕说的“谁后响应”反倒是画面上最弱的东西）。
 *  画面上的和图例里的用同一个画法 */
function ring(sk: Sketch, x: number, y: number, r: number, first: boolean, a: number): void {
  sk.circle(x, y, r, first ? { stroke: INK.amber, lw: 2, a } : { stroke: INK.amber, lw: 2, dash: [5, 3], a });
}

/** 带底的标注，左边带一格图例。(x, yMid) 是文字左边、中线 */
function callout(sk: Sketch, pair: readonly string[], x: number, yMid: number, a: number, key: 'stim' | 'first' | 'later'): void {
  if (a <= 0.003) return;
  // 图例格和 tag 的底接在一起：同样的底色、同样的高
  const h = tagH(sk), xl = x - 10 - KEY_W, kx = xl + KEY_W / 2 + 3;
  sk.rect(xl, yMid - h / 2, KEY_W, h, { fill: INK.void, a: a * 0.8 });
  if (key === 'stim') sk.rect(kx - MARK / 2, yMid - MARK / 2, MARK, MARK, { fill: INK.cyan, a });
  else ring(sk, kx, yMid, 9.5, key === 'first', a);
  tag(sk, pair, x, mid(sk, yMid), a);
}

/** 从 (x, y) 到一道细环的引线：停在环外 4 像素 */
function leader(sk: Sketch, x: number, y: number, m: Mark, a: number): void {
  const d = Math.hypot(m.x - x, m.y - y), k = (d - m.r - 4) / d;
  sk.line(x, y, x + (m.x - x) * k, y + (m.y - y) * k, { stroke: INK.white, lw: 1.25, a });
}

/** 落点标记：一个正方形的四个角 */
function corners(sk: Sketch, cx: number, cy: number, half: number, a: number): void {
  const arm = half * 0.42;
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = cx + sx * half, y = cy + sy * half;
    sk.poly([[x - sx * arm, y], [x, y], [x, y - sy * arm]], { stroke: INK.white, lw: 1.5, a }, false);
  }
}
