# 三次翻译 / Three Translations

**为预印本 _MAIS: an in-vitro sandbox enables adaptive neuromodulation via scalable neural interfaces_（Chen H. et al., bioRxiv 2025）做的可视化动画，画面全部由代码生成。**

[高清视频下载](https://github.com/brainintelli/MAIS-Three-Translations/releases) · [bioRxiv 上的预印本](https://doi.org/10.1101/2025.03.15.641656) · [仓库里的预印本 PDF](paper/) · [English](README.md)

https://github.com/user-attachments/assets/2ea3e7a3-9bee-4f81-80a4-c51c8d30f023

全片 2 分 28 秒，没有旁白，用字幕和画面讲论文里的“打牌”流程。全片只讲一件事：活组织和计算机之间需要一套共同的编码。论文的闭环有三个模块（刺激编码、响应解码、自适应反馈），片子把它们读作三次翻译：电脉冲打在**哪里**、随后放电**多少**次、之后的刺激是什么**节律**。

每一帧都由代码画出：三维场景用 three.js，上面叠一层 HTML 和 SVG，画字幕、标注和卡片。画面是时间的纯函数：在同一台机器上，同一时刻永远渲染出同样的像素。故事网页和导出的视频用的是同一条时间线。

![开场：芯片上的人类神经组织，一张牌化成一次刺激](media/01-opening.jpg)

## 八章

| 章 | 讲什么 | 时间 |
|---|---|---|
| 1 组织与芯片 | 一张牌、一次刺激、一次计数；整片芯片；组织、电极、计算机三层 | 0:00–0:20 |
| 2 开局之前 | 先测出谁先放电、谁后响应；刺激位和读出区 | 0:20–0:36 |
| 3 位置 | 发牌：电脉冲打在哪，就是哪张牌 | 0:36–0:43 |
| 4 数量 | 出牌：哪个区放电最多，就算打出那个区的牌；规则 | 0:43–1:00 |
| 5 节律 | 论文称为“奖励”“惩罚”的两种刺激；240 轮 | 1:00–1:18 |
| 6 论文报告 | 两项结果，做成带图号的卡片 | 1:18–1:47 |
| 7 玩家与裁判 | 三块芯片：计算机当裁判，然后第三块组织当裁判 | 1:47–2:10 |
| 8 一套编码 | 回到开场那一幕，三个词落下，落版 | 2:10–2:28 |

![出牌：放电最多的区打出它的牌](media/06-playing.jpg)

## 证据边界

看片时请记住这几条。

- **画面里的放电是示意模拟，不是实验数据。** 片中每一次放电、每一个计数、每一次对刺激的反应，都出自为这部片子写的一个小模拟。凡是这样的画面，角上都有标注。
- **模拟里没有任何学习机制。** 没有任何东西因为“奖励”“惩罚”或轮数而改变。
- **有些片段是挑出来或排出来的，为的是让画面看得清。** 有几个镜头的随机种子是从很多个里挑的，所以它们是示意，不是典型的一次。第 5 章里两种刺激下的放电是排出来的：每个细胞在两段里放电次数相同，“奖励”一段排在刺激的节拍上，“惩罚”一段随机散开，因为论文没有报告刺激期间组织放电多少。
- **论文的实验结果只出现在两张结果卡上**（第 6 章），每张都注明图号。设备和流程的数字（26,400 个电极、50 Hz、240 轮）也取自论文。[docs/数字出处表.md](docs/数字出处表.md) 列出了每个数字出自预印本的哪一页。
- **预印本未经同行评审。** 片子只用“论文报告……”的口吻转述结果，自己不说组织“学会了”“赢了”或“理解了”，不出现正确率，也不讲因果。
- **“奖励”“惩罚”是论文对两种刺激模式的命名**，上屏一律带引号。
- **高度同步的单元对是统计上的配对，不是实际的连接。** 这一项比较，论文没有报告不打牌的对照组；卡片上写明了这一点。
- **几块组织之间从不相连。** 多人那一章里，每个信号都经过计算机。画面上的三块芯片是同一份示意组织布局，转过、镜像过的三种摆法。
- 芯片是 MaxWell Biosystems 的 MaxOne 高密度微电极阵列，是商用产品。

![P90 结果卡，带图号和预印本说明](media/10-reported-in-the-paper.jpg)

## 怎么看

- **视频**：本页顶部可以直接播放英文版（720p）。GitHub 的播放器默认静音，要听声音请在播放器上打开。1080p 的高清文件挂在[最新的 release](https://github.com/brainintelli/MAIS-Three-Translations/releases) 上。
- **网页**：在本机构建后打开（见下）。页面有章节时间条、播放暂停、语言切换（中文、英文、双语）和声音开关（默认关）。

![第 7 章：第三块组织坐上裁判的位置，每个信号都经过计算机](media/12-players-and-a-judge.jpg)

## 在本机运行

需要 Node.js 24 或更高版本。

```bash
npm ci
npm run build
npm run preview
```

然后打开 http://localhost:5184。按键：空格播放和暂停，左右方向键前后 1 秒，逗号和句号逐帧，数字键 1–8 跳到对应的章。

页面打开就开始播放。常用的网址参数：`?lang=en`（只有英文）、`?lang=zh`（只有中文）、`?lang=both`（默认，中英双语）、`?t=42`（停在第 42 秒）、`?t=42&play`（从第 42 秒放起）。

## 自己导出视频

导出需要 ffmpeg 和 Google Chrome，只在 macOS 加苹果显卡上跑过。在别的系统上，要改 `export/render.mjs` 里的三处：Chrome 的路径（`CHROME`）、启动参数 `--use-angle=metal`、检查显卡是不是苹果的那一行。`scripts/smoke.mjs`、`scripts/player-check.mjs`、`scripts/fps.mjs` 用的是同一个 Chrome 路径。

```bash
npm run audio                                                  # 合成声轨 → out/audio/film.wav、public/audio/film.m4a
npm run build
npm run export:en                                              # 逐帧导出，无声 → out/film-en.mp4
node scripts/mux-film.mjs out/film-en.mp4 out/film-en-sound.mp4   # 配上声轨
npm run verify:en                                              # 同一帧无论怎么渲染，像素都一致
npm run check:flash:en                                         # 对导出的视频做闪烁安全检查
```

`npm run audio` 会重写仓库里的 `public/audio/film.m4a` 和 `public/audio/film.json`；ffmpeg 版本不同时，编码出来的字节可能和仓库里的不一样。

去掉 `:en` 和 `-en` 就是中英双语版。`npm run check` 跑文字和代码检查（措辞规则、字幕停留时长、字号下限、数字出处、确定性、声轨是否跟得上画面）。

像素哈希只能在同一种显卡导出的结果之间比较。

## 代码结构

- `src/sim/`：组织的布局和示意放电模型；`scripts/bake.ts` 在构建时把它烘焙成 `public/baked/sim.json`
- `src/world/`、`src/post/`：三维画面（电极阵列、组织、神经突、胞体）和后期
- `src/ui/`：字幕、标注、牌、数据卡、落版、播放控件，以及全部上屏文字（`strings.ts`）
- `src/timeline/`：每个时刻画面是什么。大致一个镜头一个文件，时长按字幕的阅读时间排
- `src/audio/`：声轨，由代码直接从画面合成：每一次放电一粒声音，每一次刺激一声短音，计数时有很轻的嗒声，下面垫一层很轻、没有音高的底声。没有采样，也没有音乐。
- `src/data/paper.ts`：画面上每一个论文数字的来源；`src/data/captions.json`：全部字幕
- `export/render.mjs`：逐帧导出、静帧、可复现性检查

源码注释是中文，里面会提到制作阶段的代号（M0、M1a、M1b、M2）和制作过程中审查意见的编号。

## 引用

使用或讨论这部可视化时，请引用它所讲的预印本：

> Chen H., Chen F., Chen X., Liu Y., Xu J., Li J., et al. MAIS: an in-vitro sandbox enables adaptive neuromodulation via scalable neural interfaces. bioRxiv 2025.03.15.641656 (2025). https://doi.org/10.1101/2025.03.15.641656

机器可读的条目见 [CITATION.cff](CITATION.cff)。

## 许可

- **代码**（`src/`、`scripts/`、`export/` 和构建配置，下一条列出的字幕和上屏文字除外）：MIT，见 [LICENSE](LICENSE)。
- **影片及其内容**（渲染出的视频、静帧、声轨，以及 `src/data/captions.json`、`src/data/captions.short.json` 和 `src/ui/strings.ts` 里的字幕和上屏文字）：CC BY-NC-ND 4.0，见 [LICENSE-CONTENT](LICENSE-CONTENT)。也就是说：代码可以拿去用、拿去改，包括做你自己的片子；这部片子可以原样转发，限非商业用途；不能发布改过内容或改过字幕的版本。
- **本仓库里其余自己写的东西**（文档，以及 `public/baked/`、`public/audio/film.json` 这类生成的数据）：MIT，另有说明的除外。
- **`paper/` 里的预印本 PDF** 版权属于论文作者，按作者选定的 CC BY-NC-ND 4.0 许可分发，见 [paper/README.md](paper/README.md)。
- **字体**沿用各自的许可；**Brainintelli（脑际芯云）的名称和标志**不开放使用。见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

可视化制作：脑际芯云（Brainintelli）。
