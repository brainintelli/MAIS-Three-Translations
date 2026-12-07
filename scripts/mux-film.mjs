// 把全片声轨配到导出的无声成片上。画面原样拷贝，不重新压；声音也原样拷贝网页用的那一份（public/audio/film.m4a，AAC 192k），
// 成片和网页是同一份声音，量过关的就是交出去的（M2-v2 起；M2-v1 是另压 256k，换了底声以后 256k 那一份在 25.2 秒冒峰过不了关）。
//   node scripts/mux-film.mjs out/film.mp4 out/film-sound.mp4
// 先 npm run audio（生成 out/audio/film.wav 和 public/audio/film.json）。声音或画面任何一个重做过，都要重跑这一步。
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, unlinkSync } from 'node:fs';

const [video, out] = process.argv.slice(2);
const WAV = 'out/audio/film.wav', INFO = 'public/audio/film.json', WEB = 'public/audio/film.m4a';
if (!video || !out) { console.error('用法：node scripts/mux-film.mjs <无声成片.mp4> <输出.mp4>'); process.exit(1); }
if (!existsSync(video)) { console.error(`没有 ${video}`); process.exit(1); }
if (!existsSync(WAV) || !existsSync(INFO)) { console.error('没有全片声轨，先运行 npm run audio'); process.exit(1); }
// 声轨必须是照现在的画面和代码做的
const st = spawnSync(process.execPath, ['scripts/build-audio.ts', '--stale'], { stdio: 'inherit' });
if (st.status !== 0) process.exit(1);
const info = JSON.parse(readFileSync(INFO, 'utf8'));
if (createHash('sha256').update(readFileSync(WAV)).digest('hex') !== info.sha256) { console.error('out/audio/film.wav 和它的记录对不上，重新运行 npm run audio'); process.exit(1); }
if (createHash('sha256').update(readFileSync(WEB)).digest('hex') !== info.web.sha256) { console.error(`${WEB} 和它的记录对不上，重新运行 npm run audio`); process.exit(1); }
// 画面和声音要一样长（差不到一帧）
const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'format=duration', '-of', 'csv=p=0', video], { encoding: 'utf8' });
const seconds = Number(probe.stdout.trim());
if (!(Math.abs(seconds - info.seconds) < 0.05)) { console.error(`画面 ${seconds} 秒，声轨 ${info.seconds} 秒：不是同一版`); process.exit(1); }
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', video, '-i', WEB, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'copy', '-shortest', '-movflags', '+faststart', out], { stdio: 'inherit' });
if (r.status !== 0) { console.error(`✗ ${out}`); process.exit(1); }
// 配好以后对成片里的声音再量一遍响度和真峰值：真峰值不高于 -1 dBTP
const m = spawnSync('ffmpeg', ['-v', 'info', '-i', out, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
const tail = m.stderr.slice(m.stderr.lastIndexOf('Summary:'));
const lufs = Number(tail.match(/I:\s+(-?[\d.]+) LUFS/)?.[1]), tp = Number(tail.match(/Peak:\s+(-?[\d.]+) dBFS/)?.[1]);
if (!Number.isFinite(tp) || tp > -1) { unlinkSync(out); console.error(`✗ ${out}：真峰值 ${tp} dBTP，高于 -1（已删掉这个文件）`); process.exit(1); }
console.log(`${out}（${(statSync(out).size / 1e6).toFixed(1)} MB；画面 ${seconds} 秒；声音 ${lufs} LUFS、真峰值 ${tp} dBTP；声轨 sha256 ${info.sha256.slice(0, 12)}…）`);
