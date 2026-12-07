// 交付前的自动检查：措辞红线、字幕行宽与停留时长、字号下限、上屏数字出处、渲染代码的确定性。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

let fail = 0;
const bad = (m) => { console.log('  ✗ ' + m); fail++; };
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
// 去掉注释：只认行首或空白之后的 //，不误伤 'http://…' 这样的字符串
const noComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

// —— 取出全部上屏文字：字幕 + 界面文案（直接读对象，不靠正则猜引号）——
const captions = JSON.parse(readFileSync('src/data/captions.json', 'utf8'));
// 精简版字幕（captions.short.json）只作存档，不再导出：行宽和时间表不查它；
// 但它还能用 ?cut=short 放出来，所以措辞红线、引号、“论文报告”起头这三项照查
const captionsShort = JSON.parse(readFileSync('src/data/captions.short.json', 'utf8'));
const capSets = [['', captions]];
const wordSets = [...capSets, ['精简版 ', captionsShort]];
const { STR } = await import('../src/ui/strings.ts');
const uiText = [];
(function collect(v) { if (typeof v === 'string') uiText.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(collect); })(STR);
const texts = [...wordSets.flatMap(([tag, set]) => set.flatMap((c) => [[tag + c.id, c.zh], [tag + c.id, c.en]])), ...uiText.map((t) => ['strings.ts', t])];

// 1) 禁用词：不得暗示“学会了”、不得出现正确率、不得写因果、统计配对不叫连接
console.log('措辞红线');
const BAN_ZH = ['相连', '直连', '连线', '连通', '学会', '掌握', '赢', '输', '理解', '思考', '意识', '找到', '磨合出', '导致', '证明', '学习', '记住', '训练出', '智能',
  '正确率', '准确率', '成功率', '胜率', '命中率', '得分', '连接', '使得', '引起', '造成', '因此', '所以', '进步', '%', '％', '百分之'];
