// 镜 5–6（成片质量）：发牌（位置）和出牌（数量）。两镜是一个连续的长镜头，交界处不淡出：
// 同一段示意数据（场景 play，慢放 ×1/6）从镜 5 开头一直放到镜 6 结尾，机位、白框、牌都接着画。
//
// 镜 5（位置）
//   近景正俯视 A 区和它的四个刺激位（比全景大一半；视野边缘压暗一些，旁边 B 区的自发放电不抢眼）。
//   从镜 4 经黑场进来（换章），一淡入就在推近：从近景的 0.8 倍推到近景，以 A 区为中心（A 区在画面上不动），第 1 秒停稳。
//   四张牌滑到上、左、右、下四个刺激位旁边（牌面小地图上各涂实自己那一处）；牌跟着刺激位走，推近的同时滑进来，最后一张落定前镜头已经停稳。
//   “4”那张描粗、另外三张退后，标注“电脉冲打在这一处 = 这张牌”这时就出来，一直留到镜头拉开才退场（要读得完）。
//   “4”牌面上的小地图离开牌面、放大，落在真实的读出区和四个刺激位上，和白框重合：涂实的那一格平着滑出牌面，正好盖住上方的刺激位。
//   涂实的那一格越放大越薄：牌面大小时是实的，落到真实的刺激位上只剩一层薄白，底下的细胞和随后的青色刺激透得出来。
//   这一格随即化成一次青色刺激（就是模拟里发的那张 4），周围的组织以琥珀色回应。
//   四张示范的牌和标注退场，拉开到整片芯片，A、B、C 各滑来一张牌（这一轮发的三张），三处同时发牌。
// 镜 6（数量）
//   计数窗打开：三根计数柱和右上角的白色括号（计数窗的进度）落下；第一根柱子的数字后面写一次单位“次放电”。
//   计数窗里读出区内的每一次放电都化成一根短竖线，从放电的细胞飞进本区的计数柱：离开细胞时是琥珀色（组织的放电），
//   半路变成白色（计算机记下的一次），落进去柱子才长一格、数字才加一，同时点一下（和镜 1–2 的计数同一种声音，声像在那一区的柱子上）。
//   计数窗一关，短线不再出现（组织照样放电，只是不再计入）；最后几根赶在关窗时落定，括号里的线走满，三个数就不再动。
//   放电最多的区留亮、白框描粗，另外两区压暗；它那张牌升进读出区，标注“打出”。这一镜不出现对错（镜 7 才比）。
//
// 近景的四张牌画在画布上（kit 的 card）；全景的三张用界面层的牌（镜 1 那张，一共正好三张），它压在白框上面，升进读出区时不被白框划过。
//
// 数字全部是实数：每根短线对应烘焙数据里的一次放电，柱高和数字是已经落进柱子的短线条数，最后停在 roundResult() 的结果上
// （短线的总数和 roundResult() 对不对得上，在第一次用到短线表时核对一次：烘焙数据到放片时才有，建片时查不了）。
// 这一轮是挑出来的（B 区放电最多，而最大的牌在 A 区），这里不改场景、不改种子，也不让任何东西因为结果而变。
import { FACTS } from '../data/paper.ts';
import { easeInOut, easeOut, fade, lerp, ramp, smooth } from '../core/ease.ts';
import { CARD_DIR, PITCH, SITE_HALF, SITE_OFFSET, ZONES, ZONE_HALF, sitePos } from '../sim/layout.ts';
import { PLAY_RATE } from '../sim/scenarios.ts';
import { INK, type Pt, type Sketch } from '../ui/sketch.ts';
import { STR } from '../ui/strings.ts';
import { TOP, mixKey, toCam, type CamKey } from './cams.ts';
import { slowLabel, square, stimDraws } from './final.ts';
import { SHOT_FADE, type Shot } from './film-schedule.ts';
import { ROUND, card, countBar, roundResult, sites, tag, zones } from './kit.ts';
import type { FilmEnv, FinalShot, SoundCue, WorldPlan } from './types.ts';

const K = STR.sk;
const STIM_HOLD = Number(FACTS.dealS.value) / PLAY_RATE; // 发牌刺激的时长按慢放倍率换成影片秒（和镜 1 同一个算法）

