import { sitePos } from './layout.ts';
import { REST } from './rhythm.ts';
import type { Scenario, Stim } from './model.ts';

export const LAYOUT_SEED = 20250315;

/** 发一张牌：在 zone 区、card 点数对应的方位给一次刺激 */
export function deal(t: number, zone: number, card: number): Stim {
  const [x, z] = sitePos(zone, card);
  return { t, x, z, amp: 1, zone, card, kind: 0 };
}

/** M0 技术验证用的片段。全程慢放 1/8：影片 1 秒 = 生物时间 0.125 秒。 */
export const M0_RATE = 1 / 8;
export const M0: Scenario = {
  id: 'm0',
  seed: 13,
  duration: 4,
  stims: [
    deal(0.3, 0, 4), // 影片 2.4 s：A 区发一张 4（上）
    deal(1.1, 0, 4), deal(1.1, 1, 1), deal(1.1, 2, 3), // 影片 8.8 s：A/B/C 各发一张
  ],
};

/** 交互待机用：只有自发放电，没有刺激。 */
export const IDLE: Scenario = { id: 'idle', seed: 11, duration: 4, stims: [] };

/** 镜 1、镜 13：只在 0.3 s 给 A 区发一张 4。慢放 1/8。 */
export const COLD_RATE = 1 / 8;
export const COLD: Scenario = { id: 'cold', seed: 13, duration: 2.5, stims: [deal(0.3, 0, 4)] };

/** 镜 4：演示“先放电 / 后响应”。一次测绘用的刺激（kind 1，不是发牌），慢放 1/40。
 *  论文正文按“受刺激后多快放电”区分先放电（<5 ms）和后响应（>15 ms）的细胞；
 *  这里按“对外加刺激的延迟”来演，只是示意。
 *  刺激点放在 C 区左上方、离所有读出区和刺激位都远：怎么据此选点本片不作表述，画面不替作者回答。 */
export const MAP_RATE = 1 / 40;
export const MAP_TRIGGER = 0.06;
export const MAP: Scenario = { id: 'map', seed: 21, duration: 0.6, stims: [{ t: MAP_TRIGGER, x: 0.6, z: -0.6, amp: 2, zone: -1, card: -1, kind: 1 }] };
/** 镜 4 成片用：同一处、同一时刻、同样强度的那一次测绘刺激，只换了随机种子（灰模用的 MAP 原样留着，?look=sketch 不变）。
 *  种子是挑出来的（在几百个种子里按下面几条筛）：直接被带动的那一批细胞都挤在刺激点旁边（离它不到 0.25 毫米）、几乎同时放电；
 *  之后几秒（慢放后的时间）里，周围各个方向的细胞一个一个第一次放电；同一时间芯片别处的自发放电少，不抢戏；
 *  镜头后半这一片也安静。模型本身没有改（刺激直接带动近处，之后一小段时间里更大一片的放电率升高，见 model.ts），
 *  换种子只是换了一次抽样。所以这一镜是“挑过的一次示意”，不是典型的一次，更不是数据。 */
