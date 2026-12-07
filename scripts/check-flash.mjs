// 闪烁安全：逐帧看亮度，统计任意 1 秒内“大面积明暗来回”的次数（上限 3 次/秒）。
// 判据取自常用的光敏性指引：幅度 ≥ 10% 最大亮度、方向相反的变化算一次；任意 1 秒内，
// 画面 25% 以上的面积都发生了 3 次以上，就判不通过。各处不必在同一帧翻转。
// 用法：node scripts/check-flash.mjs out/film.mp4
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
const file = process.argv[2];
const die = (m) => { console.log(`${file ?? '(未给文件)'}：${m}\n  FAIL`); process.exit(1); };
if (!file || !existsSync(file)) die('找不到视频文件');
const W = 64, H = 36, N = W * H;
const probe = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate', '-of', 'csv=p=0', file]);
if (probe.status !== 0) die('ffprobe 读不了这个文件');
const fps = Number(probe.stdout.toString().trim().split('/').reduce((a, b) => a / b));
if (!Number.isFinite(fps) || fps <= 0) die('读不到帧率');
// 明确要全范围灰度（0–255），下面按 v/255 换算
const dec = spawnSync('ffmpeg', ['-v', 'error', '-i', file, '-vf', `scale=${W}:${H}:flags=area:in_range=tv:out_range=pc,format=gray`, '-f', 'rawvideo', '-'], { maxBuffer: 1 << 30 });
if (dec.status !== 0) die('ffmpeg 解码失败');
const raw = dec.stdout;
if (raw.length % N !== 0) die('解码出的数据长度不是整帧');
const frames = raw.length / N;
if (frames < 2) die('视频不足 2 帧');
const lum = (v) => Math.pow(v / 255, 2.2); // 近似相对亮度

// 每个小格跟踪亮度的极值；从极值反向走出 ≥0.1 记一次“转向”。起步阶段同时跟踪最低和最高值。
const lo = new Float32Array(N), hi = new Float32Array(N), ref = new Float32Array(N), dir = new Int8Array(N);
for (let i = 0; i < N; i++) lo[i] = hi[i] = ref[i] = lum(raw[i]);
const prefix = new Uint16Array((frames + 1) * N); // prefix[(f+1)*N+i] = 小格 i 到第 f 帧为止的转向次数
const same = []; let maxStep = 0;
for (let f = 1; f < frames; f++) {
  let c = 0, step = 0;
  for (let i = 0; i < N; i++) {
    const l = lum(raw[f * N + i]);
    step += Math.abs(l - lum(raw[(f - 1) * N + i]));
    let turned = 0;
    if (dir[i] === 0) {
      lo[i] = Math.min(lo[i], l); hi[i] = Math.max(hi[i], l);
      if (l - lo[i] >= 0.1) { dir[i] = 1; ref[i] = l; } else if (hi[i] - l >= 0.1) { dir[i] = -1; ref[i] = l; }
    } else if (dir[i] > 0) {
      if (l > ref[i]) ref[i] = l; else if (ref[i] - l >= 0.1 && l < 0.8) { dir[i] = -1; ref[i] = l; turned = 1; }
    } else {
      if (l < ref[i]) ref[i] = l; else if (l - ref[i] >= 0.1 && ref[i] < 0.8) { dir[i] = 1; ref[i] = l; turned = 1; }
    }
    c += turned;
    prefix[(f + 1) * N + i] = prefix[f * N + i] + turned;
  }
  same.push(c / N); maxStep = Math.max(maxStep, step / N);
}
// 滑动 1 秒窗：把每个小格在窗内的转向次数从大到小排，取第 25% 位的值——即“至少 25% 的面积都达到的次数”
const win = Math.round(fps), q = Math.floor(N * 0.25);
let worst = 0, worstAt = 0;
const counts = new Uint16Array(N);
for (let f = 0; f < frames; f++) {
  const e = Math.min(frames, f + win);
  for (let i = 0; i < N; i++) counts[i] = prefix[e * N + i] - prefix[f * N + i];
  const k = Array.from(counts).sort((a, b) => b - a)[q];
  if (k > worst) { worst = k; worstAt = f / fps; }
}
console.log(`${file}: ${frames} 帧 @ ${fps} fps`);
console.log(`  任意 1 秒内，25% 以上面积共同达到的明暗转向次数最多 ${worst}（上限 3）${worst ? '，出现在 ' + worstAt.toFixed(2) + ' s' : ''}`);
console.log(`  单帧内同时转向的最大面积 ${(Math.max(...same) * 100).toFixed(1)}%`);
console.log(`  相邻两帧的平均亮度变化最大 ${(maxStep * 100).toFixed(2)}%`);
console.log(worst <= 3 ? '  PASS' : '  FAIL');
process.exit(worst <= 3 ? 0 : 1);
