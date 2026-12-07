// 试听片：把 10 秒声音小样和定妆样片的前 10 秒合在一起（双语版、英文版各一条）。
//   npm run sample:m1b   （先 npm run audio:sample，并且两条样片已经导出）
//   → out/m1b-sound-sample.mp4、out/m1b-en-sound-sample.mp4
// 画面原样拷贝，不重新压；声音转成 AAC 256k。声音小样或样片任何一个重做过，都要重跑这一步。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';

const WAV = 'out/audio/m1b-sample.wav', INFO = 'out/audio/m1b-sample.json';
if (!existsSync(WAV) || !existsSync(INFO)) { console.error('没有声音小样，先运行 npm run audio:sample'); process.exit(1); }
const info = JSON.parse(readFileSync(INFO, 'utf8'));
if (createHash('sha256').update(readFileSync(WAV)).digest('hex') !== info.sha256) { console.error('声音小样和它的记录对不上，重新运行 npm run audio:sample'); process.exit(1); }

let fail = 0;
for (const [video, out] of [['out/m1b.mp4', 'out/m1b-sound-sample.mp4'], ['out/m1b-en.mp4', 'out/m1b-en-sound-sample.mp4']]) {
  if (!existsSync(video)) { console.log(`跳过 ${out}：没有 ${video}`); continue; }
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-i', WAV, '-t', String(info.seconds), '-map', '0:v:0', '-map', '1:a:0',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', '-movflags', '+faststart', out], { stdio: 'inherit' });
  if (r.status !== 0) { console.error(`✗ ${out}`); fail++; continue; }
  console.log(`${out}（${(statSync(out).size / 1e6).toFixed(1)} MB；声音 ${info.lufs} LUFS，sha256 ${info.sha256.slice(0, 12)}…）`);
}
process.exit(fail ? 1 : 0);