export const MAP_FINAL: Scenario = { id: 'mapFinal', seed: 72, duration: 0.6, stims: MAP.stims };
/** 镜 4 后半用：没有任何刺激的一段自发放电，慢放 1/8（和镜 1–2 同一个倍率），从这段记录的第 0 秒放起。
 *  为什么不接着放 MAP_FINAL：×1/40 下后半只有 0.17 秒生物时间，三个读出区一共只闪 6 次，
 *  而刚被刺激过的那一片放电率还高着（模型里要过一秒多才落回去），闪 9 次。字幕说“落在活跃的区域”，
 *  画面上最忙的却是一片没有框的地方。换成一段没有刺激的记录、放快到 ×1/8，看到的才是组织平时哪里忙。
 *  种子是挑出来的，而且挑得很紧。看的是镜头用到的那一段（开头约 0.87 秒 = 影片 6.9 秒），“框”指 3 个读出区和 12 个刺激位的白框：
 *  ① 三个读出区各放电不少于 10 次，最多的不超过最少的 1.6 倍（不让哪个区显得“胜出”）；
 *  ② 白框淡入的那一会儿（影片头 1.5 秒）每个区至少放电 2 次；把整段分成前中后三份，每份里每个区也至少 2 次；
 *  ③ 前半测绘过的那一片（刺激点周围 0.37 毫米）总数不超过最安静的读出区，影片头 2.5 秒里不超过 2 次，任何一秒里不超过 3 次；
 *  ④ 12 个刺激位的小框里至少有 5 个看得到放电；
 *  ⑤（M2 审查 story-2 加的）字幕说“落在活跃的区域”，画面上最抢眼的放电就要落在框上，不落在框和框之间，框里的放电也要占得多。
 *    最抢眼的是多细胞的爆发：两次放电相距不到 0.12 毫米、前后相隔不到 30 毫秒（×1/8 下约 0.24 影片秒），或者一次是另一次沿突起传过去带动的，
 *    就算连在一起；连成一团、一共不少于 3 次放电的算一次爆发。一次爆发里一多半的放电在框里或离框不到 0.03 毫米（画面上约 14 像素），算“在框上”。
 *    要求：影片头 2.5 秒（白框和两条标注淡入的那一会儿）里没有不在框上的爆发，在框上的至少 2 次；整段里不在框上的爆发一次也没有；
 *    框里的放电占整段的至少 45%（种子 1–5000 里这个占比的中位数是 34%，九成的种子不到 42%）。
 *  种子 1–2,000,000 逐个算：①–④ 全满足的 2093 个（原来的 507 是 1–600 里唯一的一个），再加上⑤还剩 18 个。
 *  这 18 个里挑的是头 2.5 秒最干净的那一个：框外两次连在一起的放电 0 次（其余 17 个 1–10 次），框里的放电占这 2.5 秒的 62%（24 / 39 次，其余 17 个最多 55%）。
 *  这一个是 A / B / C 区 19 / 17 / 14 次、测绘那一片 10 次、全片 114 次；10 次爆发全在框上，4 次在头 2.5 秒；框里的放电占 50%。
 *  （原来的 507：爆发 11 次，8 次不在框上，头 2.5 秒里就有 3 次；框里的放电占 38%。）
 *  对照种子 1–600 的中位数（10% / 90% 分位）：A 区 11（6 / 18）、B 区 14（8 / 20）、C 区 8（4 / 15）次，测绘那一片 12（7 / 18）次，全片 122 次：
 *  三个读出区都在偏忙的一头（A 区比九成的种子都忙），全片总数却偏少，就是说这一次的放电比平常更集中在框里，这正是⑤挑的；
 *  测绘那一片在中间偏安静（它有 91 个细胞，比一个读出区还多，平时并不安静）。
 *  模型和布局都没有改：读出区本来就摆在细胞最密的地方，细胞多所以放电多。和上面一样是“挑过的一次示意”，不是典型的一次，更不是数据。
 *  ⑤只管多细胞的爆发。框和框之间零星的单个细胞一闪还是有的（自发放电本来就到处都有），没有滤掉，也故意不滤：
 *  滤掉了，画面说的就成了“只有框里在放电”，那比“落在活跃的区域”说得多。
 *  下面 MAP_IDLE_PIN 记的是挑中时这一段的数，镜 4 第一帧会重数一遍对照（见 shot4.ts），对不上就报错，要按①–⑤重新挑种子。
 *  它只数次数，不看框画在哪：读出区、刺激位的框改了大小或位置（layout.ts 的 ZONE_HALF、SITE_HALF 等），数可能不变，但⑤“落在框上”就未必还成立，同样要重挑。 */
