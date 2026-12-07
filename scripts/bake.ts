// 构建期烘焙：把组织布局和放电记录算好存档，网页和视频回放同一份。
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildLayout, neuronsInZone, ZONES, CARD_DIR, PITCH, sitePos } from '../src/sim/layout.ts';
import { simulate } from '../src/sim/model.ts';
import { LAYOUT_SEED, SCENARIOS } from '../src/sim/scenarios.ts';
import { PUNISH_TRAINS, RHYTHM_DURATION, SITES, ZOOM_FIELD, ZOOM_PUNISH_T0, ZOOM_REWARD_T0, ZOOM_SITES, ZOOM_SPAN, responsive, rhythmResult } from '../src/sim/rhythm.ts';

const r = (a: ArrayLike<number>, d: number) => Array.from(a, (v) => Math.round(v * 10 ** d) / 10 ** d);
const L = buildLayout(LAYOUT_SEED);
const out: any = {
  v: 1,
  layout: {
    n: L.n, m: L.m, pos: r(L.pos, 5), rad: r(L.rad, 5), bright: r(L.bright, 4), base: r(L.base, 4),
    epre: Array.from(L.epre), epost: Array.from(L.epost), ectrl: r(L.ectrl, 5), eend: r(L.eend, 5), ekind: Array.from(L.ekind),
  },
  scenarios: {},
};
console.log(`layout: ${L.n} neurons, ${L.m} edges (${Array.from(L.ekind).filter((k) => k === 0).length} conducting)`);
ZONES.forEach((z, i) => console.log(`  zone ${z.id}: ${neuronsInZone(L, i).length} neurons`));

