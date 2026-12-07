// 全片的时间表：13 个镜头各自多长、每条字幕何时入场退场。
// 时间表由字幕本身算出来：每条字幕“完全显示”的时间不短于阅读下限，所以换一套字幕，全片时长跟着变。
export interface Caption { id: string; zh: string; en: string }
export interface Cue { id: string; in: number; out: number }
export interface Shot { n: number; key: string; t0: number; t1: number; cues: Cue[]; parts: number[] }
export const FILM_FPS = 30;
export const FADE_IN = 0.45, FADE_OUT = 0.4;
export const SHOT_FADE = 0.3; // 镜头从黑场淡入、淡出到黑场各用这么久（画面和声音共用这一个数）
const GAP = 0.25, EDGE = 0.15, LEAD = 0.3;
export const END_CARD = 5.5;
/** 全片结尾：镜 13 定格以后不经黑场，镜头从特写拉起到正俯视、画面压暗，片名在这段的末尾浮出来。这段在落版之前占这么久（M2-v2）。
 *  定妆样片（?clip=m1b）不带这一段，落版还是原来的 END_CARD 秒 */
export const END_LEAD = 2.2;

/** 阅读时间下限（秒）：汉字数 ÷ 5 + 英文词数 ÷ 3，且不少于 3 */
export const readSeconds = (c: Caption) =>
  Math.max(3, [...c.zh].filter((ch) => /\p{Script=Han}/u.test(ch)).length / 5 + c.en.trim().split(/\s+/).length / 3);

/** 每个镜头用到的字幕，以及画面动作本身至少需要的秒数 */
export const SHOT_DEFS: { n: number; key: string; caps: string[]; min: number }[] = [
  { n: 1, key: 'open', caps: ['s01'], min: 6.0 },
  { n: 2, key: 'chip', caps: ['s02'], min: 6.5 },
  { n: 3, key: 'loops', caps: ['s03'], min: 7.0 }, // M2：两个回路依次画完、第二次刺激回应完，要 6.9 秒（shot3.ts 建片时会查）
  { n: 4, key: 'map', caps: ['s04a', 's04b'], min: 11.0 },
  { n: 5, key: 'deal', caps: ['s05'], min: 7.0 }, // 不能再长：计数窗要在镜 6 里才打开
  { n: 6, key: 'play', caps: ['s06'], min: 9.3 },
  { n: 7, key: 'rule', caps: ['s07'], min: 8.0 }, // M2：四步各隔约 1 秒（“放电最多”亮出来后先停 0.6 秒，牌才动），判定亮出来以后再停 3 秒读完（原来只停 2.3 秒，读不完）
  { n: 8, key: 'rhythm', caps: ['s08a', 's08b'], min: 11.0 },
  { n: 9, key: 'rounds', caps: ['s09'], min: 5.0 },
  { n: 10, key: 'p90', caps: ['s10'], min: 7.0 },
  { n: 11, key: 'sttc', caps: ['s11'], min: 16.0 }, // M1b：卡上要读的字多（两个分数、两句限定、三条名词解释），比灰模多停 8.5 秒，只加在定格上（背景那段自发放电够放 32 秒，镜 10、11 合计不要超过它）
  { n: 12, key: 'multi', caps: ['s12a', 's12b', 's12c'], min: 23.3 }, // M2：比三条字幕的阅读时间多 2 秒，三段各得三分之二秒。a 段要让“单人”先停成一个局面、结尾两种刺激看得过来；b 段除了字幕还有一句判法要读（16 字 + 9 词，完全显示要 6.2 秒，镜 12 建片时查）
  { n: 13, key: 'code', caps: ['s13'], min: 8.5 }, // M2-v2：减速放慢到 2 秒，机位 8.11 秒停稳、再停 0.3 秒（8.41 秒，shot13.ts 建片时会查）。现有字幕下这一镜 9.83 秒，不受影响
];

export interface Schedule { duration: number; shots: Shot[]; cues: Cue[]; endCard: number }

/** endLen：最后一个镜头之后还有多久（默认是全片的：拉起那一段加落版） */
export function buildSchedule(captions: Caption[], endLen = END_LEAD + END_CARD): Schedule {
  const byId = new Map(captions.map((c) => [c.id, c]));
  const shots: Shot[] = [], cues: Cue[] = [];
  const snap = (t: number) => Math.round(t * FILM_FPS) / FILM_FPS; // 镜头的交界一律落在整帧上，样片截取和“这一帧属于哪个镜头”才不会差一帧
  let T = snap(LEAD);
  for (const d of SHOT_DEFS) {
    const lens = d.caps.map((id) => { const c = byId.get(id); if (!c) throw new Error('缺字幕 ' + id); return readSeconds(c) + FADE_IN + FADE_OUT; });
    const need = lens.reduce((a, b) => a + b, 0) + GAP * (lens.length - 1) + EDGE * 2;
    const extra = Math.max(0, d.min - need) / lens.length; // 画面动作比字幕长时，把多出来的时间平摊给每条字幕
    const t0 = T; let t = t0 + EDGE;
    const mine: Cue[] = [], parts: number[] = [];
    d.caps.forEach((id, i) => {
      parts.push(i === 0 ? t0 : t - GAP / 2);
      const cue = { id, in: t, out: t + lens[i] + extra };
      mine.push(cue); cues.push(cue);
      t = cue.out + GAP;
    });
    const t1 = snap(t - GAP + EDGE);
    parts.push(t1);
    shots.push({ n: d.n, key: d.key, t0, t1, cues: mine, parts });
    T = t1;
  }
  // 减一个极小量：浮点误差不该让全片多出一帧
  return { duration: Math.ceil((T + endLen) * FILM_FPS - 1e-6) / FILM_FPS, shots, cues, endCard: T };
}
