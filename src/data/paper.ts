// 所有上屏数字的唯一来源。每一项都注明出自论文哪里（PDF 页码按 v3 全文版）。
// 论文：MAIS: an in-vitro sandbox enables adaptive neuromodulation via scalable neural interfaces
// bioRxiv 10.1101/2025.03.15.641656 v3（2025-03-26 发布）

export interface Fact { value: string; where: string; register: 'SPEC' | 'PAPER'; note?: string }

export const PAPER = {
  citation: 'Chen H. et al., bioRxiv 2025',
  doi: '10.1101/2025.03.15.641656',
  platform: 'MaxWell MaxOne HD-MEA',
};

export const FACTS: Record<string, Fact> = {
  electrodes: { value: '26,400', where: 'Methods，PDF 第 28 页：26,400 platinum microelectrodes', register: 'SPEC' },
  pitch: { value: '17.5', where: 'Methods，PDF 第 28 页：pitch 17.5 µm', register: 'SPEC' },
  senseW: { value: '3.85', where: 'Methods，PDF 第 28 页：sensing area 3.85 × 2.10 mm', register: 'SPEC' },
  senseH: { value: '2.10', where: 'Methods，PDF 第 28 页：sensing area 3.85 × 2.10 mm', register: 'SPEC' },
  rewardHz: { value: '50', where: 'Results，PDF 第 14 页：spatially coordinated 50 Hz pulse trains', register: 'SPEC' },
  rewardMv: { value: '50', where: 'Results，PDF 第 14 页：50 Hz pulse trains (50 mV, 4 ms/phase)', register: 'SPEC', note: '不上屏；只决定镜 8 刺激条的高度和刺激位的亮度' },
  dealS: { value: '0.02', where: 'Fig 3e 图内文字 “Card sending 0.02 s”（PDF 第 49 页）；Fig 3e 图注（第 50 页）：The duration of the card dealing lasts 0.02s', register: 'SPEC', note: '不上屏；只决定发牌的青色核心在画面上亮多久' },
  countDelayS: { value: '0.1', where: 'Fig 3e 图注（PDF 第 50 页）：spike count quantification initiated 0.1s post-stimulus；图内文字 “0.1 s”（第 49 页）；Methods（第 32 页）：beginning 0.1 second after stimulation', register: 'SPEC', note: '不上屏；决定片中所有计数从发牌后多久开始数（镜 1、5–7、12、13）' },
  countWindowS: { value: '1', where: 'Results（PDF 第 13 页）：spike numbers within 1-s temporal windows；Fig 3e 图内文字 “Card deciding 1 s”（第 49 页）与图注（第 50 页）：1-s temporal window。Methods（第 32 页）另写作 recorded for 100 milliseconds；本片取正文和 Fig 3e 的 1 秒', register: 'SPEC', note: '不上屏；决定计数窗多长（镜 5–7、12）' },
  punishMv: { value: '10–300', where: 'Results，PDF 第 14 页：(10-3000 ms intervals; 10-300 mV amplitude)', register: 'SPEC', note: '不上屏；只决定镜 8 刺激条的高度和刺激位的亮度' },
  punishGapMs: { value: '10–3000', where: 'Results，PDF 第 14 页：(10-3000 ms intervals; 10-300 mV amplitude)', register: 'SPEC', note: '不上屏；只决定镜 8 随机刺激的间隔' },
  rounds: { value: '240', where: 'Fig 3e 图内文字 “240 training rounds”（PDF 第 49 页）；Results 第 15 页与 Fig 3e 图注（第 50 页）：G1 rounds 1–120、G2 rounds 121–240', register: 'SPEC', note: '图内裁判与玩家两行流程汇入同一个 240 轮框；片中只说“重复 240 轮”' },
  days: { value: '13', where: 'Results，PDF 第 16 页：after 13 days；Fig 3i', register: 'PAPER' },
  p90RewardBefore: { value: '110.2', where: 'Results（PDF 第 14 页）与 Fig 3d 图注（第 50 页）：110.2 → 104.4 ms', register: 'PAPER', note: '正文和图注没有写这是均值还是中位数；卡上只写“汇总值”' },
  p90RewardAfter: { value: '104.4', where: 'Results（第 14 页）与 Fig 3d 图注（第 50 页）', register: 'PAPER' },
  p90PunishBefore: { value: '103.4', where: 'Results（PDF 第 14 页）与 Fig 3d 图注（第 50 页）：103.4 → 106.9 ms', register: 'PAPER' },
  p90PunishAfter: { value: '106.9', where: 'Results（第 14 页）与 Fig 3d 图注（第 50 页）', register: 'PAPER' },
  p90N: { value: '5', where: 'Results，PDF 第 14 页：Wilcoxon test, n=5', register: 'PAPER' },
  p90P: { value: '0.031', where: 'Results，PDF 第 14 页：Wilcoxon test, n=5, *p=0.031', register: 'PAPER', note: '论文未注明检验是单侧还是双侧；卡上照原文写“论文报告 p = 0.031”' },
  sttcThreshold: { value: '0.4', where: 'Results，PDF 第 16 页：STTC >0.4；Fig 3i', register: 'PAPER' },
  sttcBefore: { value: '6 / 59,340', where: 'Results，PDF 第 16 页：0.01% (6/59,340) pre-training', register: 'PAPER', note: '59,340 = 345 个单元的两两配对数；正文写 across 8 specimens，卡上照原文写这两个分数；论文未报告不打牌的对照组，卡上写明了这一点' },
  sttcAfter: { value: '1,430 / 61,776', where: 'Results，PDF 第 16 页：2.31% (1,430/61,776) after 13 days', register: 'PAPER', note: '61,776 = 352 个单元的两两配对数；片中不显示 p 值' },
};

/** 计数：发牌后多久开始数、数多长（秒，生物时间）。不上屏，从 FACTS 读，不在别处手写 */
export const COUNT_DELAY_S = Number(FACTS.countDelayS.value), COUNT_WINDOW_S = Number(FACTS.countWindowS.value);

/** P90 数据卡的纵轴范围与刻度（毫秒）。界面、检查脚本、出处表共用这一份 */
export const P90_AXIS = { lo: 96, hi: 116, ticks: [100, 105, 110, 115] };

/** 画面里允许出现、但不属于论文数据的数字（版面、倍率、比例尺、年份、图号等） */
export const ALLOWED_NON_PAPER = ['1/8', '1/20', '1/40', '1/6', '500', '2025', '90', '4', '3', '2', '1', '0', '10.1101/2025.03.15.641656'];