// —— 机位：都是正俯视 ——
const PXN = 12, MMN = PXN / PITCH; // 近景：一个电极间距 = 12 个参考像素（全景是 8）。再大，上面放不下“4”那张牌，下面的刺激位就压进字幕
const AX = 1000, AY = 436; // 近景里 A 区中心落在画面上的位置：读出区、四个刺激位、四张牌和标注合起来大致居中，B 区只在右边缘露一条
/** 近景的 s 倍（一个电极间距 = 12·s 个参考像素），A 区中心始终落在 (AX, AY)：s 从小到 1 就是对着 A 区推近，A 区在画面上不动 */
const nearAt = (s: number): CamKey => {
  const mm = MMN * s;
  return { tgt: [ZONES[0].x + (960 - AX) / mm, 0, ZONES[0].z + (540 - AY) / mm], az: 0, el: 90, fov: 14, viewH: (1080 / (PXN * s)) * PITCH, aperture: 0 };
};
const NEAR = nearAt(1);
// 镜 5 开头的推近（分镜“推近 A 区和四个刺激位”）：从近景的 PUSH_FROM 倍推到近景，PUSH 秒停稳。
// 镜 4 → 5 照旧经过黑场（换章），推近从黑场里就开始，淡入完成时已经走了一小段。四张牌挂在刺激位上，跟着一起走
const PUSH = 1.0, PUSH_FROM = 0.8;
// 全景：仪器俯视（TOP），整片芯片上移 3 个电极（24 像素）：B 区那张牌的下沿离字幕区还有二十多像素；
// 芯片的下边线落在角标那两行字的下面（上移 6 个电极时它正好从英文那一行里穿过）
const LIFT = 3;
const WIDE: CamKey = { ...TOP, tgt: [0, 0, LIFT * PITCH] };
const VIG_NEAR = 0.55, VIG_WIDE = 0.32; // 暗角：近景加重（像高倍物镜，视野边缘暗下去），拉开时回到全片默认的值（main.ts）

// —— 时间（从镜 5 开头起算的影片秒）。发牌、计数窗的时刻都从烘焙场景里读（kit 的 ROUND），其余的拍子挂在它们上面 ——
const U1 = ROUND.uSingle, U3 = ROUND.uTriple, W0 = ROUND.uWin0, W1 = ROUND.uWin1;
const CARD_IN = 0.2, CARD_GAP = 0.15, CARD_SLIDE = 0.5; // 四张牌依次滑入，全部到位后停一拍再讲“4”
const G1 = U1 - 0.38, G0 = G1 - 0.95; // 小地图离开牌面 → 和真实分区重合
const ONE_IN = G0 - 0.3; // “4”那张描粗、另外三张退后；标注“电脉冲打在这一处 = 这张牌”同时出来
const PULL0 = U1 + 1.15, PULL1 = U3 - 1.05; // 拉开到整片芯片
const FOUR_OUT = PULL0 + 0.05; // 四张示范的牌和标注留到镜头开始拉开才退场：标注完全显示约 2.5 秒，两种文字各读一遍来得及
const THREE_IN = U3 - 1.0, THREE_GAP = 0.12, THREE_SLIDE = 0.55; // 三张牌滑到各自的刺激位旁
const FLY = 0.4; // 一根短线从细胞飞进计数柱用的影片秒
const BAR_DX = 40; // 计数柱的右沿在读出区白框右边线外这么多像素（全景里）
const BARS_IN = W0 - 0.1; // 计数柱和括号落下
const LOCK0 = W1 + 0.15, LOCK1 = LOCK0 + 0.4; // 计数窗关上（短线这时已全部落定）停一拍：最高的柱子留亮，其余压暗
const RISE0 = LOCK1 - 0.05, RISE1 = RISE0 + 0.7; // 那张牌升进读出区
const PLAYED0 = RISE0 + 0.35, PLAYED1 = PLAYED0 + 0.4; // “打出”
const HOLD = 1.6; // “打出”完全显示后至少停这么久再淡出：这是两镜落脚的画面，还要比三个数
// 没被打出的两个区：白框压到 DIM；牌、柱子和数字少压一点（DIM_N）：三个数还要能比，牌角上的数字（约 20.6 像素）也还认得出
const DIM = 0.4, DIM_N = 0.6;
/** 一次放电的短线飞多久（模拟秒）：平时是 FLY；计数窗最后 2×FLY 里越飞越快，赶在关窗那一刻全部落定，
 *  括号里的线走满之后数字就不再变。落定的先后还是放电的先后 */