for (const sc of SCENARIOS) {
  const res = simulate(L, sc);
  out.scenarios[sc.id] = {
    duration: sc.duration, stims: sc.stims,
    st: r(res.st, 6), sn: Array.from(res.sn), pe: Array.from(res.pe), p0: r(res.p0, 6), p1: r(res.p1, 6),
  };
  console.log(`scenario ${sc.id}: ${res.st.length} spikes in ${sc.duration}s (${(res.st.length / sc.duration / L.n).toFixed(2)} Hz/neuron), ${res.pe.length} relayed`);
  // 各读出区在每次发牌后的计数（+0.1 s 起，1 s 窗）
  const zoneOf = new Int8Array(L.n).fill(-1);
  ZONES.forEach((_, zi) => neuronsInZone(L, zi).forEach((n) => (zoneOf[n] = zi)));
  // 基线：每个读出区在没有刺激影响的时段里，折合每秒放电多少次
  const firstStim = sc.stims.length ? Math.min(...sc.stims.map((s) => s.t)) : sc.duration;
  const b = [0, 0, 0];
  for (let i = 0; i < res.st.length && res.st[i] < firstStim; i++) { const z = zoneOf[res.sn[i]]; if (z >= 0) b[z]++; }
  console.log(`  baseline per zone per second A/B/C = ${b.map((v) => (v / firstStim).toFixed(1)).join('/')}`);
  for (const t0 of [...new Set(sc.stims.filter((s) => s.kind === 0).map((s) => s.t))]) { // 只有发牌才有“对/错”可言
    const c = [0, 0, 0], c50 = [0, 0, 0];
    for (let i = 0; i < res.st.length; i++) {
      const z = zoneOf[res.sn[i]]; if (z < 0) continue;
      if (res.st[i] >= t0 + 0.1 && res.st[i] < t0 + 1.1) c[z]++;
      if (res.st[i] >= t0 && res.st[i] < t0 + 0.05) c50[z]++;
    }
    const cards = [0, 1, 2].map((z) => { const st = sc.stims.find((q) => q.t === t0 && q.zone === z); return st ? Object.keys(CARD_DIR).find((k) => { const [x, zz] = sitePos(z, Number(k)); return Math.abs(x - st.x) < 1e-6 && Math.abs(zz - st.z) < 1e-6; }) : '-'; });
    const top = c.indexOf(Math.max(...c)), best = cards.indexOf(String(Math.max(...cards.filter((k) => k !== '-').map(Number))));
    console.log(`  deal @${t0}s cards A/B/C = ${cards.join('/')} → first 50 ms = ${c50.join('/')}, counting window (+0.1 s, 1 s) = ${c.join('/')} → fires most: ${'ABC'[top]}, highest card: ${'ABC'[best] ?? '-'} (${top === best ? '按规则算“对”' : '按规则算“错”'})`);
  }
}
// 镜 8 的两段示意放电：背景由模型算，叠上脚本排的放电（两段每个细胞每一整秒的次数相同，只有排列不同）
for (const kind of ['reward', 'punish'] as const) {
  const res = rhythmResult(L, kind);
  out.scenarios[kind] = { duration: RHYTHM_DURATION, stims: [], st: r(res.st, 6), sn: Array.from(res.sn), pe: Array.from(res.pe), p0: r(res.p0, 6), p1: r(res.p1, 6) };
  console.log(`scripted ${kind}: ${res.st.length} spikes in ${RHYTHM_DURATION}s, ${responsive(L).length} responsive neurons`);
}
// 两段必须逐个细胞、逐个整秒放电次数相同（背景是同一份自发放电，脚本排的部分只换了时刻）
{
  const a = rhythmResult(L, 'reward'), b = rhythmResult(L, 'punish'), secs = Math.ceil(RHYTHM_DURATION);
  const tally = (res: { st: Float32Array; sn: Uint16Array }) => { const c = new Int32Array(L.n * secs); res.sn.forEach((n, i) => c[n * secs + Math.floor(res.st[i])]++); return c; };
  const ca = tally(a), cb = tally(b);
  if (a.st.length !== b.st.length || ca.some((v, i) => v !== cb[i])) throw new Error('spike counts differ between reward and punish');
  const bg = simulate(L, { id: 'reward', seed: 61, duration: RHYTHM_DURATION, stims: [] });
  console.log(`  identical counts per neuron in every whole second (${a.st.length} spikes each, of which ${a.st.length - bg.st.length} scripted)`);
  // 小窗放的是这两段里各 0.3 秒：整秒相同不等于这 0.3 秒里也相同，所以单独数一遍，差得多了就报错
  {
    const zs = ZOOM_SITES.map((i) => SITES[i]), cx = (zs[0].x + zs[1].x) / 2, cz = (zs[0].z + zs[1].z) / 2;
    const inField = (n: number) => Math.abs(L.pos[n * 3] - cx) <= (ZOOM_FIELD[0] / 2) * PITCH && Math.abs(L.pos[n * 3 + 2] - cz) <= (ZOOM_FIELD[1] / 2) * PITCH;
    const count = (res: { st: Float32Array; sn: Uint16Array }, t0: number) => res.sn.reduce((c, n, i) => c + (res.st[i] >= t0 && res.st[i] < t0 + ZOOM_SPAN && inField(n) ? 1 : 0), 0);
    const nr = count(a, ZOOM_REWARD_T0), np = count(b, ZOOM_PUNISH_T0);
    console.log(`  slow-motion window: ${nr} spikes in its field under reward, ${np} under punish (${ZOOM_SPAN}s each)`);
    if (Math.max(nr, np) > 1.15 * Math.min(nr, np)) throw new Error('the two slow-motion windows show clearly different amounts of firing');
  }
  console.log(`  random stimulation per site in ${RHYTHM_DURATION}s: ${PUNISH_TRAINS.map((t) => t.length).join('/')}; zoom window from ${ZOOM_PUNISH_T0.toFixed(3)}s (ms:mV per site): ${ZOOM_SITES.map((i) => PUNISH_TRAINS[i].filter((p) => p.t >= ZOOM_PUNISH_T0 && p.t < ZOOM_PUNISH_T0 + ZOOM_SPAN).map((p) => `${((p.t - ZOOM_PUNISH_T0) * 1000).toFixed(0)}:${p.mv.toFixed(0)}`).join(' ')).join(' | ')}`);
}
const json = JSON.stringify(out);
const hash = createHash('sha256').update(json).digest('hex');
mkdirSync('public/baked', { recursive: true });
writeFileSync('public/baked/sim.json', json);
writeFileSync('public/baked/sim.sha256', hash + '\n');
console.log(`baked ${(json.length / 1024).toFixed(0)} KB, sha256 ${hash.slice(0, 16)}…`);