// 英文按“整词及其全部变形”逐个写明，避免 win 误伤 window，也避免漏掉 caused / proved / won
const BAN_EN = [
  ['learn', /\blearn(s|ed|t|ing|er|ers)?\b/i], ['master', /\bmaster(s|ed|ing|y)?\b/i],
  ['win', /\b(win|wins|won|winning|winner|winners)\b/i], ['lose', /\b(lose|loses|lost|losing|loser)\b/i],
  ['understand', /\b(understand|understands|understood|understanding)\b/i], ['figure out', /\bfigur(e|es|ed|ing) out\b/i],
  ['cause', /\b(cause|causes|caused|causing|causal|causally)\b/i], ['prove', /\b(prove|proves|proved|proven|proving|proof)\b/i],
  ['lead to', /\b(lead|leads|led|leading) to\b/i], ['result in', /\bresult(s|ed|ing)? in\b/i], ['due to', /\bdue to\b/i], ['induce', /\binduc(e|es|ed|ing)\b/i],
  ['remember', /\bremember(s|ed|ing)?\b/i], ['think', /\b(think|thinks|thought|thinking)\b/i], ['taught', /\b(teach|teaches|taught|teaching)\b/i],
  ['accuracy', /\baccura(cy|te|tely)\b/i], ['success rate', /\bsuccess(ful|fully)?\b/i], ['score', /\bscor(e|es|ed|ing)\b/i],
  ['improve', /\bimprov(e|es|ed|ing|ement|ements)\b/i], ['better at', /\bbetter at\b/i], ['performance', /\bperform(s|ed|ing|ance)?\b/i],
  ['intelligence', /\bintelligen(ce|t|tly)\b/i], ['conscious', /\bconscious(ness|ly)?\b/i],
  ['connect', /\b(inter)?connect(s|ed|ing|ion|ions|ivity)?\b/i], ['link', /\blink(s|ed|ing)?\b/i], ['wiring', /\b(wire|wires|wired|wiring|rewire|rewired|rewiring)\b/i], ['synapse', /\bsynap\w*/i],
];
// 例外只有几句否定句，原文逐字匹配：同步配对“不是新长出的连接”；组织之间“互不相连”
const ALLOW_PHRASES = ['非新长出的连接', 'not new connections', '它们互不相连', '组织之间互不相连', 'never connected to each other', 'They are never connected;']; // 最后一条是精简版字幕 s12c 的写法
for (const [where, raw] of texts) {
  const t = ALLOW_PHRASES.reduce((x, ph) => x.split(ph).join(' '), raw);
  for (const w of BAN_ZH) if (t.includes(w)) bad(`${where}：出现禁用词“${w}”（${t.slice(0, 24)}）`);
  for (const [w, re] of BAN_EN) if (re.test(t)) bad(`${where}: banned word "${w}" (${t.slice(0, 40)})`);
}
// “奖励”“惩罚”是论文对两种刺激模式的命名：上屏时一律带引号
for (const [where, raw] of texts) {
  // 只认成对的弯引号；去掉带引号的之后，剩下的文字里不许再有这些词或它们的变体
  const rest = raw.replace(/“(奖励|惩罚)”|“(reward|punishment)”/gi, ' ');
  if (/奖|惩|罚|reward|punish|penal/i.test(rest)) bad(`${where}：“奖励”“惩罚”/ “reward” “punishment” 没带引号（${raw.slice(0, 30)}）`);
}
// 讲实验结果的字幕必须以“论文报告”起头，不用片子自己的口吻下结论
for (const [tag, set] of wordSets) for (const id of ['s10', 's11']) {
  const c = set.find((x) => x.id === id);
  if (!c.zh.startsWith('论文报告')) bad(`${tag}${id}：中文没有以“论文报告”起头`);
  if (!c.en.startsWith('The paper reports')) bad(`${tag}${id}: English does not start with "The paper reports"`);
}
// 上屏文字只许写在 captions.json 和 strings.ts 里，这样上面的检查才扫得全
for (const f of ['src/ui/ui.ts', 'src/ui/sketch.ts', 'src/ui/player.ts', ...walk('src/timeline'), ...walk('src/audio'), 'src/main.ts', 'index.html']) {
  const m = noComments(readFileSync(f, 'utf8')).replace(/new Error\([^)]*\)/g, '').match(/['"`>][^'"`<>\n]*\p{Script=Han}[^'"`<>\n]*/u);
  if (m && !f.endsWith('main.ts') && !f.endsWith('index.html')) bad(`${f}：代码里直接写了上屏中文（${m[0].slice(0, 20)}），应放进 strings.ts`);
}

// 英文版（lang=en）：每条文案都要有英文那一半，英文里不能混进汉字
console.log('英文版文案');
{
  const HAN = /\p{Script=Han}/u;
  const needEn = (where, zh, en) => { if (!en) bad(`${where}：缺英文（${zh.slice(0, 16)}）`); else if (HAN.test(en)) bad(`${where}：英文里有汉字（${en.slice(0, 24)}）`); };
  for (const [tag, set] of wordSets) for (const c of set) needEn(tag + c.id, c.zh, c.en);
  for (const [k, v] of Object.entries(STR)) if (k.endsWith('Zh')) needEn('strings.ts ' + k, v, STR[k.slice(0, -2) + 'En']);
  for (const [k, v] of Object.entries(STR)) if (Array.isArray(v) && typeof v[0] === 'string') needEn('strings.ts ' + k, v[0], v[1]);
  STR.chapters.forEach((p, i) => needEn(`strings.ts chapters[${i}]`, p[0], p[1]));
  for (const [k, v] of Object.entries(STR.sk)) needEn('strings.ts sk.' + k, v[0], v[1]);
  // 落版的表：左栏要有英文名；右栏的值如果含汉字，就要有英文那一份
  for (const [zh, enK, v, v2] of STR.endRows) { needEn('strings.ts endRows ' + zh, zh, enK); if (HAN.test(v)) needEn('strings.ts endRows ' + zh + ' 的内容', v, v2); }
}

const { buildSchedule, FADE_IN, FADE_OUT, SHOT_DEFS, readSeconds, END_LEAD, END_CARD } = await import('../src/timeline/film-schedule.ts');
// 2) 字幕行宽：中文每行不超过 16 个全角字宽（西文字符按半个计），最多两行
console.log('字幕行宽');
const width = (s) => [...s].reduce((a, ch) => a + (ch.codePointAt(0) > 0x2e7f || '“”‘’…—'.includes(ch) ? 1 : 0.5), 0);
for (const [tag, set] of capSets) for (const c of set) {
  const lines = c.zh.split('\n');
  if (lines.length > 2) bad(`${tag}${c.id}：中文超过两行`);
  for (const l of lines) if (width(l) > 16) bad(`${tag}${c.id}：“${l}” 宽 ${width(l)} > 16`);
  // 阅读时间下限（秒）：汉字数 ÷ 5 + 英文词数 ÷ 3，且不少于 3
  c.minSeconds = readSeconds(c); // 和时间表用同一个公式
}
for (const [tag, set] of capSets) console.log(`  ${tag}各条字幕最短停留（合计 ${set.reduce((a, c) => a + c.minSeconds, 0).toFixed(1)}s）：` + set.map((c) => `${c.id} ${c.minSeconds.toFixed(1)}s`).join('，'));

// 2b) 停留时长：按“完全显示”的时间算（出入时刻之差减去淡入淡出），不得短于上面的下限
console.log('字幕停留时长');
const { CUES, CUE_FADE_IN, CUE_FADE_OUT } = await import('../src/timeline/m0-cues.ts');
if (!CUES.length) bad('m0-cues.ts 里没有任何字幕时刻');
for (const q of CUES) {
  const need = captions.find((c) => c.id === q.id)?.minSeconds;
  const full = q.out - q.in - CUE_FADE_IN - CUE_FADE_OUT;
  if (need === undefined) bad(`${q.id}：时间线用了不存在的字幕`);
  // M0 片段已存档，不再导出；之后改了字幕它可能不够长，只提示不判失败
  else if (full + 1e-9 < need) console.log(`  提示：M0 片段里的 ${q.id} 完全显示 ${full.toFixed(2)}s，按现在的字幕需要 ${need.toFixed(2)}s（M0 不再导出，不影响全片）`);
}
for (let i = 1; i < CUES.length; i++) if (CUES[i].in < CUES[i - 1].out) bad(`${CUES[i].id} 在 ${CUES[i - 1].id} 还没退场时就入场了`);
// 全片（灰模）的时间表：每条字幕都要用到，完全显示的时间不短于下限，前后不重叠，且都落在自己的镜头里
for (const [tag, set] of capSets) {
  const S = buildSchedule(set);
  console.log(`  ${tag || '现有字幕 '}全片 ${S.duration.toFixed(2)}s（镜 13 在 ${S.endCard.toFixed(2)}s 结束，之后拉起 ${END_LEAD}s 接落版 ${END_CARD}s），${S.shots.length} 镜`);
  if (S.cues.length !== set.length || SHOT_DEFS.flatMap((d) => d.caps).join() !== set.map((c) => c.id).join()) bad(`${tag}时间表没有按顺序用到全部字幕`);
  for (const q of S.cues) {
    const need = set.find((c) => c.id === q.id).minSeconds, full = q.out - q.in - FADE_IN - FADE_OUT;
    if (full + 1e-9 < need) bad(`${tag}${q.id}：完全显示 ${full.toFixed(2)}s，少于下限 ${need.toFixed(2)}s`);
  }
  for (let i = 1; i < S.cues.length; i++) if (S.cues[i].in < S.cues[i - 1].out) bad(`${tag}${S.cues[i].id} 在 ${S.cues[i - 1].id} 还没退场时就入场了`);
  for (const sh of S.shots) for (const q of sh.cues) if (q.in < sh.t0 || q.out > sh.t1) bad(`${tag}${q.id} 超出了镜 ${sh.n} 的起止`);
}

// 2b') 镜 8 的长度跟着它的两条字幕走：示意数据和慢放小窗够不够放这么长，在这里先查（余量是影片秒）
{
  const { rhythmRoom } = await import('../src/timeline/shot8.ts');
  const room = rhythmRoom(buildSchedule(captions).shots.find((x) => x.key === 'rhythm'));
  console.log('  镜 8 各项余量：' + room.map((r) => `${r.what} ${r.room.toFixed(2)}s`).join('，'));
  for (const r of room) if (r.room < 0) bad(`镜 8 比它的 ${r.what} 长了 ${(-r.room).toFixed(2)}s：缩短 s08a / s08b，或加长 src/sim/rhythm.ts 里的那一段再重新烘焙`);
}

// 2c) 字号下限：1080p 画面上任何文字不小于 20 px（牌面在静止时按 0.94 倍显示，24 px 的角标实际约 22.6 px）
console.log('字号下限');
for (const f of ['src/ui/style.css', 'src/ui/ui.ts']) {
  for (const m of readFileSync(f, 'utf8').matchAll(/font-size['"]?\s*:\s*(\d+(?:\.\d+)?)(px)?/g)) if (Number(m[1]) < 20) bad(`${f}：字号 ${m[1]} px 小于 20`);
}
// 画布上的字（灰模和成片镜头都在 src/timeline 里）：写死的字号逐个查；按比例缩放的字由 sketch.ts 在运行时拦（小于 20 直接报错）
for (const f of walk('src/timeline')) {
  for (const m of noComments(readFileSync(f, 'utf8')).matchAll(/\bsize:\s*(\d+(?:\.\d+)?)\b/g)) if (Number(m[1]) < 20) bad(`${f}：字号 ${m[1]} px 小于 20`);
}
// 牌面是整体缩放的：成片镜头里写死的缩放倍率 × 牌面角标字号不得小于 20（灰模镜头的牌另画在画布上，由 sketch.ts 拦）
{
  const idx = Number(readFileSync('src/ui/style.css', 'utf8').match(/\.idx\s*\{[^}]*font-size:\s*(\d+(?:\.\d+)?)px/)?.[1]);
  if (!idx) bad('style.css 里找不到牌面角标（.idx）的字号');
  for (const f of walk('src/timeline').filter((f) => !f.endsWith('animatic.ts'))) {
    // 写成 lerp(途中, 停稳) 的，查停稳时的倍率；滑入途中是动画过程，不需要读
    for (const m of noComments(readFileSync(f, 'utf8')).matchAll(/\bscale:\s*(?:lerp\(\s*[\d.]+\s*,\s*)?(\d+(?:\.\d+)?)\b/g)) if (Number(m[1]) * idx < 20) bad(`${f}：牌面缩放 ${m[1]} × 角标 ${idx} px 小于 20`);
  }
}
if (!/size < 20\) throw/.test(readFileSync('src/ui/sketch.ts', 'utf8'))) bad('sketch.ts 里拦截小字号的检查不见了');

// 3) 数字出处：字幕和界面文案里的每个数字都要能在 data/paper.ts 里找到
console.log('数字出处');
const { FACTS, ALLOWED_NON_PAPER, PAPER } = await import('../src/data/paper.ts');
const known = new Set(Object.values(FACTS).flatMap((f) => f.value.split(/\s*\/\s*/)));
const allowed = new Set(ALLOWED_NON_PAPER);
for (const [where, raw] of texts) {
  if (/[０-９]/.test(raw)) bad(`${where}：用了全角数字（${raw.slice(0, 20)}）`);
  const text = raw.split(PAPER.doi).join(' '); // 只把 DOI 本身拿掉，同一句里的其他数字照查
  for (const m of text.matchAll(/\d+(?:,\d{3})*(?:\.\d+)?(?:\/\d+)?/g)) {
    if (!known.has(m[0]) && !allowed.has(m[0])) bad(`${where}：数字 ${m[0]} 不在出处表里（${raw.slice(0, 24)}）`);
  }
}
// 出处表是从 paper.ts 生成的，改了 paper.ts 没重新生成的话，表就过时了
{ const r = spawnSync(process.execPath, ['scripts/facts-table.mjs', '--check'], { encoding: 'utf8' }); if (r.status !== 0) bad((r.stdout || r.stderr).trim()); }
// 界面代码里不许手写论文数值：数据卡必须从 FACTS 读
for (const file of ['src/ui/ui.ts', 'src/ui/sketch.ts', ...walk('src/timeline'), ...walk('src/audio')]) {
  const code = noComments(readFileSync(file, 'utf8'));
  for (const f of Object.values(FACTS)) for (const v of f.value.split(/\s*\/\s*/)) {
    if (!/\d\.\d|,\d{3}/.test(v) || v.replace(/\D/g, '').length < 3) continue; // 0.4 这样的短数字和版面参数分不开，不在这里查
    const bare = v.replace(/,/g, '');
    // 前后不能再挨着数字或小数点，免得 0.4 误伤 0.45 这样的版面参数
    if (new RegExp(`(?<![\\d.])${bare.replace('.', '\\.')}(?![\\d.])`).test(code) || code.includes(v)) bad(`${file} 里手写了论文数值 ${v}`);
  }
}

// 4) 确定性：除 main.ts 的时钟适配器外，任何地方不得读墙钟、用非种子随机数或 CSS 动画
console.log('确定性');
const CLOCKS = ['Math.random', 'Date.now', 'performance.now', 'new Date(', 'Date()', 'requestAnimationFrame', 'setTimeout', 'setInterval',
  'getRandomValues', 'randomUUID', 'THREE.Clock', '.animate(', 'style.transition', 'style.animation', 'animation:', 'transition:'];
for (const f of [...walk('src').filter((f) => f.endsWith('.ts') && !f.endsWith('main.ts')), 'scripts/bake.ts']) {
  const src = noComments(readFileSync(f, 'utf8'));
  for (const pat of CLOCKS) if (src.includes(pat)) bad(`${f} 使用了 ${pat}`);
}
if (/animation\s*:|transition\s*:|@keyframes/.test(readFileSync('src/ui/style.css', 'utf8'))) bad('style.css 里有 CSS 动画或过渡');
// 烘焙文件和它的哈希要对得上
const simHash = createHash('sha256').update(readFileSync('public/baked/sim.json')).digest('hex');
if (simHash !== readFileSync('public/baked/sim.sha256', 'utf8').trim()) bad('public/baked/sim.json 与 sim.sha256 对不上，重新运行 npm run bake');
// 声音小样（out/audio 不进 git，没有就不查）：要和现在的烘焙数据、和它自己的记录对得上
if (existsSync('out/audio/m1b-sample.json') && existsSync('out/audio/m1b-sample.wav')) {
  const a = JSON.parse(readFileSync('out/audio/m1b-sample.json', 'utf8'));
  if (a.simSha256 !== simHash) bad('声音小样不是照现在的烘焙数据做的，重新运行 npm run audio:sample');
  if (a.sha256 !== createHash('sha256').update(readFileSync('out/audio/m1b-sample.wav')).digest('hex')) bad('out/audio/m1b-sample.wav 与 m1b-sample.json 记的哈希对不上，重新运行 npm run audio:sample');
}

// 全片声轨：要是照现在的画面做的（声音事件重新排一遍，和记录比）
if (existsSync('public/audio/film.json')) {
  console.log('声轨与画面');
  const r = spawnSync('node', ['scripts/build-audio.ts', '--stale'], { encoding: 'utf8' });
  // 自己写的报错（console.error）是最后一行；没接住的异常（比如镜 4 的种子对不上）最后一行是 Node 的版本号，要找“…Error: ”那一行
  if (r.status !== 0) { const lines = (r.stderr || r.stdout).trim().split('\n'); bad(lines.find((l) => /^\w*Error: /.test(l)) ?? lines.pop()); }
}

console.log(fail ? `\n${fail} 项未通过` : '\n全部通过');
process.exit(fail ? 1 : 0);