const flyOf = (t: number): number => Math.min(FLY * PLAY_RATE, (ROUND.win1 - t) / 2);

const DEALT = (zi: number, c: number): boolean => ROUND.three.some((d) => d.zone === zi && d.card === c);
const SCALE3 = 0.86, SCALE_UP = 1.15; // 全景里三张牌的大小（角上的数字约 20.6 像素）；打出的那张升进读出区后放大到这么大
const MAP_Y = 38, MAP_ZONE = 6, MAP_STUB = 11, MAP_SITE = 15, MAP_HALF = 4; // kit 的牌面小地图的画法（牌大小为 1 时的像素）：小地图从这套尺寸渐变到真实的尺寸
const SOLID_LAND = 0.35; // 涂实的那一格落到真实的刺激位上时剩几成白（牌面上是 0.9）
// 近景里“4”那张牌比它的刺激位高这么多：牌上涂实的一格正好和真实的刺激位齐平，平着滑过去。
// 下面那张“1”和它取齐（也正好让开字幕）；左、右两张正对读出区的中线，不抬
const RAISE = MAP_Y - MAP_SITE;
const PANEL_A = 0.94; // kit 的牌底板的不透明度
/** 牌淡入时，底板比线和字来得快：牌还很淡的时候底板就已经不透，细胞不从半透明的牌面后面透出来 */
const SOLID = (a: number): number => smooth(ramp(a, 0, 0.5));
/** 两种墨色之间取一色（#RRGGBB） */
const mixInk = (c0: string, c1: string, u: number): string =>
  'rgb(' + [1, 3, 5].map((i) => Math.round(lerp(parseInt(c0.slice(i, i + 2), 16), parseInt(c1.slice(i, i + 2), 16), u))).join(',') + ')';

// 计数窗里每个读出区的放电，按时间先后：时刻、神经元、是本区的第几次。只取决于烘焙数据，算一次留着
interface Tick { t: number; n: number; k: number }
const tickMemo = new WeakMap<Float32Array, Tick[][]>(); // 按烘焙数据本身记：同一份数据只算一次，换了数据就重算
function windowSpikes(e: FilmEnv): Tick[][] {
  const { st, sn } = e.raw.play, memo = tickMemo.get(st);
  if (memo) return memo;
  const out: Tick[][] = ZONES.map(() => []);
  for (let i = 0; i < st.length && st[i] < ROUND.win1; i++) {
    if (st[i] <= ROUND.win0 - 1e-9) continue;
    for (let zi = 0; zi < ZONES.length; zi++) if (e.zoneMask[zi][sn[i]]) out[zi].push({ t: st[i], n: sn[i], k: out[zi].length });
  }
  // 和 kit 的 roundResult() 是同一批放电：对不上就是这里数错了，不能上屏。
  // 这是第一次用到时的核对（之后记着不再算），不是建片时的：工厂函数拿不到烘焙数据
  const { final } = roundResult(e);
  if (out.some((z, zi) => z.length !== final[zi])) throw new Error('shots 5-6: flying ticks do not add up to the zone counts');
  tickMemo.set(st, out);
  return out;
}

/** 全景里一张发出去的牌停在哪：刺激位的外侧；下方是字幕就改放左侧，外侧挨着邻区的刺激位就改放上方。返回相对刺激位中心的方向 */
function parkDir(zi: number, c: number): [number, number] {
  if (c === 1) return [-1, 0];
  if ((c === 3 && zi > 0) || (c === 2 && zi < ZONES.length - 1)) return [0, -1];
  return CARD_DIR[c];
}

/** 牌的描边由细变粗（这张牌正被用到）：在牌的位置再描一圈，可以渐变，不会一帧跳粗。lw 是牌大小为 1 时的线宽 */
function emphasize(sk: Sketch, x: number, y: number, scale: number, a: number, lw = 3.5): void {
  if (a > 0.003) sk.rect(x - 50 * scale, y - 70 * scale, 100 * scale, 140 * scale, { stroke: INK.white, lw: lw * scale, r: 8 * scale, a });
}

