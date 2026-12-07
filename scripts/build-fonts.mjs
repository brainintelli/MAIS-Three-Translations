// 字体子集：扫描 src/ 里会上屏的全部字符，每个字重只打包用到的字。
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';
import subsetFont from 'subset-font';

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const sources = [...walk('src').filter((f) => /\.(ts|json|css)$/.test(f)), 'index.html'];
const chars = new Set();
for (const f of sources) for (const ch of readFileSync(f, 'utf8')) if (ch.codePointAt(0) >= 0x20) chars.add(ch);
for (let c = 0x20; c < 0x7f; c++) chars.add(String.fromCodePoint(c));
const text = [...chars].sort().join('');
const cjk = [...chars].filter((c) => c.codePointAt(0) > 0x2e7f).length;

mkdirSync('public/fonts', { recursive: true });
const fs = 'node_modules/@fontsource';
const jobs = [
  [`${fs}/noto-sans-sc/files/noto-sans-sc-chinese-simplified-400-normal.woff2`, 'noto-sans-sc-400.woff2'],
  [`${fs}/noto-sans-sc/files/noto-sans-sc-chinese-simplified-500-normal.woff2`, 'noto-sans-sc-500.woff2'],
  [`${fs}/inter/files/inter-latin-400-normal.woff2`, 'inter-400.woff2'],
  [`${fs}/inter/files/inter-latin-500-normal.woff2`, 'inter-500.woff2'],
  [`${fs}/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2`, 'plex-mono-500.woff2'],
];
let total = 0;
for (const [src, out] of jobs) {
  const buf = await subsetFont(readFileSync(src), text, { targetFormat: 'woff2' });
  writeFileSync(join('public/fonts', out), buf); total += buf.length;
  console.log(`${out}: ${(buf.length / 1024).toFixed(1)} KB`);
}
for (const pkg of ['noto-sans-sc', 'inter', 'ibm-plex-mono']) copyFileSync(`${fs}/${pkg}/LICENSE`, `public/fonts/LICENSE-${pkg}.txt`);
writeFileSync('public/fonts/charset.txt', text);
console.log(`charset: ${chars.size} chars (${cjk} CJK), fonts total ${(total / 1024).toFixed(0)} KB`);
