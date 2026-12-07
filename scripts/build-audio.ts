// 构建期生成声音。纯代码合成，不用外部素材；同样的输入永远得到同一个文件。
//   node scripts/build-audio.ts            全片声轨 → out/audio/film.wav，并压成网页用的 public/audio/film.m4a；记录在 public/audio/film.json
//   node scripts/build-audio.ts --sample   M1b 试听过的 10 秒小样 → out/audio/m1b-sample.wav、m1b-sample.json（留作对照；用当时的底声和 −14 LUFS 原样重做）
//   node scripts/build-audio.ts --compare  全片声轨的开头和那 10 秒小样是不是同一段声音（小样换上现在的底声，不做母带，逐个采样比）
//   node scripts/build-audio.ts --stale    现在的画面排出来的声音事件，和 public/audio/film.json 记的是不是同一批（npm run check 会调）
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { M1B_LUFS, TARGET_LUFS, filmScore, openingSample } from '../src/audio/score.ts';
import { SR, wav } from '../src/audio/synth.ts';
import { ZONES, neuronsInZone } from '../src/sim/layout.ts';
import { BakedLog, loadBaked } from '../src/sim/source.ts';
import { createFilm } from '../src/timeline/animatic.ts';
import { buildSchedule } from '../src/timeline/film-schedule.ts';
import type { FilmEnv } from '../src/timeline/types.ts';

const has = (k: string) => process.argv.includes('--' + k);
const r2 = (v: number) => Math.round(v * 100) / 100;
const db = (v: number) => r2(20 * Math.log10(v));
const sha = (b: Uint8Array | Buffer) => createHash('sha256').update(b).digest('hex');
/** 声音的合成和总谱代码：改了它们，声轨要重做 */
const codeSha = () => ({ synth: sha(readFileSync('src/audio/synth.ts')), score: sha(readFileSync('src/audio/score.ts')) });

const captions = JSON.parse(readFileSync('src/data/captions.json', 'utf8'));
const baked = loadBaked(JSON.parse(readFileSync('public/baked/sim.json', 'utf8')));
const simSha256 = sha(readFileSync('public/baked/sim.json'));
mkdirSync('out/audio', { recursive: true });

function sample(era: 'm1b' | 'now') {
  const S = buildSchedule(captions);
  const shot = (k: string) => S.shots.find((x) => x.key === k)!;
  return openingSample(baked.L, baked.scenarios.cold.res, shot('open'), shot('chip'), era);
}

/** 没有画面的环境：只够问“这一刻三维部分是什么”和“这一镜有哪些声音事件”。谁要是在这两处画东西，直接报错 */
function env(): FilmEnv {
  const L = baked.L;
  const noDraw = new Proxy({}, { get: (_t, p) => { throw new Error(`world() and sound() must not draw (touched ${String(p)})`); } });
  return {
    sk: noDraw as FilmEnv['sk'], ui: noDraw as FilmEnv['ui'], L, lang: 'both',
    zoneMask: ZONES.map((_, zi) => { const m = new Uint8Array(L.n); neuronsInZone(L, zi).forEach((n) => (m[n] = 1)); return m; }),
    project: () => { throw new Error('world() and sound() must not project to the screen'); },
    src: Object.fromEntries(Object.entries(baked.scenarios).map(([id, s]) => [id, new BakedLog(L, s.res, s.stims)])),
    raw: Object.fromEntries(Object.entries(baked.scenarios).map(([id, s]) => [id, s.res])),
  };
}