/** 垫在一张牌下面的底板：牌压暗、淡入、跟着镜头淡出时，只让线和字变淡，底板照旧不透，细胞不会从牌面后面透出来。
 *  own = 牌自己画出来有几成（它的底板就只有 PANEL_A·own 这么实），want = 底板该有几成，
 *  A = 镜头的淡入淡出（界面层的牌要给；画布上的牌已经乘过，不用给） */
function backing(sk: Sketch, x: number, y: number, scale: number, own: number, want: number, A = 1): void {
  const box = (fill: string, al: number) => sk.rect(x - 50 * scale, y - 70 * scale, 100 * scale, 140 * scale, { fill, r: 8 * scale, a: al });
  const through = 1 - PANEL_A * want; // 垫完之后牌面该透过多少
  const p = Math.max(0, 1 - through / (1 - PANEL_A * own)); // 差的这些用底板色补上
  if (A < 0.997) {
    // 镜头淡出时，牌、画布和世界一起按 A 变淡，牌面反而更透。再垫一层背景色（世界就是淡到这个颜色），
    // 这一层不能跟着乘 A（乘了就补不满），所以临时把画布的整体透明度放回 1
    const b = 1 - through / ((1 - A * p) * (1 - PANEL_A * A * own)), ga = sk.ga;
    if (b > 0.003) { sk.ga = 1; box(INK.void, b); sk.ga = ga; }
  }
  if (p > 0.003) box(INK.panel, p);
}

