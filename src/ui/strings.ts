// 界面层的全部固定文案（字幕在 data/captions.json）。字体子集脚本会扫描这里的字符。
export const STR = {
  simZh: '示意模拟，非实验数据',
  simEn: 'Illustrative simulation, not experimental data',
  simBgZh: '背景放电为示意模拟',
  simBgEn: 'Background firing is an illustrative simulation',
  slow: ['慢放', 'Slow motion'],
  tissueZh: '脑类器官切片，由人类干细胞培育',
  tissueEn: 'Brain organoid slice, grown from human stem cells',
  flashZh: '每次闪光 = 一次放电（模拟）',
  flashEn: 'Each flash = one simulated spike',
  chipZh: '芯片：MaxOne 高密度微电极阵列（MaxWell Biosystems）',
  chipEn: 'Chip: MaxOne high-density microelectrode array (MaxWell Biosystems)',
  countZh: 'A 区放电计数（模拟）',
  countEn: 'Simulated spike count, zone A',
  siteZh: '刺激位',
  siteEn: 'Stimulation site',
  chapters: [['位置', 'Where'], ['数量', 'How many'], ['节律', 'In what rhythm']],
  scale: '500 µm',
  paperTagZh: '论文报告',
  paperTagEn: 'Reported in the paper',
  paperTitleZh: '较长的放电间隔（第 90 百分位，P90）',
  paperTitleEn: 'Longer gaps between spikes (90th percentile, P90)',
  rewardZh: '“奖励”刺激', rewardEn: '“Reward” stimulation',
  punishZh: '“惩罚”刺激', punishEn: '“Punishment” stimulation',
  beforeZh: '刺激前', beforeEn: 'Before',
  afterZh: '刺激后', afterEn: 'After',
  axisZh: '纵轴不从 0 开始', axisEn: 'Axis does not start at zero',
  paperSrcZh: '论文 Fig 3d，5 个样本的汇总值；论文报告 p = 0.031（Wilcoxon 检验）',
  paperSrcEn: 'Paper Fig. 3d, summary of 5 samples; reported p = 0.031 (Wilcoxon test)',
  ms: 'ms',
  paperPreZh: 'bioRxiv 预印本，未经同行评审',
  paperPreEn: 'bioRxiv preprint, not peer reviewed',
  namingZh: '“奖励”“惩罚”是论文对两种刺激模式的命名',
  namingEn: '“Reward” and “punishment” are the paper’s names for two stimulation patterns',
  endTitleZh: '三次翻译',
  endTitleEn: 'Three Translations',
  endRows: [
    ['研究', 'Research', 'Chen H. et al., bioRxiv 2025, doi:10.1101/2025.03.15.641656', ''],
    ['实验平台', 'Platform', 'MaxWell MaxOne HD-MEA', ''],
    ['说明', 'Notes', '预印本，未经同行评审。数字取自论文，实验结果注明图号；放电与计数为示意模拟。',
      'Preprint, not peer reviewed. Numbers are taken from the paper; each result cites its figure. Firing and spike counts are simulated.'],
  ],
  endMadeZh: '可视化制作：脑际芯云',
  endMadeEn: 'Visualization by Brain Intelli',
  hint: '空格 播放/暂停　← → 前后 1 秒　点击芯片：发一次脉冲',
  chapterAll: ['位置 · 数量 · 节律', 'Where · How many · In what rhythm'],
  // —— 故事网页的播放控件（不进导出的画面）——
  player: {
    // 八章：时间条上的八段。第三、四、五章就是“三次翻译”
    chapters: [
      ['组织与芯片', 'Tissue and chip'], ['开局之前', 'Before the game'], ['位置', 'Where'], ['数量', 'How many'],
      ['节律', 'In what rhythm'], ['论文报告', 'Reported in the paper'], ['玩家与裁判', 'Players and a judge'], ['一套编码', 'One code'],
    ],
    // 语言按钮：中、EN 各写给自己的读者；第三个按钮跟着界面语言写（中文、双语界面里是“双语”，英文界面里是 Both）
    langZh: '中', langEn: 'EN', langBoth: ['双语', 'Both'],
    // 三个语言按钮的读屏名，不随界面语言变：每种读者都听得出自己要的那一个
    langNameZh: ['中文', 'Chinese'], langNameEn: 'English', langNameBoth: ['中英双语', 'Chinese and English'],
    langAria: ['文字语言', 'Text language'],
    play: ['播放', 'Play'], pause: ['暂停', 'Pause'],
    // 声音按钮：读屏名固定为“声音”，开没开由 aria-pressed 说；看得见的字写出现在的状态
    sound: ['声音', 'Sound'], soundOff: ['声音：关', 'Sound: off'], soundOn: ['声音：开', 'Sound: on'],
  },
  // —— 灰模（M1a）里画布上的标注。每条是 [中文, 英文] ——
  sk: {
    draft: ['灰模（草稿）：只用来确认顺序与节奏', 'Animatic draft: for checking order and pacing only'],
    shot: ['镜', 'Shot'],
    finalNote: ['成片里这一镜是斜俯视的三维近景', 'In the final film this shot is an oblique 3D close-up'],
    electrodes: ['个电极', 'electrodes'],
    tissue: ['组织', 'Tissue'],
    electrodeRow: ['电极', 'Electrodes'],
    computer: ['计算机', 'Computer'],
    rules: ['规则', 'Rules'],
    speak: ['说：电刺激', 'Speak: stimulation'],
    listen: ['听：记录放电', 'Listen: recorded firing'],
    commands: ['刺激指令', 'Stimulation commands'],
    records: ['放电记录', 'Firing records'],
    first: ['先放电', 'Fires first'],
    mapStim: ['一次测绘用的刺激', 'One mapping stimulus'],
    later: ['后响应', 'Responds later'],
    zone: ['读出区', 'Readout zone'],
    site: ['刺激位', 'Stimulation site'],
    dealOne: ['电脉冲打在这一处 = 这张牌', 'A pulse at this site = this card'],
    window: ['计数窗（模拟）', 'Counting window (simulated)'],
    played: ['打出', 'Played'],
    dealt: ['这一轮发出的三张牌', 'The three cards dealt this round'],
    spikes: ['次放电', 'spikes'],
    firesMost: ['放电最多', 'Fires most'],
    playedCard: ['打出的牌', 'Card played'],
    highest: ['这一轮最大的牌', 'Highest card this round'],
    verdictWrong: ['不是最大的那张：按规则算“错”', 'Not the highest card: counted as “wrong”'],
    verdictRight: ['正是最大的那张：按规则算“对”', 'The highest card: counted as “correct”'],
    picked: ['这一轮是挑选出来的示意片段', 'This round is a hand-picked illustrative clip'],
    fixed: ['固定节律，50 Hz，各刺激位同步', 'Fixed pattern, 50 Hz, all sites in sync'],
    random: ['间隔与强度都随机', 'Random intervals and strengths'],
    stimRow: ['刺激强度（全部刺激位）', 'Stimulation strength (all sites)'],
    oneSec: ['1 秒', '1 s'],
    fireRow: ['放电（示意）', 'Firing (illustrative)'],
    eachRound: ['每一轮：发牌、计数、刺激', 'Each round: deal, count, stimulate'],
    roundUnit: ['轮', 'rounds'],
    before: ['打牌前', 'Before the card sessions'],
    after13: ['13 天后', 'After 13 days'],
    sttcTitle: ['高度同步的单元对', 'Tightly synchronized unit pairs'],
    sttcThr: ['（STTC > {v}）', ' (STTC > {v})'],
    sttcSrc: ['数字出自论文 Fig 3i', 'Numbers from paper Fig. 3i'],
    sttcNote1: ['同步放电的统计配对，非新长出的连接', 'Statistical pairs of synchronized firing, not new connections'],
    sttcNote2: ['此项比较，论文未报告不打牌的对照组', 'For this measure, the paper reports no comparison group that did not play'],
    sttcIll: ['点的位置和配对为示意', 'Dot positions and pairings are illustrative'],
    unitGloss: ['单元：电极记录到的一个放电来源', 'Unit: one firing source picked up by the electrodes'],
    sttcGloss: ['STTC：衡量两个单元放电有多同步的指标', 'STTC: a measure of how synchronized two units are'],
    // —— 镜 11 成片：按面积比例的计数图 ——
    pairGloss: ['单元对：任意两个单元都算一对', 'Unit pair: any two units count as a pair'],
    inSync: ['白块 = 高度同步的单元对', 'White block = pairs in tight sync'],
    allPairs: ['整块底板 = 全部单元对', 'Whole panel = all unit pairs'],
    toScale: ['面积按比例绘制', 'Areas drawn to scale'],
    player: ['玩家', 'Player'],
    judge: ['裁判', 'Judge'],
    compares: ['比较两张牌', 'Compares the two cards'],
    relays: ['转达', 'Relays'],
    legendStim: ['刺激（芯片写入）', 'Stimulation (written by the chip)'],
    legendCount: ['放电计数（芯片读出）', 'Spike counts (read by the chip)'],
    judgeFlow: ['两张牌变成对裁判 A 区（玩家 1）、B 区（玩家 2）的刺激', 'The two cards become stimulation of the judge’s zones A (Player 1) and B (Player 2)'],
    judgeFlow2: ['哪一区放电多，那一方就收到“奖励”刺激', 'The player whose zone fires more receives “reward” stimulation'],
    never: ['组织之间互不相连', 'The tissues are never connected to each other'],
    through: ['每个信号都经过计算机', 'Every signal passes through the computer'],
    schematic: ['示意图', 'Schematic'],

    // —— 镜 3 成片新增的文字写在这一行下面 ——
    //

    // —— 镜 4 成片新增的文字写在这一行下面 ——
    //

    // —— 镜 5–6 成片新增的文字写在这一行下面 ——
    //

    // —— 镜 7 成片新增的文字写在这一行下面 ——
    ruleWrong: ['按规则算“错”', 'Counted “wrong” by the rule'], // 判定只留结论：“不是最大的那张”已经由画面（两张牌之间划掉的等号）说了
    ruleRight: ['按规则算“对”', 'Counted “correct” by the rule'],
    //

    // —— 镜 9 成片新增的文字写在这一行下面 ——
    //

    // —— 镜 12 成片新增的文字写在这一行下面 ——
    comparesCounts: ['比较两区的放电次数', 'Compares the two zones’ spike counts'],

    // —— 镜 13 成片新增的文字写在这一行下面 ——
    //
  },
};
