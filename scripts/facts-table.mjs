// 从 data/paper.ts 生成“数字出处表”，保证表和画面用的是同一份数据。
import { readFileSync, writeFileSync } from 'node:fs';
// 带 --check 时不写文件，只看现在的表是不是和 paper.ts 一致（npm run check 用），不一致就以非零状态退出
const { FACTS, PAPER, P90_AXIS } = await import('../src/data/paper.ts');
const rows = Object.entries(FACTS).map(([k, f]) => `| ${f.value} | ${f.register === 'SPEC' ? '设备与流程参数' : '实验结果'} | ${f.where} | ${f.note ?? ''} | \`${k}\` |`);
const OUT = 'docs/数字出处表.md', md = `# 数字出处表

论文：${PAPER.citation}，doi:${PAPER.doi}（v3 全文版 PDF，页码为 PDF 页码）。
本表由 \`npm run facts\` 从 \`src/data/paper.ts\` 自动生成；画面上的数字只从那一个文件读取。

| 数字 | 类别 | 出自论文哪里 | 备注 | 代码里的名字 |
|---|---|---|---|---|
${rows.join('\n')}

不属于论文数据、但会出现在画面上的数字：慢放倍率（×1/8、×1/20 等）、比例尺（500 µm，由 17.5 µm 电极间距换算）、图表纵轴刻度（${P90_AXIS.ticks.join('、')} ms）、年份与图号。
`;
if (process.argv.includes('--check')) {
  if (readFileSync(OUT, 'utf8') !== md) { console.log(`${OUT} 和 src/data/paper.ts 对不上：跑一遍 npm run facts`); process.exit(1); }
} else {
  writeFileSync(OUT, md);
  console.log(`${OUT}：${rows.length} 项`);
}