export function shot56(shot: (key: string) => Shot): Record<string, FinalShot> {
  const deal = shot('deal'), play = shot('play');
  const L5 = deal.t1 - deal.t0, LEN = play.t1 - deal.t0;
  // 这两镜的拍子挂在烘焙场景的发牌时刻上，镜头长度跟着字幕走：排不下就在建片时报错，不等放到那一帧
  if (CARD_IN + 3 * CARD_GAP + CARD_SLIDE > ONE_IN) throw new Error('shot 5: the single deal comes before the four cards have arrived');
  if (CARD_DIR[ROUND.one.card][1] !== -1) throw new Error('shot 5: the close-up is laid out for a single deal to the top site');
  if (PULL1 - PULL0 < 1) throw new Error('shot 5: no room for the pull-back between the two deals');
  if (THREE_IN + 2 * THREE_GAP + THREE_SLIDE > U3 - 0.1) throw new Error('shot 5: the three cards arrive after they are dealt');
  if (U3 + 0.3 > L5) throw new Error('shot 5 ends before the three cards are dealt');
  if (BARS_IN < U3 + 0.3) throw new Error('shots 5-6: the counting window opens on top of the deal');
  if (PLAYED1 + HOLD > LEN - SHOT_FADE) throw new Error('shot 6 is too short to hold on the played card');
  // 计数柱和数字立在读出区右侧，那里本来是右边的刺激位：这一轮没有牌发到右边，换了一轮就得重排
  if (ROUND.three.some((d) => d.card === 2)) throw new Error('shot 6: a card is dealt to a right-hand site, where the count bars stand');
  // 全景里发到下方刺激位的牌停在刺激位左侧、和它齐平：牌的下沿要留在字幕区（y ≥ 800）上面。芯片再往下放（LIFT 再小）就会压进去
  if (540 + (SITE_OFFSET - LIFT * PITCH) * (1080 / TOP.viewH) + 70 * SCALE3 > 790) throw new Error('shots 5-6: a card at a bottom site reaches into the caption block');

  if (PUSH > CARD_IN + 3 * CARD_GAP + CARD_SLIDE || PUSH > ONE_IN - 0.2) throw new Error('shot 5: the push-in is still moving when the four cards have landed');
  // 推近按对数插值（每一帧放大的比例一样），平滑起止；之后才是原来的近景 → 拉开
  const camAt = (U: number): CamKey => (U < PUSH ? nearAt(Math.pow(PUSH_FROM, 1 - smooth(ramp(U, 0, PUSH)))) : mixKey(NEAR, WIDE, easeInOut(ramp(U, PULL0, PULL1))));
  const plan = (e: FilmEnv, U: number, A: number): WorldPlan => {
    const tau = ROUND.tau(U);
    return {
      passes: [{ cam: toCam(camAt(U)), layers: [{ key: 'play', tau, rate: PLAY_RATE }], stims: stimDraws(e, 'play', tau, PLAY_RATE), stimHold: STIM_HOLD }],
      gain: 1, fade: A, vignette: lerp(VIG_NEAR, VIG_WIDE, easeInOut(ramp(U, PULL0, PULL1))),
    };
  };

  /** 两镜共用的界面。U = 从镜 5 开头起算的影片秒 */
  function draw(U: number, e: FilmEnv, A: number): void {
    const { sk, ui } = e, tau = ROUND.tau(U), one = ROUND.one;
    const at = (x: number, z: number): Pt => e.project(x, 0, z);
    const mm = at(1, 0)[0] - at(0, 0)[0]; // 这一帧一毫米是多少像素（正俯视，处处一样）
    const { final, top } = roundResult(e);
    const lock = smooth(ramp(U, LOCK0, LOCK1));
    const keep = (zi: number) => (zi === top ? 1 : lerp(1, DIM, lock)), keepN = (zi: number) => (zi === top ? 1 : lerp(1, DIM_N, lock));

    // —— 四个角 ——
    ui.sim(A); ui.slow(slowLabel(PLAY_RATE), A);
    // 章节标记在两镜交界处换字：先收再出，不在一帧里跳
    if (U < L5) ui.chapter(0, A * (1 - smooth(ramp(U, L5 - 0.25, L5)))); else ui.chapter(1, A * smooth(ramp(U, L5, L5 + 0.25)));

    // —— 读出区和刺激位的白框。近景只有 A 区；拉开时 B、C 出现；三张牌发出之后，没用到的刺激位退场 ——
    const wide = smooth(ramp(U, PULL0 + 0.3, PULL1 - 0.15)), unused = 1 - smooth(ramp(U, U3 + 0.45, U3 + 1.05));
    const aZone = (zi: number) => (zi === 0 ? 1 : wide) * keep(zi);
    zones(e, (zi) => A * aZone(zi));
    // 读出区的字母垫一小块深色底（和 kit 的 tag 同一种底）：发牌的一瞬间 A 区的字母正落在琥珀色的辉光里，垫上才认得出是哪个区
    ZONES.forEach((z, zi) => { const [x, y] = square(e, z.x, z.z, ZONE_HALF)[0]; sk.rect(x - 4, y - 41, 27, 32, { fill: INK.void, a: 0.8 * aZone(zi) }); });
    sites(e, (zi, c) => A * aZone(zi) * (DEALT(zi, c) ? 1 : unused),
      // 描白的刺激位：单发的那一处从小地图落定起描白；这一轮它接着又是三张牌里的一处，就一直白着，不在拉开的半路上跳回灰色
      (zi, c) => (zi === one.zone && c === one.card && U >= G1 && (U < PULL0 + 0.3 || DEALT(zi, c))) || (U >= U3 && DEALT(zi, c)));

    // —— 镜 5 前半：四张牌、小地图、单发 ——
    const aFour = 1 - smooth(ramp(U, FOUR_OUT, FOUR_OUT + 0.4));
    let c4: Pt = [0, 0];
    if (aFour > 0) {
      const gap = SITE_HALF * mm + 16 + 50; // 刺激位中心到牌中心
      [4, 3, 2, 1].forEach((c, i) => {
        const [sx, sy] = at(...sitePos(one.zone, c));
        // 左、右两张放在各自刺激位的外侧，正对读出区的中线；上、下两张放在刺激位右侧（放正上、正下会出画或压字幕），抬高 RAISE
        const dx = CARD_DIR[c][0] || 1, up = CARD_DIR[c][0] ? 0 : RAISE;
        const t0 = CARD_IN + i * CARD_GAP, k = easeOut(ramp(U, t0, t0 + CARD_SLIDE));
        const x = sx + dx * (gap + (1 - k) * 150), y = sy - up, isOne = c === one.card;
        const aIn = smooth(ramp(U, t0, t0 + 0.25)), a = aFour * aIn, ink = isOne ? 1 : lerp(1, 0.5, smooth(ramp(U, ONE_IN, ONE_IN + 0.4))); // 讲“4”的时候另外三张退后
        backing(sk, x, y, 1, a * ink, aFour * SOLID(aIn)); // 退场时整张牌一起淡出，底板不多留
        card(sk, x, y, c, a * ink);
        if (isOne) { c4 = [x, y]; emphasize(sk, x, y, 1, a * smooth(ramp(U, ONE_IN, ONE_IN + 0.3))); }
      });
      // 小地图离开牌面，放大，落到真实的读出区和四个刺激位上。各部分的比例从牌面上的画法渐变到真实的比例
      // 涂实的那一格在发牌的一瞬间让位给青色的刺激（白 → 青，四五帧）
      // 小地图的线框一落定就让给真实的白框（两套线叠着只会显得糊）；涂实的那一格留到发牌
      const aG = fade(U, G0, G0 + 0.12, G1 - 0.05, G1 + 0.2), aSolid = fade(U, G0, G0 + 0.12, U1 - 0.05, U1 + 0.15);
      if (aG > 0 || aSolid > 0) {
        const k = easeInOut(ramp(U, G0, G1)), g = (a0: number, a1: number) => Math.exp(lerp(Math.log(a0), Math.log(a1), k));
        const zh = g(MAP_ZONE, ZONE_HALF * mm), so = g(MAP_SITE, SITE_OFFSET * mm), sh = g(MAP_HALF, SITE_HALF * mm), s1 = g(MAP_STUB, (SITE_OFFSET - SITE_HALF) * mm);
        // 涂实的那一格走直线：从牌面上它的位置到真实的刺激位；小地图的其余部分挂在它上面
        const [ox, oy] = CARD_DIR[one.card], [tx, ty] = at(...sitePos(one.zone, one.card));
        const cx = lerp(c4[0] + ox * MAP_SITE, tx, k) - ox * so, cy = lerp(c4[1] + MAP_Y + oy * MAP_SITE, ty, k) - oy * so;
        sk.rect(cx - zh, cy - zh, 2 * zh, 2 * zh, { stroke: INK.white, lw: lerp(1.25, 1.75, k), a: aG });
        for (const v of [1, 2, 3, 4]) {
          const [dx, dy] = CARD_DIR[v], on = v === one.card;
          sk.line(cx + dx * zh, cy + dy * zh, cx + dx * s1, cy + dy * s1, { stroke: INK.gray, lw: 1, a: aG });
          // 涂实的那一格越放大越薄：牌面大小时几乎是实的，落到真实的刺激位上只剩薄薄一层，细胞和第一帧青色刺激透得出来
          if (on) sk.rect(cx + dx * so - sh, cy + dy * so - sh, 2 * sh, 2 * sh, { fill: INK.white, a: aSolid * lerp(0.9, SOLID_LAND, k) });
          sk.rect(cx + dx * so - sh, cy + dy * so - sh, 2 * sh, 2 * sh, { stroke: on ? INK.white : INK.gray, lw: 1.25, a: aG });
        }
      }
      // 标注：紧挨在“这一处”和“这张牌”的右边
      const aNote = fade(U, ONE_IN, ONE_IN + 0.35, FOUR_OUT, FOUR_OUT + 0.35);
      tag(sk, K.dealOne, c4[0] + 50 + 30, c4[1] + (sk.dual ? -6 : 8), aNote);
    }

    // —— 三张牌：滑到各自的刺激位旁，三处同时发牌；镜 6 结尾，放电最多的区那张升进读出区 ——
    ROUND.three.forEach((d, i) => {
      const t0 = THREE_IN + i * THREE_GAP, aIn = smooth(ramp(U, t0, t0 + 0.25));
      if (aIn <= 0) return;
      const [sx, sy] = at(...sitePos(d.zone, d.card)), p = parkDir(d.zone, d.card);
      const reach = SITE_HALF * mm + 14 + (p[0] ? 50 : 70) * SCALE3, k = easeOut(ramp(U, t0, t0 + THREE_SLIDE));
      let x = sx + p[0] * (reach + (1 - k) * 90), y = sy + p[1] * (reach + (1 - k) * 90), sc = SCALE3;
      let strong = fade(U, U3 - 0.15, U3, U3 + 0.7, U3 + 1.1);
      if (d.zone === top) {
        const r = easeInOut(ramp(U, RISE0, RISE1)), [zx, zy] = at(ZONES[top].x, ZONES[top].z);
        x = lerp(x, zx, r); y = lerp(y, zy, r); sc = lerp(SCALE3, SCALE_UP, r); strong = Math.max(strong, smooth(ramp(U, RISE0, RISE0 + 0.4)));
      }
      // 这三张用界面层的牌（和镜 1 是同一张）：它压在读出区的白框上面，升进读出区时白框不会从牌面上划过去。
      // 加粗的描边和压暗时的底板垫在画布上；界面层的牌自己有 2 像素的描边，垫 5 像素合起来和 kit 的粗描边一样宽
      backing(sk, x, y, sc, aIn * keepN(d.zone), SOLID(aIn), A);
      emphasize(sk, x, y, sc, aIn * strong, 5);
      ui.card(i, { x, y, value: d.card, alpha: A * aIn * keepN(d.zone), scale: sc });
    });

    // —— 镜 6：计数 ——
    const aBar = smooth(ramp(U, BARS_IN, BARS_IN + 0.35));
    if (aBar > 0) {
      const drop = -16 * (1 - easeOut(ramp(U, BARS_IN, BARS_IN + 0.4)));
      const spikes = windowSpikes(e), max = Math.ceil(Math.max(...final) / 20) * 20; // 满格取整到 20 的倍数（这一轮是 60）
      const aUnit = aBar * (1 - smooth(ramp(U, LOCK0, LOCK0 + 0.4))); // 单位和计数窗的括号一起退场
      ZONES.forEach((z, zi) => {
        const q = square(e, z.x, z.z, ZONE_HALF), xb = q[2][0] + BAR_DX, yb = q[2][1], h = q[2][1] - q[1][1]; // 柱子和读出区的白框等高，贴在右侧
        const landed = spikes[zi].filter((s) => tau - s.t >= flyOf(s.t)).length, step = h / max;
        countBar(sk, xb, yb + drop, landed, max, aBar * keepN(zi), h);
        // 数字骑在柱顶上，跟着柱子一格一格往上走
        const size = zi === top ? lerp(34, 42, lock) : 34, yN = Math.min(yb, yb - Math.round(landed * step) + 12) + drop;
        sk.text(String(landed), xb + 12, yN, { mono: true, weight: 500, size, a: aBar * keepN(zi) });
        // 单位只写一次，跟在第一根柱子的数字后面（读作“21 次放电”）。数字多一位时它滑开一个字宽，不是一帧跳过去
        if (zi === 0) {
          const digit = sk.width('0', { mono: true, weight: 500, size: 34 });
          let wN = digit;
          for (let n = 10; n <= spikes[0].length; n *= 10) { const s = spikes[0][n - 1]; wN += digit * smooth(ramp(tau - s.t - flyOf(s.t), 0, 0.25 * PLAY_RATE)); }
          sk.label(K.spikes, xb + 12 + wN + 10, yN, { size: 22, a: aUnit });
        }
        // 还在路上的短线：从放电的细胞直线、匀速飞到柱顶。离开细胞时是琥珀色（组织的放电），半路变成白色（计算机记下的一次），
        // 白的、直的、一根一根的，不会和神经突上的琥珀色传导混在一起
        for (const s of spikes[zi]) {
          if (s.t > tau) break;
          const p = (tau - s.t) / flyOf(s.t);
          if (p >= 1) continue;
          const [x0, y0] = e.project(e.L.pos[s.n * 3], e.L.pos[s.n * 3 + 1], e.L.pos[s.n * 3 + 2]);
          const x1 = xb - 7, y1 = yb - Math.round((s.k + 1) * step) + 1;
          const x = lerp(x0, x1, p), y = lerp(y0, y1, p), a = smooth(ramp(p, 0, 0.15)), ink = mixInk(INK.amber, INK.white, smooth(ramp(p, 0.3, 0.7)));
          const back = Math.min(0.14, p); // 拖一小段尾迹：一帧走得远的时候眼睛才跟得上
          sk.line(lerp(x0, x1, p - back), lerp(y0, y1, p - back), x, y, { stroke: ink, lw: 1.5, a: a * 0.5 });
          sk.rect(x - 2, y - 7, 4, 14, { fill: ink, a });
        }
      });
      // 放电最多的区：白框描粗（压在界面层的细框下面，看上去就是同一个框变粗了）
      if (lock > 0) sk.poly(square(e, ZONES[top].x, ZONES[top].z, ZONE_HALF), { stroke: INK.white, lw: 4, a: lock });
    }

    // —— 右上角：计数窗的白色括号，里面一条线走完就是计数窗关上 ——
    const aWin = fade(U, BARS_IN, BARS_IN + 0.35, LOCK0, LOCK0 + 0.4);
    if (aWin > 0) {
      const xR = 1824, WB = 300, y0 = 112 - 16 * (1 - easeOut(ramp(U, BARS_IN, BARS_IN + 0.4))), yB = y0 + (sk.dual ? 60 : 32);
      sk.rect(xR - WB - 18, y0 - 36, WB + 36, yB - y0 + 36 + 26, { fill: INK.void, a: aWin * 0.8 });
      sk.label(K.window, xR, y0, { size: 24, align: 'right', a: aWin });
      for (const [x, d] of [[xR - WB, 1], [xR, -1]] as [number, number][]) sk.poly([[x + d * 7, yB - 10], [x, yB - 10], [x, yB + 10], [x + d * 7, yB + 10]], { stroke: INK.white, lw: 1.75, a: aWin }, false);
      sk.line(xR - WB + 8, yB, xR - 8, yB, { stroke: INK.gray, lw: 1.5, a: aWin * 0.7 });
      const wp = (WB - 16) * ramp(tau, ROUND.win0, ROUND.win1);
      if (wp > 0) sk.rect(xR - WB + 8, yB - 2, wp, 4, { fill: INK.white, a: aWin });
    }

    // —— “打出”：写在读出区白框的正上方 ——
    const aPlayed = smooth(ramp(U, PLAYED0, PLAYED1));
    if (aPlayed > 0) {
      const q = square(e, ZONES[top].x, ZONES[top].z, ZONE_HALF), bottom = q[0][1] - 12; // 标注的底离白框上沿 12 像素
      tag(sk, K.played, (q[0][0] + q[1][0]) / 2, bottom - (sk.dual ? 40 : 12), aPlayed, 24, 'center');
    }
  }

  /** 计数的声音：每根短线落进计数柱、柱子长一格、数字加一的那一刻点一下（落定的条件和 draw 里同一个：tau - s.t ≥ flyOf(s.t)）。
   *  和镜 1–2 的计数同一种声音、同一个音量、同样晚 12 毫秒（final.ts 的 countCues）；计数柱淡入时跟着淡入（现在第一根落定时柱子已经全亮，每一下都是满音量）。
   *  声像在那一区的计数柱上（计数时镜头已经拉开到全景）。只列出落在这一镜 [t0, t1) 里的：现在全部在镜 6 */
  if (BARS_IN < PULL1) throw new Error('shot 6: counting starts before the camera has pulled back; the count ticks are panned for the wide view');
  const uOf = (tau: number) => (tau - ROUND.tau(0)) / PLAY_RATE; // ROUND.tau 的反函数：模拟里的时刻 → 从镜 5 开头起算的影片秒
  const pxPerMm = 1080 / WIDE.viewH;
  const countTicks = (sh: Shot, e: FilmEnv): SoundCue[] =>
    windowSpikes(e).flatMap((zs, zi) => {
      const at: [number, number] = [ZONES[zi].x + ZONE_HALF + (BAR_DX - 7) / pxPerMm, ZONES[zi].z]; // 柱子的中线
      return zs.map((s): SoundCue => { const u = uOf(s.t + flyOf(s.t)); return { t: deal.t0 + u + 0.012, kind: 'tick', amp: 0.1 * smooth(ramp(u, BARS_IN, BARS_IN + 0.35)), at }; });
    }).filter((c) => c.t >= sh.t0 && c.t < sh.t1);

  return {
    deal: { world: (u, _sh, _T, e, A) => plan(e, u, A), ui: (u, _sh, _T, e, A) => draw(u, e, A), sound: countTicks },
    play: { world: (_u, _sh, T, e, A) => plan(e, T - deal.t0, A), ui: (_u, _sh, T, e, A) => draw(T - deal.t0, e, A), sound: countTicks },
  };
}