export const MAP_IDLE_RATE = 1 / 8;
/** 挑中的这一段（镜 4 后半用到的开头约 0.87 秒）：A / B / C 区、测绘那一片（刺激点周围 0.37 毫米）、全片的放电次数 */
export const MAP_IDLE_PIN = { zones: [19, 17, 14], patch: 10, all: 114 };
export const MAP_IDLE: Scenario = { id: 'mapIdle', seed: 1678177, duration: 1.2, stims: [] };

/** 镜 5、镜 6：先给 A 发一张 4，再给 A/B/C 同时发 4、1、3。慢放 1/6。
 *  影片时刻 = (生物时刻 - PLAY_T0) / PLAY_RATE，从镜 5 开头起算：单张在第 3.0 秒，三张在第 6.5 秒。
 *  种子是挑出来的：这一轮 B 区放电最多，而最大的牌在 A 区，按规则算“错”，三个区的计数差距看得清。 */
export const PLAY_RATE = 1 / 6;
export const PLAY_T0 = 0.1;
export const PLAY_SINGLE = PLAY_T0 + 3.0 * PLAY_RATE;
export const PLAY_TRIPLE = PLAY_T0 + 6.5 * PLAY_RATE;
export const PLAY: Scenario = {
  id: 'play', seed: 40, duration: 3,
  stims: [deal(PLAY_SINGLE, 0, 4), deal(PLAY_TRIPLE, 0, 4), deal(PLAY_TRIPLE, 1, 1), deal(PLAY_TRIPLE, 2, 3)],
};

/** 镜 3：演示“电极能说也能听”。在 B 区下方那个刺激位先后给两次刺激，慢放 1/8。
 *  这两次刺激只是“电极能说”的例子，不是发牌：不记区、不记牌（zone、card 都是 -1，kind 1），
 *  模型里也就没有“对应读出区放电率升高”那一项，反应只在刺激位上方那一小片。
 *  种子是挑出来的：两次刺激之后刺激位上方都有十来个细胞跟着放电，画面上看得清；第一次刺激之前这一带是安静的。 */
export const LOOPS_RATE = 1 / 8;
export const LOOPS: Scenario = (() => {
  const [x, z] = sitePos(1, 1);
  const at = (t: number): Stim => ({ t, x, z, amp: 1, zone: -1, card: -1, kind: 1 });
  return { id: 'loops', seed: 50, duration: 1.5, stims: [at(0.3), at(0.7)] };
})();

/** 镜 12：三块芯片各放各的一段，都按真实速度（1 秒 = 1 秒）。
 *  两位玩家只有自发放电。裁判位上的那一块在 JUDGE_DEAL 时刻收到两次发牌刺激：
 *  玩家 1 出的 3 → A 区左侧刺激位，玩家 2 出的 2 → B 区右侧刺激位（方位同 CARD_DIR）。
 *  种子没有挑：A、B 两区谁放电多由模拟自己决定，画面照它演，谁收到“奖励”刺激也跟着它走。
 *  时长比镜 12 现在用到的各多出四五秒：镜头多长跟着字幕走，字幕改长一点不用重定这里的数（不够时镜 12 建片会报错）。 */
export const MULTI_P1: Scenario = { id: 'multi1', seed: 121, duration: 28, stims: [] };
export const MULTI_P2: Scenario = { id: 'multi2', seed: 122, duration: 28, stims: [] };
export const JUDGE_DEAL = 4;
export const JUDGE: Scenario = { id: 'judge', seed: 123, duration: 22, stims: [deal(JUDGE_DEAL, 0, 3), deal(JUDGE_DEAL, 1, 2)] };

// 每个场景各用各的种子、各自烘焙，排在这里的先后不影响别的场景的结果
export const SCENARIOS: Scenario[] = [M0, IDLE, COLD, MAP, PLAY, REST, MAP_FINAL, MAP_IDLE, LOOPS, MULTI_P1, MULTI_P2, JUDGE];