if (has('sample')) {
  const { mix, report } = sample('m1b');
  const bytes = wav(mix);
  writeFileSync('out/audio/m1b-sample.wav', bytes);
  const info = {
    file: 'out/audio/m1b-sample.wav', sampleRate: SR, bits: 24, channels: 2, ...report,
    lufs: r2(report.lufs), peakDb: db(report.peak), rawLufs: r2(report.rawLufs), gainDb: r2(report.gainDb), prePeakDb: db(report.prePeak), maxReductionDb: r2(report.maxReductionDb),
    sha256: sha(bytes), simSha256,
  };
  writeFileSync('out/audio/m1b-sample.json', JSON.stringify(info, null, 2) + '\n');
  console.log(info);
  if (Math.abs(report.lufs - M1B_LUFS) > 0.5) { console.error('响度偏离目标超过 0.5'); process.exit(1); }
  if (report.maxReductionDb > 1.5) { console.error(`峰值被压掉 ${report.maxReductionDb.toFixed(2)} dB，超过 1.5 dB`); process.exit(1); }
} else if (has('compare')) {
  // 小样自己做过响度和淡出；把它的增益除回去，再和没做母带的全片开头比（最后 0.7 秒是小样的淡出，不比）
  const a = sample('now'), b = filmScore(createFilm(captions, 'final'), env(), 'raw');
  const g = Math.pow(10, a.report.gainDb / 20), n = Math.round((a.report.seconds - 0.7) * SR), i0 = Math.round(0.06 * SR);
  let num = 0, da = 0, dbb = 0, worst = 0;
  for (let i = i0; i < n; i++) for (const [x, y] of [[a.mix.L[i] / g, b.mix.L[i]], [a.mix.R[i] / g, b.mix.R[i]]]) {
    num += x * y; da += x * x; dbb += y * y; worst = Math.max(worst, Math.abs(x - y));
  }
  const corr = num / Math.sqrt(da * dbb), level = 10 * Math.log10(dbb / da);
  console.log({ seconds: [0.06, a.report.seconds - 0.7], correlation: Math.round(corr * 1e5) / 1e5, levelDifferenceDb: r2(level), largestSampleDifference: Math.round(worst * 1e5) / 1e5,
    sampleEvents: { grains: a.report.grains, countTicks: a.report.countTicks, scanTicks: a.report.scanTicks } });
  if (corr < 0.98 || Math.abs(level) > 0.3) { console.error('全片声轨的开头和试听过的小样不是同一段声音'); process.exit(1); }
} else if (has('stale')) {
  const rec = JSON.parse(readFileSync('public/audio/film.json', 'utf8'));
  const now = sha(new Uint8Array(filmScore(createFilm(captions, 'final'), env(), 'events').report.events.buffer));
  if (now !== rec.eventsSha256) { console.error('声轨是照旧的画面做的：重新运行 npm run audio'); process.exit(1); }
  // 合成和总谱的代码改过，事件没变也可能声音变了
  const code = codeSha();
  for (const k of Object.keys(code) as (keyof typeof code)[]) if (code[k] !== rec.codeSha256?.[k]) { console.error(`声轨是照旧的 ${k} 代码做的：重新运行 npm run audio`); process.exit(1); }
  if (sha(readFileSync('public/audio/film.m4a')) !== rec.web.sha256) { console.error('public/audio/film.m4a 与 film.json 记的哈希对不上：重新运行 npm run audio'); process.exit(1); }
  // 生成时的三道关再按记录查一遍：生成失败时文件已经写出来了，哈希也对得上，不能让它就这么混过 npm run check 和配声
  if (Math.abs(rec.lufs - TARGET_LUFS) > 0.5 || !(rec.maxReductionDb <= 6) || rec.web?.truePeakDb == null || rec.web.truePeakDb > -1) {
    console.error(`这条声轨没过生成时的关（响度 ${rec.lufs} LUFS、限幅最多 ${rec.maxReductionDb} dB、压缩版真峰值 ${rec.web?.truePeakDb} dBTP）：回 score.ts 改，再 npm run audio`); process.exit(1);
  }
  console.log('声轨和现在的画面对得上');
} else {
  const t0 = Date.now();
  const film = createFilm(captions, 'final');
  const { mix, report } = filmScore(film, env());
  const bytes = wav(mix);
  writeFileSync('out/audio/film.wav', bytes);
  // 网页用的压缩版。AAC 编码后峰值会略有出入，下面重新量一遍
  mkdirSync('public/audio', { recursive: true });
  const enc = spawnSync('ffmpeg', ['-v', 'error', '-y', '-i', 'out/audio/film.wav', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', 'public/audio/film.m4a'], { stdio: 'inherit' });
  if (enc.status !== 0) { console.error('ffmpeg 压缩失败'); process.exit(1); }
  const probe = spawnSync('ffmpeg', ['-v', 'info', '-i', 'public/audio/film.m4a', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' });
  const tail = probe.stderr.slice(probe.stderr.lastIndexOf('Summary:'));
  const num = (re: RegExp) => { const mm = tail.match(re); return mm ? Number(mm[1]) : null; };
  const info = {
    file: 'out/audio/film.wav', sampleRate: SR, bits: 24, channels: 2, seconds: r2(report.seconds),
    lufs: r2(report.lufs), peakDb: db(report.peak), rawLufs: r2(report.rawLufs), gainDb: r2(report.gainDb), prePeakDb: db(report.prePeak),
    limitedSamples: report.limited, maxReductionDb: r2(report.maxReductionDb),
    grains: report.grains, blips: report.blips, ticks: report.ticks,
    // 各镜的响度（不设门限）：只用来看平衡，不是规格
    shots: report.shots.map((s) => ({ n: s.n, key: s.key, from: r2(s.t0), to: r2(s.t1), lufs: r2(s.lufs), grains: s.grains, blips: s.blips, ticks: s.ticks })),
    sha256: sha(bytes), simSha256, captionsSha256: sha(readFileSync('src/data/captions.json')), eventsSha256: sha(new Uint8Array(report.events.buffer)), codeSha256: codeSha(),
    web: { file: 'public/audio/film.m4a', bytes: statSync('public/audio/film.m4a').size, sha256: sha(readFileSync('public/audio/film.m4a')), lufs: num(/I:\s+(-?[\d.]+) LUFS/), truePeakDb: num(/Peak:\s+(-?[\d.]+) dBFS/) },
  };
  // 记录和压缩版放在一起、一起进 git（out/ 不进 git）
  writeFileSync('public/audio/film.json', JSON.stringify(info, null, 2) + '\n');
  console.log(info);
  console.log(`用时 ${Math.round((Date.now() - t0) / 1000)} 秒`);
  if (Math.abs(report.lufs - TARGET_LUFS) > 0.5) { console.error('响度偏离目标超过 0.5'); process.exit(1); }
  // 限幅器不产生削波失真，但压得多了会听出“抽吸”：超过 6 dB 就回总谱里把那一段改轻
  if (report.maxReductionDb > 6) { console.error(`限幅器最多压了 ${report.maxReductionDb.toFixed(2)} dB，超过 6 dB`); process.exit(1); }
  // 有损压缩的交付通常要求真峰值不高于 -1 dBTP（解码后不削波）
  if (info.web.truePeakDb === null || info.web.truePeakDb > -1) { console.error(`压缩版的真峰值 ${info.web.truePeakDb} dBTP，高于 -1`); process.exit(1); }
}
